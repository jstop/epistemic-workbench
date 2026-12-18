"""Private, signed peer decisions over a frozen lesson. No graph or study writes.

The operator signs admission and revocation. Participants sign exact UTF-8
messages including their prior view of the log. The server records arrival
times. Replay checks signatures and authorization in their original order.
"""
import copy
from contextlib import contextmanager
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import sqlite3
import time

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey, Ed25519PublicKey

from .peer_review import Review
from .study import edition_id

PURPOSE = "epist-peer/v1"
ROLES = ("participant", "observer")


class Stale(ValueError):
    """The participant needs to inspect intervening events before signing."""


def _require(ok, reason):
    if not ok:
        raise ValueError(reason)


def _fields(obj, *keys):
    _require(isinstance(obj, dict) and obj.keys() == set(keys), "Unexpected signed fields")


def _sha(text):
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def _hex(value, length=64):
    _require(isinstance(value, str) and re.fullmatch(f"[0-9a-f]{{{length}}}", value),
             "Invalid key, digest or signature")
    return bytes.fromhex(value)


def _unique(pairs):
    result = dict(pairs)
    _require(len(result) == len(pairs), "Duplicate message keys")
    return result


def _signed(message, signature, room):
    _require(isinstance(message, str) and len(message) <= 128_000, "Invalid signed message")
    try:
        data = json.loads(message, object_pairs_hook=_unique)
        _fields(data, "purpose", "room", "key", "head", "action")
        _require(data["purpose"] == PURPOSE and data["room"] == room, "Wrong protocol or room")
        key = Ed25519PublicKey.from_public_bytes(_hex(data["key"]))
        key.verify(_hex(signature, 128), message.encode("utf-8"))
        action = data["action"]
        _require(isinstance(action, dict) and isinstance(action.get("type"), str), "Invalid action")
        # Reject escaped lone surrogates before storing a message in the log.
        json.dumps(action, ensure_ascii=False, allow_nan=False).encode()
    except InvalidSignature as exc:
        raise ValueError("Invalid signature") from exc
    except (RecursionError, UnicodeError) as exc:
        raise ValueError("Invalid message encoding") from exc
    return data


def _actor(key):
    return "peer:" + hashlib.sha256(_hex(key)).hexdigest()


def _event(seq, at, message, signature):
    event = dict(seq=seq, at=at, message=message, signature=signature)
    return dict(**event, digest=edition_id(event))


class _Replay:
    def __init__(self, reading, operator, mode):
        _hex(operator)
        _require(mode in ("demo", "private"), "Unknown room mode")
        self.room = edition_id([PURPOSE, operator, mode, reading])
        self.head = self.room
        self.operator = operator
        self.members = {}
        self.grants = {}
        self.review = Review(reading)
        self.history = []

    def active(self, actor):
        member = self.members.get(actor)
        _require(member and not member["revoked"], "This signing key has no active access")
        return member

    def apply(self, event):
        _fields(event, "seq", "at", "message", "signature", "digest")
        seq, at, digest = event["seq"], event["at"], event["digest"]
        _require(type(at) is int and type(seq) is int and seq == len(self.history) + 1
                 and event == _event(seq, at, event["message"], event["signature"]),
                 "Broken event sequence or receipt")
        data = _signed(event["message"], event["signature"], self.room)
        if data["head"] != self.head:
            raise Stale("The record changed. Refresh and check the latest version before signing.")
        key, action = data["key"], data["action"]
        kind = action["type"]
        actor = _actor(key)
        info = dict(seq=seq, at=at, id=digest, type=kind, actor=actor)
        if key == self.operator:
            info["actor"] = "operator:local"
            if kind == "invite":
                _fields(action, "type", "invite", "role")
                grant = action["invite"]
                _hex(grant)
                _require(grant not in self.grants and action["role"] in ROLES, "Invalid invitation")
                self.grants[grant] = action["role"]
            else:
                _fields(action, "type", "actor")
                _require(kind == "revoke" and isinstance(action["actor"], str), "Invalid operator action")
                self.active(action["actor"])["revoked"] = True
                info["target"] = action["actor"]
        elif kind == "join":
            _fields(action, "type", "invite")
            _hex(action["invite"])
            role = self.grants.get(action["invite"])
            _require(role and actor not in self.members, "Invalid or already used invitation or key")
            self.grants[action["invite"]] = None
            number = 1 + sum(m["role"] == role for m in self.members.values())
            self.members[actor] = dict(role=role, label=f"{role.title()} {number}", revoked=False)
        else:
            _require(self.active(actor)["role"] == "participant", "Observers cannot sign changes")
            _require(kind in ("challenge", "review"), "Invalid participant action")
            if kind == "review":
                thread = next((t for t in self.review.view()["threads"] if t["id"] == action.get("thread")), None)
                _require(thread is not None, "Unknown proposal")
                self.active(thread["actor"])
                info.update(claim=thread["claim"], thread=thread["id"], decision=action.get("decision"))
            else:
                info["claim"] = action.get("claim")
            self.review.apply(actor, action, digest, at)
        self.history.append(info)
        self.head = digest

    def view(self):
        return dict(**self.review.view(), members=self.members, history=self.history,
                    room=self.room, head=self.head)


