"""Local review of a pinned transcript and a set of proposed interpretations.

The guide is an editor's reading. Reader events never modify it or the source.
The log is hash-linked, not signed. The actor names a channel, not a person.
"""
from contextlib import closing
import hashlib
import json
from pathlib import Path
import re
import sqlite3
import time
from urllib.parse import urlsplit

from .peer_log import Stale
from .study import edition_id


def _check(ok, reason):
    if not ok:
        raise ValueError(reason)


def _text(value):
    _check(isinstance(value, str) and value.strip() and len(value) <= 16_000,
           "Enter 1–16,000 characters of text.")
    value.encode("utf-8")  # refuse escaped lone surrogates before storing
    return value


def _fields(obj, *keys):
    _check(isinstance(obj, dict), "Expected a record.")
    return {key: _text(obj.get(key)) for key in keys}


def _range(obj, lines):
    start, end = obj.get("start"), obj.get("end")
    _check(type(start) is int and type(end) is int and 1 <= start <= end <= len(lines),
           "Select a valid range of transcript lines.")
    return dict(start=start, end=end)


def _read(path):
    try:
        return path.read_bytes()
    except OSError as exc:
        raise ValueError("Cannot open the private guide or transcript.") from exc


def _passage(raw, lines):
    passage = dict(**_fields(raw, "label", "note"), **_range(raw, lines))
    if "turns" in raw:
        turns = raw["turns"]
        _check(isinstance(turns, list) and turns, "Expected speaker turns.")
        passage["turns"] = []
        last = passage["start"] - 1
        for turn in turns:
            speaker = _fields(turn, "speaker")
            start = turn.get("start")
            _check(type(start) is int and last < start <= passage["end"] and
                   (last >= passage["start"] or start == passage["start"]),
                   "Speaker turns must follow the cited lines in order.")
            passage["turns"].append(dict(start=start, **speaker))
            last = start
    return passage


def _guide(path):
    guide = json.loads(_read(path).decode("utf-8"))
    result = _fields(guide, "title", "introduction", "caution")
    source = _fields(guide.get("source"), "title", "sha256", "path")
    content = _read(path.parent / Path(source.pop("path")).expanduser())
    _check(hashlib.sha256(content).hexdigest() == source["sha256"],
           "The transcript changed. Check the source edition.")
    lines = []
    for line in content.decode("utf-8-sig").splitlines():
        match = re.fullmatch(r"\[([0-9]{2}:[0-5][0-9]:[0-5][0-9])\] (.+)", line)
        _check(match and (not lines or match[1] >= lines[-1]["time"]),
               "Expected transcript lines in [hh:mm:ss] order.")
        lines.append(dict(time=match[1], text=match[2]))
    _check(lines, "Empty transcript.")

    issues = []
    _check(isinstance(guide.get("issues"), list), "Expected a list of issues.")
    for raw in guide["issues"]:
        item = _fields(raw, "id", "title", "question", "reading", "alternative", "crux")
        _check(all(i["id"] != item["id"] for i in issues), "Duplicate issue.")
        search = raw.get("search", "")
        item["search"] = "" if search == "" else _text(search)
        passages = raw.get("passages")
        _check(isinstance(passages, list) and passages, "Cite a passage for each issue.")
        item["passages"] = [_passage(p, lines) for p in passages]
        issues.append(item)
    return dict(**result, source=source, issues=issues, lines=lines)


def _reference(body):
    ref = {k: _text(body[k]) for k in ("title", "url", "excerpt")
           if body.get(k) not in (None, "")}
    if "url" in ref:
        raw = ref["url"]
        try:
            parsed = urlsplit(raw)
            valid = (parsed.scheme in ("http", "https") and parsed.hostname
                     and parsed.username is None and parsed.port != 0
                     and not re.search(r"[\s\x00-\x1f\x7f\\]", raw))
        except ValueError:
            valid = False
        _check(valid, "Expected an HTTP(S) citation.")
    if "ai" in body:
        # Passed only by the server after resolving a selected search result.
        ai = body["ai"]
        meta = _fields(ai, "query", "model")
        at = ai.get("at")
        _check("url" in ref and ai.keys() == {"query", "model", "at"}
               and type(at) in (int, float) and 0 < at < 10**12,
               "Invalid search reference.")
        ref["ai"] = dict(**meta, at=at)
    return ref


