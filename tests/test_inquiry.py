"""Private transcript review uses disposable documents and an isolated journal."""
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
import hashlib
import json
import sqlite3

import pytest

from epist.inquiry import Inquiry
from epist.peer_log import Stale
from epist.study import edition_id


@pytest.fixture
def case(tmp_path):
    raw = "[00:00:00] A new trail?\n[00:00:00] Yes.\n[00:00:03] If the town agrees.\n".encode()
    (tmp_path / "source.txt").write_bytes(raw)
    passage = dict(start=1, end=2, label="Opening", note="The reply sounds definite.")
    issue = dict(id="plan", title="Plans", question="Is the trail approved?",
                 reading="The speaker supports it.", alternative="Agreement is conditional.",
                 crux="Who decides?", passages=[passage], search="How are trails approved?")
    guide = dict(title="Trail meeting", introduction="Follow a request.", caution="Check speakers.",
                 source=dict(title="Minutes", path="source.txt", sha256=hashlib.sha256(raw).hexdigest()),
                 issues=[issue, dict(issue, id="support")])
    path = tmp_path / "guide.json"
    path.write_text(json.dumps(guide))
    return Inquiry(path, tmp_path / "review.sqlite")


def test_speaker_suggestions_are_editorial_and_bounded(case):
    guide = json.loads(case.path.read_text())
    passage = guide["issues"][0]["passages"][0]
    turns = [dict(start=1, speaker="Hiker"), dict(start=2, speaker="Ranger")]
    passage["turns"] = turns
    case.path.write_text(json.dumps(guide))
    data = Inquiry(case.path, case.db).snapshot()
    assert data["issues"][0]["passages"][0]["turns"] == turns
    assert data["lines"] == [{"time":"00:00:00", "text":"A new trail?"},
                            {"time":"00:00:00", "text":"Yes."},
                            {"time":"00:00:03", "text":"If the town agrees."}]
    for invalid in ([], turns[1:], turns[::-1], turns * 2, [dict(start=3, speaker="Ranger")]):
        passage["turns"] = invalid
        case.path.write_text(json.dumps(guide))
        with pytest.raises(ValueError):
            Inquiry(case.path, case.db)


def note(state, **extra):
    return dict(dict(head=state["head"], kind="note", issue="plan", relation="correction",
                     text="The last line gives a condition."), **extra)


def test_new_issue_and_contested_correction_are_projected_without_rewriting(case):
    original = case.snapshot()
    assert not case.db.exists() and original["events"] == []
    assert original["head"] == original["edition"] == case.edition
    assert "source.txt" not in json.dumps(original)
    assert original["lines"][1] == {"time": "00:00:00", "text": "Yes."}
    state = case.append(dict(head=original["head"], kind="issue", issue="", title="Authority",
                             question="Whose permission matters?", start=2, end=3))
    assert case.db.stat().st_mode & 0o077 == 0
    issue = state["head"]
    assert state["issues"][-1]["id"] == issue
    assert state["issues"][-1]["passages"][0]["start"] == 2
    state = case.append(note(state, issue=issue, title="Trail handbook", start=3, end=3,
                             excerpt="A vote is required.", url=""))
    target = state["head"]
    for status in ("accepted", "disputed", "open"):
        state = case.append(dict(head=state["head"], kind="review", issue=issue, target=target,
                                 status=status, text="A local review reason."))
    assert [e["status"] for e in state["events"][2:]] == ["accepted", "disputed", "open"]
    assert state["issues"][:2] == original["issues"] and state["lines"] == original["lines"]
    previous = state["edition"]
    for event in state["events"]:
        assert event["previous"] == previous and event["actor"] == "reader:local"
        assert event["id"] == edition_id({k: v for k, v in event.items() if k != "id"})
        previous = event["id"]
    assert Inquiry(case.path, case.db).snapshot() == state


def test_correction_names_the_disputed_statement(case):
    state = case.snapshot()
    for focus in ("question", "reading", "alternative", "crux", "passage"):
        state = case.append(note(state, focus=focus, start=1, end=2))
        assert state["events"][-1]["focus"] == focus
    for invalid in ("passage", "something-else"):
        with pytest.raises(ValueError):
            case.append(note(state, focus=invalid))
    state = case.append(dict(head=state["head"], kind="issue", issue="", title="Travel",
                             question="Can we get there?", start=1, end=1))
    with pytest.raises(ValueError):
        case.append(note(state, issue=state["head"], focus="alternative"))


