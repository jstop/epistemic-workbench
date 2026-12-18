"""Synthetic observations only, under the pytest temporary directory."""
from concurrent.futures import ThreadPoolExecutor
import json
import sqlite3

import pytest

from epist import study


def item(key, dimension):
    return dict(id=key, dimension=dimension, prompt=f"Assess {key}",
                choices=["Option zero", "Option one"], correct=1, rubric="Review the stated reason")


GUIDE = {"immediate": [item("q", "evidence"), item("r", "evidence"), item("s", "transfer")],
         "retention": [item("fresh", "transfer")]}
EDITION = study.edition_id(GUIDE)
ANSWER = dict(choice=0, confidence=80, reason="A synthetic response")
EFFORT = dict(reading_ms=200, answer_ms=800, actions=4, help=False)
CHALLENGE = dict(claim="c", hash="abc", reason="Missing evidence", correction="Qualify", source="s")


@pytest.fixture
def session(tmp_path):
    db = tmp_path / "private" / "study.db"
    token = study.start(db, EDITION, "A", "simulation", "new", now=0)
    return db, token


def send(db, token, *, phase="immediate", answers=None, effort=EFFORT, challenge=None, now=1):
    return study.submit(db, EDITION, token, phase, GUIDE[phase],
                        {} if answers is None else answers, effort, challenge, now=now)


def test_session_lifecycle_and_revision_pin(session):
    db, token = session
    assert study.resume(db, EDITION, token, now=1)["phase"] == "immediate"
    changed = study.edition_id({**GUIDE, "workspace": "other"})
    with pytest.raises(ValueError):
        study.resume(db, changed, token)
    with pytest.raises(ValueError):
        study.resume(db, EDITION, token[::-1])
    assert list(study.report(db, {**GUIDE, "workspace": "other"})) == []
    assert not next(study.report(db, GUIDE))["submitted"]
    state = send(db, token)
    due = 1 + 7 * 86400
    assert state == dict(condition="A", kind="simulation", phase="waiting", due_at=due)
    with pytest.raises(ValueError):
        send(db, token, phase="retention", now=due - 1)
    with pytest.raises(ValueError):
        study.resume(db, EDITION, token, now=due, kind="human")
    with pytest.raises(ValueError):
        study.submit(db, EDITION, token, "retention", GUIDE["retention"], {},
                     EFFORT, None, now=due, kind="human")
    assert len(list(study.report(db, GUIDE))) == 1
    assert study.resume(db, EDITION, token, now=due)["phase"] == "retention"
    study.resume(db, EDITION, token, now=due + 2)
    assert send(db, token, phase="retention", answers={"fresh": ANSWER}, now=due + 3)["phase"] == "complete"
    with pytest.raises(ValueError):
        send(db, token, phase="retention", now=due + 4)
    first, delayed = study.report(db, GUIDE)
    assert first["totals"]["missing"] == 3 and first["totals"]["brier"] is None
    assert delayed["delay_seconds"] == 7 * 86400
    assert delayed["elapsed_ms"] == 3000
    assert first["actor"] == delayed["actor"] and first["actor"].startswith("reader:")
    assert token.encode() not in db.read_bytes()


def test_blind_review_separate_from_scoring(session, capsys):
    db, token = session
    answers = {"q": ANSWER, "r": dict(ANSWER, choice=1, confidence=100)}
    send(db, token, answers=answers, challenge=CHALLENGE)
    assert db.stat().st_mode & 0o077 == 0
    assert b'"correct"' not in db.read_bytes() and b'"rubric"' not in db.read_bytes()
    guide = db.parent / "guide.json"
    guide.write_text(json.dumps(GUIDE))
    study.main([str(db), str(guide), "--blind"])
    blind = json.loads(capsys.readouterr().out)
    assert blind["kind"] == "simulation"
    assert blind["items"][0]["response"] == "Option zero"
    assert blind["items"][0]["reason"] == ANSWER["reason"]
    assert blind["items"][0]["rubric"] == GUIDE["immediate"][0]["rubric"]
    for key in ("condition", "choices", "correct", "confidence", "effort", "familiarity"):
        assert json.dumps(key) not in json.dumps(blind)
    row, = study.report(db, GUIDE)
    assert row["actor"] == blind["actor"] and row["condition"] == "A"
    assert row["challenge"] == dict(**CHALLENGE, status="unreviewed")
    assert row["totals"] == dict(answered=2, missing=1, correct=1, confident_errors=1,
                                 brier=pytest.approx(0.32))
    assert row["dimensions"]["evidence"]["correct"] == 1
    assert row["dimensions"]["transfer"]["missing"] == 1
    assert row["effort"] == EFFORT


@pytest.mark.parametrize("bad", [
    {"answers": {"unknown": ANSWER}},
    {"answers": {"q": dict(ANSWER, choice=True)}},
    {"answers": {"q": dict(ANSWER, choice=2)}},
    {"answers": {"q": dict(ANSWER, reason=" ")}},
    {"answers": {"q": dict(ANSWER, confidence=101)}},
    {"answers": {"q": dict(ANSWER, confidence=-1)}},
    {"answers": {"q": dict(ANSWER, actor="owner")}},
    {"effort": dict(EFFORT, actions=-1)},
    {"challenge": dict(CHALLENGE, status="accepted")},
])
def test_invalid_submissions_do_not_consume_session(session, bad):
    with pytest.raises(ValueError):
        send(*session, **bad)
    assert send(*session)["phase"] == "waiting"


def test_duplicate_submit_is_atomic_and_log_detects_changed_history(session):
    db, token = session

    def attempt():
        try:
            send(db, token)
            return True
        except ValueError:
            return False

    with ThreadPoolExecutor(max_workers=2) as executor:
        attempts = [executor.submit(attempt) for _ in range(2)]
        assert sum(a.result() for a in attempts) == 1
    conn = sqlite3.connect(db)
    with conn:
        conn.execute("UPDATE study_events SET at=37 WHERE event='start'")
    conn.close()
    with pytest.raises(ValueError, match="chain"):
        list(study.report(db, GUIDE))


def test_refuses_unrelated_database(tmp_path):
    db = tmp_path / "unrelated.db"
    conn = sqlite3.connect(db)
    with conn:
        conn.execute("CREATE TABLE other (id TEXT)")
    conn.close()
    before = db.read_bytes()
    with pytest.raises(ValueError, match="dedicated"):
        study.start(db, EDITION, "B", "demo", "new")
    assert db.read_bytes() == before
