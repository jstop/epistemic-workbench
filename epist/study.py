"""Private reader observations. A session is a channel, never an owner identity.

Keep these opt-in records apart from the workspace and the belief library. Each
session has a short append-only chain. Recompute scores offline against the
exact guide that was served. The server never returns scores or stores keys.
"""
import argparse
from contextlib import contextmanager
import hashlib
import json
from pathlib import Path
import secrets
import sqlite3
import time

DELAY = 7 * 24 * 3600


def _digest(value):
    encoded = json.dumps(value, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(encoded.encode()).hexdigest()


def edition_id(guide):
    return _digest(guide)


def _actor(token):
    if not isinstance(token, str) or len(token) != 43:
        raise ValueError("Unknown reader session")
    return "reader:" + hashlib.sha256(token.encode()).hexdigest()


@contextmanager
def _transaction(path: Path, *, create=False, readonly=False):
    if create:
        path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        if not path.exists():
            path.touch(mode=0o600)
    if not path.is_file():
        raise ValueError("Study log not found")
    conn = sqlite3.connect(path, timeout=10)
    try:
        with conn:
            # Serialize the check and append across tabs and server workers.
            conn.execute("BEGIN" if readonly else "BEGIN IMMEDIATE")
            tables = {name for (name,) in conn.execute("SELECT name FROM sqlite_master WHERE type='table'")}
            if create and not tables:
                conn.execute("""CREATE TABLE IF NOT EXISTS study_events (
                    actor TEXT, edition TEXT, event TEXT, at REAL, payload TEXT,
                    digest TEXT, PRIMARY KEY (actor, event))""")
            elif "study_events" not in tables:
                raise ValueError("Expected a dedicated study log")
            yield conn
    finally:
        conn.close()


def _history(conn, edition, actor, kind=None):
    events = {}
    previous = None
    for event, at, payload, digest in conn.execute(
        "SELECT event,at,payload,digest FROM study_events WHERE actor=? AND edition=? ORDER BY rowid",
        (actor, edition),
    ):
        if digest != _digest([previous, actor, edition, event, at, payload]):
            raise ValueError("Corrupt study event chain")
        events[event] = (at, json.loads(payload))
        previous = digest
    if "start" not in events or (kind is not None and events["start"][1]["kind"] != kind):
        raise ValueError("Unknown reader session or guide revision")
    return events, previous


def _append(conn, actor, edition, event, now, data, previous=None):
    payload = json.dumps(data, sort_keys=True)
    fields = [actor, edition, event, float(now), payload]
    conn.execute("INSERT INTO study_events VALUES (?,?,?,?,?,?)",
                 (*fields, _digest([previous, *fields])))


def start(db, edition, condition, kind, familiarity, *, now=None):
    if (condition not in ("A", "B") or kind not in ("demo", "simulation", "human")
            or familiarity not in ("new", "some", "familiar")):
        raise ValueError("Invalid study assignment")
    token = secrets.token_urlsafe(32)
    with _transaction(db, create=True) as conn:
        _append(conn, _actor(token), edition, "start", time.time() if now is None else now,
                dict(condition=condition, kind=kind, familiarity=familiarity))
    return token


def _state(events, now):
    _, assignment = events["start"]
    due_at = None
    phase = "immediate"
    if "immediate" in events:
        due_at = events["immediate"][0] + DELAY
        phase = "waiting" if now < due_at else "retention"
    if "retention" in events:
        phase = "complete"
    return dict(condition=assignment["condition"], kind=assignment["kind"],
                phase=phase, due_at=due_at)


def resume(db, edition, token, *, now=None, kind=None):
    now = time.time() if now is None else now
    actor = _actor(token)
    with _transaction(db) as conn:
        events, previous = _history(conn, edition, actor, kind)
        state = _state(events, now)
        if state["phase"] == "retention" and "return" not in events:
            _append(conn, actor, edition, "return", now, {}, previous)
        return state


def _validate(questions, answers, effort, challenge):
    by_id = {q["id"]: q for q in questions}
    if not isinstance(answers, dict) or not answers.keys() <= by_id.keys():
        raise ValueError("Unknown assessment item")
    for key, a in answers.items():
        if (not isinstance(a, dict) or set(a) != {"choice", "reason", "confidence"}
                or type(a["choice"]) is not int or not 0 <= a["choice"] < len(by_id[key]["choices"])
                or type(a["confidence"]) is not int or not 0 <= a["confidence"] <= 100
                or not isinstance(a["reason"], str) or not a["reason"].strip()
                or len(a["reason"]) > 4000):
            raise ValueError("Each answer needs a choice, reason and confidence from 0 to 100")
    times = ("reading_ms", "answer_ms", "actions")
    if (not isinstance(effort, dict) or set(effort) != {*times, "help"}
            or type(effort["help"]) is not bool
            or any(type(effort[k]) is not int or effort[k] < 0 for k in times)):
        raise ValueError("Invalid effort record")
    if challenge is not None and (
            not isinstance(challenge, dict)
            or set(challenge) != {"claim", "hash", "reason", "correction", "source"}
            or any(not isinstance(v, str) or len(v) > 4000 for v in challenge.values())
            or not challenge["reason"].strip()):
        raise ValueError("Invalid challenge")


def submit(db, edition, token, phase, questions, answers, effort, challenge, *, now=None, kind=None):
    """Save raw responses once. Omitted items remain missing, even on replay."""
    now = time.time() if now is None else now
    actor = _actor(token)
    with _transaction(db) as conn:
        events, previous = _history(conn, edition, actor, kind)
        if phase not in ("immediate", "retention") or phase != _state(events, now)["phase"]:
            raise ValueError("This assessment is not open")
        if phase == "retention" and "return" not in events:
            raise ValueError("Resume the session to open the follow-up questions first")
        _validate(questions, answers, effort, challenge)
        data = dict(answers=answers, effort=effort, challenge=challenge)
        _append(conn, actor, edition, phase, now, data, previous)
        events[phase] = (now, data)
        return _state(events, now)


def metrics(items):
    """Confidence is the estimated probability that the selected answer is correct."""
    scored = [i for i in items if not i["missing"]]
    return dict(answered=len(scored), missing=len(items) - len(scored),
                correct=sum(i["correct"] for i in scored),
                confident_errors=sum(not i["correct"] and i["confidence"] >= 80 for i in scored),
                brier=sum((i["confidence"] / 100 - i["correct"]) ** 2
                          for i in scored) / len(scored) if scored else None)


def _items(questions, answers, blind):
    for q in questions:
        a = answers.get(q["id"])
        item = dict(id=q["id"], dimension=q["dimension"], missing=a is None)
        if blind:
            item.update(prompt=q["prompt"], rubric=q["rubric"],
                        response=q["choices"][a["choice"]] if a else None,
                        reason=a["reason"] if a else None)
        elif a:
            item.update(correct=a["choice"] == q["correct"], confidence=a["confidence"],
                        choice=a["choice"])
        yield item


def _phase_row(edition, actor, events, phase, questions, blind):
    started, assignment = events["start"]
    finished, data = events.get(phase, (None, {}))
    row = dict(edition=edition, actor=actor, kind=assignment["kind"],
               phase=phase, submitted=finished is not None)
    if not blind:
        start_at = started if phase == "immediate" else events.get("return", (None,))[0]
        row.update(assignment, started_at=start_at, submitted_at=finished)
        if phase == "retention" and start_at is not None:
            row["delay_seconds"] = start_at - events["immediate"][0]
    if finished is None:
        return row

    if data["challenge"]:
        row["challenge"] = dict(**data["challenge"], status="unreviewed")
    items = list(_items(questions, data["answers"], blind))
    row["items"] = items
    if not blind:
        row.update(effort=data["effort"], challenged=bool(data["challenge"]),
                   totals=metrics(items), dimensions={
                       d: metrics([i for i in items if i["dimension"] == d])
                       for d in sorted({i["dimension"] for i in items})})
        if start_at is not None:
            row["elapsed_ms"] = round((finished - start_at) * 1000)
    return row


def report(db, guide, *, blind=False):
    """One JSON-compatible row per observed phase. Never pool different editions."""
    edition = edition_id(guide)
    with _transaction(db, readonly=True) as conn:
        actors = conn.execute("SELECT actor FROM study_events WHERE edition=? AND event='start'"
                              " ORDER BY actor", (edition,))
        for (actor,) in actors:
            events, _ = _history(conn, edition, actor)
            yield _phase_row(edition, actor, events, "immediate", guide["immediate"], blind)
            if "return" in events or "retention" in events:
                yield _phase_row(edition, actor, events, "retention", guide["retention"], blind)


def main(argv=None):
    parser = argparse.ArgumentParser(description="Export private study observations as JSON Lines")
    parser.add_argument("db", type=Path)
    parser.add_argument("guide", type=Path)
    parser.add_argument("--blind", action="store_true", help="Export responses and rubric without assignment or scores")
    args = parser.parse_args(argv)
    try:
        guide = json.loads(args.guide.read_text(encoding="utf-8"))
        # Verify every selected chain before emitting any results.
        rows = list(report(args.db, guide, blind=args.blind))
    except (OSError, sqlite3.Error, ValueError, KeyError, TypeError) as exc:
        parser.error(f"Cannot export study observations ({exc})")
    if not rows:
        parser.error("No sessions match this edition. Check the guide revision and log.")
    for row in rows:
        print(json.dumps(row, ensure_ascii=False))


if __name__ == "__main__":
    main()