def _action(body, state):
    kind, issue = body.get("kind"), body.get("issue")
    _check(isinstance(issue, str), "Expected an issue identifier.")
    base = dict(kind=kind, issue=issue)
    if kind == "issue":
        _check(issue == "", "New issues have no prior identifier.")
        return dict(**base, **_fields(body, "title", "question"), **_range(body, state["lines"]))
    topic = next((i for i in state["issues"] if i["id"] == issue), None)
    _check(topic is not None, "Unknown issue.")
    if kind == "review":
        target = body.get("target")
        _check(any(e["id"] == target and e["kind"] == "note" and e["issue"] == issue
                   for e in state["events"]), "Choose a note on this issue.")
        status = body.get("status")
        _check(status in ("accepted", "disputed", "open"), "Unknown review status.")
        return dict(**base, target=target, status=status, **_fields(body, "text"))
    _check(kind == "note", "Unknown contribution.")
    relation = body.get("relation")
    _check(relation in ("supports", "challenges", "context", "correction"),
           "Choose how this relates to the issue.")
    data = dict(**base, relation=relation, **_fields(body, "text"), **_reference(body))
    if body.get("start") is not None or body.get("end") is not None:
        data.update(_range(body, state["lines"]))
    if "focus" in body:
        focus = body["focus"]
        if focus == "passage":
            _check("start" in data, "Select the lines you are commenting on.")
        else:
            _check(focus in ("question", "reading", "alternative", "crux") and topic[focus],
                   "Select an existing part of this question.")
        data["focus"] = focus
    return data


def _apply(state, body, at):
    _check(type(at) is int and at > 0 and isinstance(body, dict), "Invalid inquiry event.")
    data = _action(body, state)
    optional = {"title", "excerpt", "url", "start", "end"} if data["kind"] == "note" else set()
    _check(body.keys() <= data.keys() | optional, "Unexpected contribution fields.")
    event = dict(**data, previous=state["head"], actor="reader:local", at=at)
    event["id"] = edition_id(event)
    if data["kind"] == "issue":
        _check(all(i["id"] != event["id"] for i in state["issues"]), "Duplicate issue.")
        passage = dict(start=data["start"], end=data["end"], label="Selected passage", note="")
        state["issues"].append(dict(id=event["id"], title=data["title"], question=data["question"],
                                    reading="", alternative="", crux="", search="", passages=[passage]))
    state["head"] = event["id"]
    state["events"].append(event)
    return event


class Inquiry:
    """One private file per edition. Validate and replay under the append lock."""

    def __init__(self, path: Path, db: Path):
        self.path, self.db = Path(path), Path(db)
        self.edition = edition_id(_guide(self.path))

    def snapshot(self):
        return self._run(None)

    def append(self, body):
        _check(isinstance(body, dict) and isinstance(body.get("head"), str),
               "Expected the last seen receipt.")
        return self._run(body)

    def _run(self, body):
        state = _guide(self.path)
        _check(edition_id(state) == self.edition, "The guide changed. Check the edition.")
        state.update(edition=self.edition, head=self.edition, events=[])
        write = body is not None
        if not self.db.exists():
            if not write:
                return state
            self.db.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
            self.db.touch(mode=0o600)
        try:
            with closing(sqlite3.connect(self.db, timeout=10)) as conn, conn:
                conn.execute("BEGIN IMMEDIATE" if write else "BEGIN")
                tables = {name for name, in conn.execute(
                    "SELECT name FROM sqlite_master WHERE type IN ('table','view','trigger')")}
                if tables:
                    _check(tables == {"inquiry", "inquiry_events"}, "Use a dedicated inquiry log.")
                    self._replay(conn, state)
                elif write:
                    conn.execute("CREATE TABLE inquiry (edition TEXT, head TEXT)")
                    conn.execute("INSERT INTO inquiry VALUES (?, ?)", (self.edition, self.edition))
                    conn.execute("CREATE TABLE inquiry_events (seq INTEGER PRIMARY KEY, event TEXT)")
                if write:
                    action = dict(body)
                    if action.pop("head") != state["head"]:
                        raise Stale("The record changed. Review the latest entries before saving.")
                    event = _apply(state, action, int(time.time()))
                    conn.execute("INSERT INTO inquiry_events VALUES (?, ?)",
                                 (len(state["events"]), json.dumps(event, sort_keys=True)))
                    conn.execute("UPDATE inquiry SET head=?", (state["head"],))
        except sqlite3.Error as exc:
            raise ValueError("Could not read or update the inquiry log.") from exc
        return state

    def _replay(self, conn, state):
        pin = conn.execute("SELECT edition, head FROM inquiry").fetchall()
        _check(len(pin) == 1 and pin[0][0] == self.edition,
               "This log belongs to a different guide or transcript.")
        for seq, raw in conn.execute("SELECT seq, event FROM inquiry_events ORDER BY seq"):
            _check(seq == len(state["events"]) + 1 and isinstance(raw, str), "Broken inquiry sequence.")
            event = json.loads(raw)
            _check(isinstance(event, dict), "Invalid inquiry event.")
            action = {k: v for k, v in event.items() if k not in ("at", "previous", "actor", "id")}
            expected = _apply(state, action, event.get("at"))
            _check(raw == json.dumps(expected, sort_keys=True), "Corrupt inquiry event.")
        _check(pin[0][1] == state["head"], "Missing or unexpected inquiry events.")
