"""Synthetic exports only. Exercise the reader log, both exports and the grade join."""
import json

import pytest

from epist import study, study_report


def question(key):
    return dict(id=key, dimension=key, choices=["x", "y"], correct=0,
                prompt="Which?", rubric="Give the controlling evidence.")


GUIDE = {"immediate": [question("source"), question("transfer")], "retention": [question("novel")]}
EDITION = study.edition_id(GUIDE)
GOOD = dict(choice=0, confidence=100, reason="record X")
EFFORT = dict(reading_ms=40, answer_ms=60, actions=4, help=True)


@pytest.fixture
def log(tmp_path):
    db = tmp_path / "events.db"
    token = study.start(db, EDITION, "A", "simulation", "new", now=0)
    challenge = dict(claim="node", hash="h", reason="unsupported", correction="qualify", source="s")
    study.submit(db, EDITION, token, "immediate", GUIDE["immediate"],
                 {"source": GOOD, "transfer": GOOD}, EFFORT, challenge, now=2)
    return db, token


def test_blinded_template_and_grade_import(log, tmp_path, capsys):
    db, _ = log
    blind, full, grades = [tmp_path / name for name in ("blind", "full", "grades")]
    blind.write_text(json.dumps(next(study.report(db, GUIDE, blind=True))))
    full.write_text(json.dumps(next(study.report(db, GUIDE))))
    study_report.main([str(blind), "--template"])
    form = json.loads(capsys.readouterr().out)
    assert set(form) == {"edition", "actor", "phase", "items", "challenge",
                         "explanation", "assumptions", "evidence"}
    assert form["items"] == {"source": None, "transfer": None}

    def result(**changes):
        grades.write_text(json.dumps({**form, **changes}))
        study_report.main([str(full), "--grades", str(grades)])
        raw = capsys.readouterr().out
        assert form["actor"] not in raw and "unsupported" not in raw
        return json.loads(raw)[0]["immediate"]

    pending = result()
    assert pending["justified"] == dict(assessed=0, met=0, elapsed_ms=dict(n=0, median=None))
    form.update(items={"source": 1, "transfer": 1}, explanation=1, evidence=1, assumptions=1)
    assert result(evidence=0)["justified"]["met"] == 0
    assert result(items={"source": 1, "transfer": 0})["justified"]["met"] == 0
    assert result(assumptions=None)["justified"]["assessed"] == 0
    scored = result(challenge=0)
    assert scored["challenge"] == dict(submitted=1, graded=1, passed=0)
    assert scored["justified"] == dict(assessed=1, met=1, elapsed_ms=dict(n=1, median=2000))


def test_missingness_calibration_and_return(log):
    db, token = log
    other = study.start(db, EDITION, "A", "simulation", "some", now=0)
    study.submit(db, EDITION, other, "immediate", GUIDE["immediate"],
                 {"transfer": dict(GOOD, choice=1, confidence=80)}, EFFORT, None, now=5)
    study.start(db, EDITION, "A", "simulation", "new", now=0)
    study.resume(db, EDITION, token, now=study.DELAY + 3)
    study.submit(db, EDITION, token, "retention", GUIDE["retention"],
                 {"novel": GOOD}, EFFORT, None, now=study.DELAY + 4)
    group, = study_report.summarize(study.report(db, GUIDE))
    assert group["assigned"] == 3 and group["familiarity"] == {"new": 2, "some": 1}
    first, later = group["immediate"], group["retention"]
    assert first["not_submitted"] == first["complete"] == 1
    assert first["help_requested"] == 2 and first["elapsed_ms"] == dict(n=2, median=3500)
    assert first["reading_ms"] == dict(n=2, median=40)
    assert first["questions"]["brier"] == pytest.approx(0.64 / 3)
    assert first["questions"]["confident_answers"] == 3
    assert first["dimensions"]["transfer"]["confident_errors"] == 1
    assert first["dimensions"]["source"]["missing"] == 1
    assert later["delay_seconds"] == dict(n=1, median=study.DELAY + 1)
    assert later["no_return_observed"] == later["submitted"] == 1
    assert later["elapsed_ms"]["median"] == 1000


def test_never_pool_editions_kinds_or_conditions_and_reject_bad_joins(log):
    row, = study.report(log[0], GUIDE)
    groups = study_report.summarize([
        row, dict(row, actor="b", condition="B"), dict(row, edition="another"),
        dict(row, actor="c", kind="demo"), dict(row, actor="d", kind="human"),
    ])
    assert len(groups) == 5 and all(g["assigned"] == 1 for g in groups)
    blank = study_report._template(row)
    for grades in ([blank, blank], [dict(blank, edition="wrong")], [dict(blank, evidence=True)],
                   [dict(blank, challenge=2)], [dict(blank, items={"unknown": 1})]):
        with pytest.raises(ValueError):
            study_report.summarize([row], grades)
    with pytest.raises(ValueError, match="Duplicate"):
        study_report.summarize([row, row])
    with pytest.raises(ValueError, match="Return"):
        study_report.summarize([dict(row, phase="retention")])


def test_review_cannot_rescue_a_wrong_answer_or_a_skipped_item(log):
    db, _ = log
    for answers in ({"source": GOOD}, {"source": GOOD, "transfer": dict(GOOD, choice=1)}):
        token = study.start(db, EDITION, "B", "simulation", "new", now=0)
        study.submit(db, EDITION, token, "immediate", GUIDE["immediate"], answers, EFFORT, None, now=1)
    rows = [r for r in study.report(db, GUIDE) if r["condition"] == "B"]
    grades = []
    for row in rows:
        form = study_report._template(row)
        form.update(explanation=1, evidence=1, assumptions=1, items=dict.fromkeys(form["items"], 1))
        grades.append(form)
    result, = study_report.summarize(rows, grades)
    assert result["immediate"]["justified"] == dict(assessed=1, met=0, elapsed_ms=dict(n=0, median=None))
    for grade in grades:
        grade["items"]["transfer"] = 1
    with pytest.raises(ValueError, match="missing response"):
        study_report.summarize(rows, grades)