def test_selected_search_and_manual_references(case):
    state = case.append(note(case.snapshot(), relation="context", start=None, end=None,
                             title="", url="https://example.org/trail", excerpt=""))
    assert "start" not in state["events"][0] and "ai" not in state["events"][0]
    meta = dict(query="footpaths", at=123, model="fixture")
    state = case.append(note(state, relation="supports", title="Trail proposal",
                             url="https://example.org/", ai=meta))
    assert case.snapshot()["events"][-1]["ai"] == meta
    with pytest.raises(ValueError):
        case.append(dict(head=state["head"], kind="review", issue="support",
                         target=state["head"], status="accepted", text="Wrong issue"))


@pytest.mark.parametrize("change", [
    {"actor": "owner"}, {"kind": "approve"}, {"issue": "missing"}, {"text": " "},
    {"relation": "fact"}, {"start": 0, "end": 1}, {"start": True, "end": 3},
    {"start": 3, "end": 2}, {"start": 1, "end": 4}, {"end": 1},
    {"url": "javascript:alert(1)"}, {"url": "https://user@example.org"},
    {"url": "http://not a host/"}, {"url": "//example.org"},
    {"url": "https://example.org:invalid/"}, {"url": "https://[bad"},
    {"ai": {"query": "trails", "model": "fixture", "at": 1}},
    {"url": "https://example.org", "ai": {"query": "trail", "model": "fixture", "at": True}},
])
def test_invalid_note_never_appended(case, change):
    original = case.snapshot()
    with pytest.raises(ValueError):
        case.append(note(original, **change))
    assert case.snapshot() == original


def test_parallel_tabs_must_review_intervening_changes(case):
    first = case.snapshot()

    def append(text):
        try:
            case.append(note(first, text=text))
            return True
        except Stale:
            return False

    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sum(pool.map(append, ("Yes", "Perhaps"))) == 1
    assert len(case.snapshot()["events"]) == 1


def test_guide_and_transcript_cannot_be_rebased(case):
    state = case.append(note(case.snapshot()))
    guide = json.loads(case.path.read_text())
    guide["title"] = "Different"
    case.path.write_text(json.dumps(guide))
    with pytest.raises(ValueError, match="guide changed"):
        case.append(note(state))
    with pytest.raises(ValueError, match="different guide"):
        Inquiry(case.path, case.db).snapshot()
    (case.path.parent / "source.txt").write_text("[00:00:00] Rewritten")
    with pytest.raises(ValueError, match="transcript changed"):
        Inquiry(case.path, case.db)


def test_guide_passages_must_resolve_and_source_path_stays_private(case):
    guide = json.loads(case.path.read_text())
    guide["issues"][0]["passages"][0]["end"] = 4
    case.path.write_text(json.dumps(guide))
    with pytest.raises(ValueError, match="range"):
        Inquiry(case.path, case.db)
    guide["source"]["path"] = "absent.txt"
    case.path.write_text(json.dumps(guide))
    with pytest.raises(ValueError, match="Cannot open") as err:
        case.snapshot()
    assert "absent" not in str(err.value)


def test_foreign_database_is_untouched(case):
    body = note(case.snapshot())
    with closing(sqlite3.connect(case.db)) as conn, conn:
        conn.execute("CREATE TABLE original (entry TEXT)")
    before = case.db.read_bytes()
    with pytest.raises(ValueError, match="dedicated"):
        case.append(body)
    assert before == case.db.read_bytes()


@pytest.mark.parametrize("statement", [
    "DELETE FROM inquiry_events WHERE seq=2",
    "UPDATE inquiry_events SET event=replace(event, 'last line', 'first line')",
    "UPDATE inquiry SET head='forged'",
    "CREATE TABLE other (value TEXT)",
])
def test_edited_truncated_or_repurposed_log_is_refused(case, statement):
    state = case.append(note(case.snapshot()))
    state = case.append(note(state))
    with closing(sqlite3.connect(case.db)) as conn, conn:
        conn.execute(statement)
    with pytest.raises(ValueError):
        case.snapshot()
    with pytest.raises(ValueError):
        case.append(note(state))
