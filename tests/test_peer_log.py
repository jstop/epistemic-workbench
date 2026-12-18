"""Synthetic signers in isolated local rooms. No study observations or owner actions."""
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from copy import deepcopy
from hashlib import sha256
import json
import sqlite3

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
import pytest

from epist import lesson, study
from epist.peer_log import Room, verify
from test_reader import PRIVATE, bundle


@pytest.fixture
def reading(bundle):
    store, guide, _ = bundle
    return lesson.project(store, guide)


@pytest.fixture
def room(tmp_path, reading):
    return Room(tmp_path / "peers.db", reading)


def signed(session, key, action, **changes):
    info = session.info()
    envelope = dict(purpose="epist-peer/v1", room=info["room"],
                    key=key.public_key().public_bytes_raw().hex(), head=info["head"], action=action)
    envelope.update(changes)
    message = json.dumps(envelope, ensure_ascii=False, separators=(",", ":"))
    return message, key.sign(message.encode()).hex()


def invitation(code):
    return dict(type="join", invite=sha256(code.encode()).hexdigest())


def join(room, role="participant"):
    key = Ed25519PrivateKey.generate()
    code = room.invite(role)
    return key, room.append(*signed(room, key, invitation(code)), code=code)


def proposal(view):
    step = view["reading"]["steps"][0]
    return dict(type="challenge", claim=step["claim"], version=step["version"],
                reason="A shorter trail isn’t always easier.", source=step["evidence"]["evidence_id"],
                source_claim=step["claim"],
                correction="Compare climbs as well as distance.",
                cells=[dict(result="Long", why="This route avoids the steep hill.")])


def test_invitation_is_bound_to_signature_and_consumed_once(room, tmp_path):
    code = room.invite("participant")
    key, other = Ed25519PrivateKey.generate(), Ed25519PrivateKey.generate()
    request = signed(room, key, invitation(code))
    message, signature = request
    head = room.info()["head"]
    for wrong in (None, "wrong"):
        with pytest.raises(ValueError):
            room.append(*request, code=wrong)
    with pytest.raises(ValueError):
        room.append(message, other.sign(message.encode()).hex(), code=code)
    with pytest.raises(ValueError):
        room.append(*signed(room, key, invitation("different")), code=code)
    assert room.info()["head"] == head
    joined = room.append(message, signature, code=code)
    assert not joined["actor"].startswith("owner")
    with pytest.raises(ValueError):
        room.append(*signed(room, other, invitation(code)), code=code)
    second = room.invite("participant")
    with pytest.raises(ValueError):
        room.append(*signed(room, key, invitation(second)), code=second)
    another = room.append(*signed(room, other, invitation(second)), code=second)
    assert another["actor"] != joined["actor"]
    assert code not in json.dumps(room.inspect())
    assert code.encode() not in (tmp_path / "peers.db").read_bytes()
    assert (tmp_path / "peers.db").stat().st_mode & 0o077 == 0
    assert (tmp_path / "peers.db.operator").stat().st_mode & 0o077 == 0


def test_only_authenticated_participants_can_write(room):
    key, _ = join(room)
    observer, state = join(room, "observer")
    stranger = Ed25519PrivateKey.generate()
    action = proposal(state)
    msg, sig = signed(room, key, action)
    attempts = [
        (msg.replace("shorter", "longer"), sig),
        (msg, stranger.sign(msg.encode()).hex()),
        (msg, "bad signature"),
        signed(room, stranger, action),
        signed(room, observer, action),
        signed(room, key, action, room="a different room"),
        signed(room, key, action, purpose="a different protocol"),
        signed(room, key, action, actor="owner"),
        signed(room, key, dict(type="revoke", actor=state["actor"])),
    ]
    for invalid in attempts:
        with pytest.raises(ValueError):
            room.append(*invalid)
    assert room.info()["head"] == state["head"]
    updated = room.append(msg, sig)
    assert len(updated["threads"]) == 1
    with pytest.raises(ValueError):
        room.append(msg, sig)
    assert room.info()["head"] == updated["head"]


def test_signed_correction_replays_with_independent_receipt(room, tmp_path, reading):
    baseline = deepcopy(reading)
    author, first = join(room)
    reviewer, second = join(room)
    action = proposal(second)
    pending = room.append(*signed(room, author, action))
    thread, = pending["threads"]
    decision = dict(type="review", thread=thread["id"], decision="accept", reason="Checked the map.")
    with pytest.raises(ValueError):
        room.append(*signed(room, author, decision))
    accepted = room.append(*signed(room, reviewer, decision))
    observer, view = join(room, "observer")
    assert len({first["actor"], second["actor"], view["actor"]}) == 3
    replayed = Room(tmp_path / "peers.db", reading).inspect(expected_head=view["head"])
    assert PRIVATE not in json.dumps(replayed)
    assert reading == baseline
    assert replayed["threads"] == accepted["threads"]
    recorded, = replayed["threads"]
    assert recorded["before"] == baseline["steps"][0]["explanation"]
    assert recorded["actor"] == first["actor"]
    assert recorded["review"]["actor"] == second["actor"]
    assert recorded["status"] == "accepted"
    assert replayed["reading"]["steps"][0]["explanation"] == action["correction"]
    assert replayed["reading"]["cases"][0]["cells"][0] == action["cells"][0]
    assert replayed["reading"]["contrast"] == []
    # An observer admitted later can inspect both the proposal and its outcome.
    read = dict(type="read", nonce="snapshot", seq=len(pending["history"]))
    earlier = room.read(*signed(room, observer, read), nonce="snapshot")
    assert earlier["snapshot"] == pending["head"]
    assert earlier["head"] == view["head"]
    assert earlier["threads"] == pending["threads"]
    assert earlier["reading"] == pending["reading"]
    export = dict(type="export", nonce="download", seq=None)
    packet = room.read(*signed(room, observer, export), nonce="download")
    assert set(packet) == {"reading", "operator", "mode", "events"}
    assert verify(json.loads(json.dumps(packet)), view["head"]) == replayed
    with pytest.raises(ValueError):
        verify(dict(packet, events=packet["events"][:-1]), view["head"])
    with pytest.raises(ValueError):
        verify(dict(packet, mode="demo"), view["head"])