def _replay(bundle, expected_head=None):
    _fields(bundle, "reading", "operator", "mode", "events")
    state = _Replay(bundle["reading"], bundle["operator"], bundle["mode"])
    for event in bundle["events"]:
        state.apply(event)
    if expected_head is not None:
        _require(expected_head == state.head, "History does not match the saved receipt")
    return state


def verify(bundle, expected_head):
    """Replay a downloaded history against a separately retained final receipt."""
    _hex(expected_head)
    return _replay(bundle, expected_head).view()


class Room:
    """One small room per dedicated SQLite file. Replay inside each transaction."""

    def __init__(self, db, reading, mode="private"):
        self.path = Path(db)
        self.mode = mode
        self.reading = copy.deepcopy(reading)
        self.path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        if not self.path.exists():
            self.path.touch(mode=0o600, exist_ok=False)
        self.key_path = self.path.with_name(self.path.name + ".operator")
        with self._transaction(write=True) as conn:
            tables = {name for name, in conn.execute("SELECT name FROM sqlite_master WHERE type='table'")}
            if not tables:
                secret = Ed25519PrivateKey.generate()
                operator = secret.public_key().public_bytes_raw().hex()
                state = _Replay(self.reading, operator, mode)
                fd = os.open(self.key_path, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
                with os.fdopen(fd, "wb") as stream:
                    stream.write(secret.private_bytes_raw())
                conn.execute("CREATE TABLE room (id TEXT PRIMARY KEY, operator TEXT)")
                conn.execute("INSERT INTO room VALUES (?,?)", (state.room, operator))
                conn.execute("""CREATE TABLE events (
                    seq INTEGER PRIMARY KEY, at INTEGER, message TEXT, signature TEXT, digest TEXT UNIQUE
                )""")
            _require(not tables or tables == {"room", "events"}, "Choose a dedicated peer review database")
            rooms = conn.execute("SELECT id,operator FROM room").fetchall()
            _require(len(rooms) == 1, "Expected exactly one room")
            self.room, self.operator = rooms[0]
            self._load(conn)

    @contextmanager
    def _transaction(self, write=False):
        conn = sqlite3.connect(self.path, timeout=10)
        conn.row_factory = sqlite3.Row
        try:
            with conn:
                conn.execute("BEGIN IMMEDIATE" if write else "BEGIN")
                yield conn
        finally:
            conn.close()

    def _load(self, conn, expected_head=None):
        events = [dict(row) for row in conn.execute("SELECT * FROM events ORDER BY seq")]
        bundle = dict(reading=self.reading, operator=self.operator, mode=self.mode, events=events)
        state = _replay(bundle, expected_head)
        _require(state.room == self.room, "The edition or mode differs from this room")
        return state, bundle

    def info(self):
        with self._transaction() as conn:
            state, _ = self._load(conn)
            return dict(room=state.room, head=state.head, mode=self.mode)

    def inspect(self, expected_head=None):
        with self._transaction() as conn:
            return self._load(conn, expected_head)[0].view()

    def _write(self, conn, state, message, signature):
        event = _event(len(state.history) + 1, int(time.time()), message, signature)
        state.apply(event)
        conn.execute("INSERT INTO events VALUES (:seq,:at,:message,:signature,:digest)", event)

    def _operate(self, action):
        with self._transaction(write=True) as conn:
            state, _ = self._load(conn)
            key = Ed25519PrivateKey.from_private_bytes(self.key_path.read_bytes())
            message = json.dumps(dict(purpose=PURPOSE, room=state.room, key=self.operator,
                                      head=state.head, action=action), separators=(",", ":"))
            self._write(conn, state, message, key.sign(message.encode()).hex())

    def invite(self, role):
        code = secrets.token_urlsafe(32)
        self._operate(dict(type="invite", invite=_sha(code), role=role))
        return code

    def revoke(self, actor):
        self._operate(dict(type="revoke", actor=actor))

    def append(self, message, signature, code=None):
        with self._transaction(write=True) as conn:
            state, _ = self._load(conn)
            data = _signed(message, signature, state.room)
            _require(data["key"] != self.operator, "Use the local operator channel")
            if data["action"]["type"] == "join":
                _require(isinstance(code, str) and 0 < len(code) <= 128
                         and _sha(code) == data["action"].get("invite"), "Check the invitation code")
            self._write(conn, state, message, signature)
            return dict(**state.view(), actor=_actor(data["key"]))

    def read(self, message, signature, nonce):
        """Authenticate at the tip even for a historical read. Caller consumes nonce."""
        with self._transaction() as conn:
            state, bundle = self._load(conn)
            data = _signed(message, signature, state.room)
            actor = _actor(data["key"])
            state.active(actor)
            action = data["action"]
            _fields(action, "type", "nonce", "seq")
            _require(action["nonce"] == nonce and action["type"] in ("read", "export"),
                     "Invalid read request")
            if action["type"] == "export":
                if data["head"] != state.head:
                    raise Stale("Refresh before exporting the new history.")
                return bundle
            seq = action["seq"]
            if seq is None:
                return dict(**state.view(), actor=actor)
            _require(type(seq) is int and 0 <= seq <= len(state.history), "Invalid point in history")
            earlier = _replay(dict(bundle, events=bundle["events"][:seq]))
            return dict(**earlier.review.view(), snapshot=earlier.head, seq=seq, actor=actor,
                        members=state.members, history=state.history, head=state.head, room=state.room)
