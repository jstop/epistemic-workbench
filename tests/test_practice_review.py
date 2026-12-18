"""Synthetic practice exports only. The review utility never opens a learner store."""
import hashlib
import json

import pytest

from epist import practice, practice_review as review


PACK = [
    practice.seal(dict(transfer=dict(prompt="Why this path?", rubric="Check the stated map limit."),
                       notes="private author annotation")),
    practice.seal(dict(transfer=dict(prompt="Other topic", rubric="Unrelated rubric"))),
]
EDITION = PACK[0]["edition"]
ANSWER = dict(response="The two paths differ in slope.", reason="A contour line crosses the ridge.",
              skipped=False, confidence=77, help=False, stance="I reject the recommendation.")


def history(mode="D", *, kinds=None, answer=None, overrides=None):
    if kinds is None:
        kinds = ["start"] + (["predict"] if mode in ("C", "D") else [])
        kinds += ["lesson"] + (["adjust", "adjust"] if mode == "D" else [])
        kinds += ["teach"] if mode == "E" else []
        kinds += ["transfer", "answer", "challenge", "challenge"]
    records = []
    previous = EDITION
    for i, kind in enumerate(kinds, start=1):
        data = dict(ANSWER if answer is None else answer) if kind == "answer" else {"text": "Hidden Δ"}
        event = dict(previous=previous, seq=i, edition=EDITION, mode=mode, kind=kind, ms=i * 100, data=data)
        event.update((overrides or {}).get(i, {}))
        message = json.dumps(event, ensure_ascii=False, indent=1)
        previous = hashlib.sha256(message.encode("utf-8")).hexdigest()
        records.append(dict(message=message, digest=previous))
    return dict(protocol="practice/v1", events=records), previous


@pytest.mark.parametrize("mode", "ABCDE")
def test_blind_packet_and_descriptive_join(mode):
    export, head = history(mode)
    blank = review.replay(export, head, PACK, blind=True)
    assert blank == dict(head=head, **PACK[0]["transfer"], response=ANSWER["response"],
                         reason=ANSWER["reason"], skipped=False, review=dict.fromkeys(review.AXES))
    grades = dict(blank, review=dict(blank["review"], evidence=1, application=0))
    result = review.replay(export, head, PACK, grades=grades)
    assert result["mode"] == mode and result["edition"] == EDITION
    assert result["elapsed_ms"] == (len(export["events"]) - 3) * 100
    assert result["transfer_ms"] == 100 and result["challenges"] == 2
    assert result["axes"] == grades["review"] and result["axes"]["assumptions"] is None
    assert result["confidence"] == 77 and result["assistance"] == "no_help_reported"
    for secret in ("Hidden", "Other topic", "author annotation", ANSWER["stance"]):
        assert secret not in json.dumps([blank, result])
    for secret in ("rubric", "response", "reason", "stance", "score", "mastery"):
        assert secret not in result


def test_walkthrough_context_is_descriptive_only():
    assert review.replay(*history("B"), PACK)["after_walkthrough"] is None
    for flag in (False, True):
        export, head = history("B", overrides={1: {"data": {"walkthrough": flag}}})
        assert review.replay(export, head, PACK)["after_walkthrough"] is flag
        assert "after_walkthrough" not in review.replay(export, head, PACK, blind=True)
    for mode, flag in (("D", True), ("B", "yes")):
        with pytest.raises(ValueError):
            review.replay(*history(mode, overrides={1: {"data": {"walkthrough": flag}}}), PACK)


def test_skip_is_missing_and_help_is_self_reported():
    kinds = ["start", "lesson", "transfer", "answer"]
    export, head = history("A", kinds=kinds, answer=dict(ANSWER, skipped=True, confidence=None))
    blank = review.replay(export, head, PACK, blind=True)
    assert blank["skipped"] and blank["response"] == blank["reason"] == ""
    result = review.replay(export, head, PACK, grades=blank)
    assert result["assistance"] == "skipped" and result["challenges"] == 0
    blank["review"]["evidence"] = 0
    with pytest.raises(ValueError):
        review.replay(export, head, PACK, grades=blank)
    helped = history("B", kinds=kinds, answer=dict(ANSWER, help=True, confidence=None),
                     overrides={4: {"ms": 300}})
    result = review.replay(*helped, PACK)
    assert result["assistance"] == "help_reported" and result["transfer_ms"] == 0
    assert result["confidence"] is None and all(v is None for v in result["axes"].values())