def test_recomputed_receipt_does_not_replace_signature(room):
    author, state = join(room)
    room.append(*signed(room, author, proposal(state)))
    export = dict(type="export", nonce="download", seq=None)
    packet = room.read(*signed(room, author, export), nonce="download")
    last = packet["events"][-1]
    last["message"] = last["message"].replace("shorter", "longer")
    last.pop("digest")
    last["digest"] = study.edition_id(last)
    with pytest.raises(ValueError, match="signature"):
        verify(packet, last["digest"])


def test_revocation_preserves_history_and_blocks_fresh_signatures(room):
    key, joined = join(room)
    reviewer, second = join(room)
    pending = room.append(*signed(room, key, proposal(second)))
    room.revoke(joined["actor"])
    after = room.inspect()
    assert after["threads"] == pending["threads"]
    assert after["head"] != pending["head"]
    assert after["members"][joined["actor"]]["revoked"]
    with pytest.raises(ValueError):
        room.append(*signed(room, key, proposal(after)))
    for kind in ("read", "export"):
        request = dict(type=kind, seq=0 if kind == "read" else None, nonce=kind)
        with pytest.raises(ValueError):
            room.read(*signed(room, key, request), nonce=kind)
    decision = dict(type="review", thread=pending["threads"][0]["id"],
                    decision="accept", reason="Checked the map.")
    with pytest.raises(ValueError):
        room.append(*signed(room, reviewer, decision))
    code = room.invite("participant")
    with pytest.raises(ValueError):
        room.append(*signed(room, key, invitation(code)), code=code)
    assert room.inspect()["threads"] == pending["threads"]


def test_read_scope_and_stale_export(room):
    observer, _ = join(room, "observer")
    author, state = join(room)
    read = dict(type="read", nonce="first", seq=None)
    with pytest.raises(ValueError):
        room.read(*signed(room, observer, read), nonce="other")
    for seq in (-1, True, len(state["history"]) + 1):
        with pytest.raises(ValueError):
            room.read(*signed(room, observer, dict(read, seq=seq)), nonce="first")
    export = signed(room, observer, dict(read, type="export"))
    room.append(*signed(room, author, proposal(state)))
    with pytest.raises(ValueError):
        room.read(*export, nonce="first")


def test_room_is_bound_to_the_entire_projection_and_mode(room, reading, tmp_path):
    path = tmp_path / "peers.db"
    with pytest.raises(ValueError):
        Room(path, reading, mode="demo")
    with pytest.raises(ValueError):
        Room(path, dict(reading, title="A different investigation"))
    assert room.info() == Room(path, reading).info()
    separate = tmp_path / "unrelated.db"
    with closing(sqlite3.connect(separate)) as db, db:
        db.execute("CREATE TABLE unrelated (id TEXT)")
    with pytest.raises(ValueError):
        Room(separate, reading)
    assert not (tmp_path / "unrelated.db.operator").exists()


def test_simultaneous_writes_have_one_successor(room):
    a, _ = join(room)
    b, view = join(room)
    action = proposal(view)
    requests = [signed(room, key, action) for key in (a, b)]

    def submit(request):
        try:
            return room.append(*request)["head"]
        except ValueError:
            return None

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(submit, requests))
    state = room.inspect()
    assert results.count(None) == 1 and state["head"] in results
    assert len(state["threads"]) == 1


@pytest.mark.parametrize("change", [
    "UPDATE events SET message=replace(message, 'shorter', 'longer')",
    "UPDATE events SET signature='00'",
    "UPDATE events SET at=at+1",
    "UPDATE events SET digest='altered'",
    "DELETE FROM events",
])
def test_replay_rejects_tampering_or_truncated_tail(room, tmp_path, change):
    key, state = join(room)
    receipt = room.append(*signed(room, key, proposal(state)))["head"]
    with closing(sqlite3.connect(tmp_path / "peers.db")) as db, db:
        assert db.execute(change + " WHERE seq=(SELECT max(seq) FROM events)").rowcount == 1
    with pytest.raises(ValueError):
        room.inspect(expected_head=receipt)