@pytest.mark.parametrize("mode,kinds", [
    ("A", []), ("AB", ["start", "lesson", "transfer", "answer"]),
    ("B", ["start", "predict", "lesson", "transfer", "answer"]),
    ("C", ["start", "lesson", "transfer", "answer"]),
    ("D", ["start", "predict", "lesson", "teach", "transfer", "answer"]),
    ("E", ["start", "lesson", "transfer", "answer"]),
    ("A", ["start", "adjust", "lesson", "transfer", "answer"]),
    ("C", ["start", "predict", "lesson", "adjust", "transfer", "answer"]),
    ("E", ["start", "lesson", "teach", "transfer"]),
    ("A", ["start", "lesson", "challenge", "transfer", "answer"]),
    ("B", ["start", "lesson", "transfer", "answer", "answer"]),
])
def test_only_complete_mode_specific_sequences(mode, kinds):
    with pytest.raises(ValueError):
        review.replay(*history(mode, kinds=kinds), PACK)


@pytest.mark.parametrize("change", [
    {1: dict(previous="0" * 64)}, {1: dict(seq=True)}, {1: dict(ms=-1)},
    {2: dict(edition=PACK[1]["edition"])}, {2: dict(mode="C")}, {2: dict(seq=1)},
    {2: dict(ms=99)}, {2: dict(ms=200.0)}, {2: dict(previous=EDITION)},
    {3: dict(data=[])}, {3: dict(extra=None)},
])
def test_rehashed_impossible_traces_are_rejected(change):
    with pytest.raises(ValueError):
        review.replay(*history(overrides=change), PACK)


@pytest.mark.parametrize("change", [
    dict(reason=" "), dict(response=""), dict(stance=1), dict(extra=1),
    dict(confidence=101), dict(confidence=-1), dict(confidence=False), dict(help=1), dict(skipped=0),
])
def test_rejects_invalid_answers(change):
    with pytest.raises(ValueError):
        review.replay(*history(answer=dict(ANSWER, **change)), PACK)


def test_independent_receipt_exact_bytes_and_pack_binding():
    export, head = history()
    changed = dict(PACK[0], transfer=dict(PACK[0]["transfer"], rubric="An easier rubric"))
    for pack in ([changed], PACK + [PACK[0]], PACK[1:], {"items": PACK}):
        with pytest.raises(ValueError):
            review.replay(export, head, pack)
    with pytest.raises(ValueError, match="receipt"):
        review.replay(dict(export, events=export["events"][:-1]), head, PACK)
    export["events"][0]["message"] += " "
    with pytest.raises(ValueError, match="digest"):
        review.replay(export, head, PACK)
    record = export["events"][0]
    record["message"] = '{"seq":1,' + record["message"][1:]
    record["digest"] = hashlib.sha256(record["message"].encode()).hexdigest()
    with pytest.raises(ValueError, match="Duplicate"):
        review.replay(export, head, PACK)


def test_grade_packet_cannot_change_text_score_stance_or_cross_receipts():
    export, head = history()
    blank = review.replay(export, head, PACK, blind=True)
    for change in (dict(head=EDITION), dict(reason="New text"), dict(skipped=0), dict(stance=0),
                   dict(review={}), dict(review=dict(blank["review"], stance=1)),
                   dict(review=dict(blank["review"], application=True)),
                   dict(review=dict(blank["review"], evidence=2))):
        with pytest.raises(ValueError):
            review.replay(export, head, PACK, grades=dict(blank, **change))
    other = history(answer=dict(ANSWER, stance="I agree."))
    with pytest.raises(ValueError, match="receipt"):
        review.replay(*other, PACK, grades=blank)
    assert review.replay(*other, PACK)["axes"] == review.replay(export, head, PACK)["axes"]


def test_cli_round_trip_and_invalid_receipt(tmp_path, capsys):
    export, head = history()
    files = [tmp_path / name for name in ("record.json", "pack.json", "review.json")]
    record, pack, grades = files
    record.write_text(json.dumps(export))
    pack.write_text(json.dumps(PACK))
    args = [str(record), "--head", head, "--pack", str(pack)]
    review.main([*args, "--blind"])
    packet = json.loads(capsys.readouterr().out)
    packet["review"]["counterexample"] = 1
    grades.write_text(json.dumps(packet))
    review.main([*args, "--grades", str(grades)])
    assert json.loads(capsys.readouterr().out)["axes"]["counterexample"] == 1
    grades.write_text("null")
    for invalid in ([str(record), "--head", EDITION, "--pack", str(pack)],
                    [*args, "--grades", str(grades)], [*args, "--blind", "--grades", str(grades)]):
        with pytest.raises(SystemExit) as error:
            review.main(invalid)
        assert error.value.code == 2
        assert capsys.readouterr().out == ""
