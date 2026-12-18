"""Synthetic projection tests. Signature and access checks belong to the log."""
import json

import pytest

from epist.peer_review import Review


def baseline():
    def step(name, *requires):
        return dict(claim=name, hash="hash-" + name, explanation="Initial " + name,
                    requires=list(requires), evidence=dict(evidence_id="source-" + name))

    return dict(
        edition="draft",
        steps=[step("distance"), step("grade"), step("duration", "distance", "grade"),
               step("supplies", "duration")],
        compare=["distance", "grade"], contrast=[],
        cases=[dict(cells=[dict(result="Ridge", why="Shorter"),
                           dict(result="Ridge", why="Gentler")])],
    )


def challenge(room, claim="distance"):
    step = next(s for s in room.view()["reading"]["steps"] if s["claim"] == claim)
    return dict(type="challenge", claim=claim, version=step["version"],
                reason="The shortcut is closed.", source="source-distance",
                correction="Use the route around the closure.",
                cells=[dict(result="Valley", why="Detour")] if claim == "distance" else [])


def review(thread, decision="accept"):
    return dict(type="review", thread=thread, decision=decision, reason="Checked the map.")


def test_shared_evidence_id_requires_a_specific_passage():
    draft = baseline()
    draft["steps"][1]["evidence"] = dict(evidence_id="source-distance", quote="Steep climb")
    room = Review(draft)
    action = challenge(room)
    for bad in (action, dict(action, source_claim="supplies")):
        with pytest.raises(ValueError, match="specific source"):
            room.apply("a", bad, "p", 1)
    room.apply("a", dict(action, source_claim="grade"), "p", 1)
    assert room.view()["threads"][0]["source_claim"] == "grade"


def test_replay_keeps_provenance_disagreement_and_recomputes_examples():
    reading = baseline()
    room = Review(reading)
    proposal = challenge(room)
    first = room.view()["reading"]
    events = [
        ("a", proposal, "p", 1),
        ("b", dict(proposal, correction="Use a second path."), "q", 2),
        ("a", review("q", "dispute"), "r", 3),
        ("c", dict(proposal, correction="Remeasure later."), "s", 4),
        ("b", challenge(room, "duration"), "t", 5),
    ]
    for event in events:
        room.apply(*event)
    assert room.view()["reading"] == first
    accept = ("b", review("p"), "u", 6)
    room.apply(*accept)
    state = room.view()
    current, threads = state["reading"], state["threads"]
    assert [t["status"] for t in threads] == ["accepted", "disputed", "stale", "pending"]
    assert threads[0]["affected"] == ["duration", "supplies"]
    assert threads[0]["actor"] == "a" and threads[0]["at"] == 1
    assert threads[0]["review"] == dict(id="u", actor="b", decision="accept",
                                        reason="Checked the map.", at=6)
    assert threads[0]["before"] == "Initial distance"
    assert threads[0]["before_cells"] == [reading["cases"][0]["cells"][0]]
    assert threads[0]["source"] == "source-distance"
    assert current["cases"][0]["cells"][0]["result"] == "Valley"
    assert current["contrast"] == [0]
    assert current["steps"][0]["explanation"] == proposal["correction"]
    assert current["steps"][0]["hash"] == first["steps"][0]["hash"]
    assert current["steps"][1:] == first["steps"][1:]
    assert current["steps"][0]["version"] != proposal["version"]
    assert reading == baseline()

    replay = Review(reading)
    for event in [*events, accept]:
        replay.apply(*event)
    assert json.loads(json.dumps(replay.view())) == state
    # Mutating the input action or a rendered view cannot change the history.
    proposal["cells"][0]["result"] = "Forged"
    current["steps"].clear()
    threads[0]["review"].clear()
    assert replay.view() == room.view()
    for key in ("p", "q", "s"):
        with pytest.raises(ValueError):
            room.apply("d", review(key), "invalid", 7)


def test_restoring_original_words_and_cells_does_not_revalidate_an_old_signature():
    room = Review(baseline())
    old = challenge(room)
    room.apply("a", old, "p", 1)
    room.apply("b", review("p"), "q", 2)
    thread = room.view()["threads"][0]
    undo = dict(challenge(room), correction=thread["before"], cells=thread["before_cells"])
    room.apply("b", undo, "r", 3)
    room.apply("a", review("r"), "s", 4)
    assert room.view()["reading"]["contrast"] == []
    assert room.view()["threads"][1]["before_cells"] == old["cells"]
    with pytest.raises(ValueError, match="stale"):
        room.apply("c", old, "t", 5)


def test_version_pins_edition_and_claim_even_for_a_cell_only_correction():
    room = Review(baseline())
    change = dict(challenge(room), correction="Initial distance")
    for field in ("hash", "claim"):
        draft = baseline()
        draft["steps"][0][field] = "other"
        assert Review(draft).view()["reading"]["steps"][0]["version"] != change["version"]
    with pytest.raises(ValueError, match="stale"):
        Review(dict(baseline(), edition="second")).apply("a", change, "p", 1)
    room.apply("a", change, "p", 1)
    room.apply("b", review("p"), "q", 2)
    assert room.view()["reading"]["steps"][0]["version"] != change["version"]


def test_objections_remain_visible_and_reviews_must_be_independent():
    room = Review(baseline())
    room.apply("a", dict(challenge(room), correction="", cells=[]), "p", 1)
    room.apply("b", challenge(room, "duration"), "q", 2)
    before = room.view()
    for decision in [review("p"), review("q"), review("q", "dispute"), review("q", "retire"),
                     review("unknown"), dict(review("p", "dispute"), actor="forged")]:
        with pytest.raises(ValueError):
            room.apply("b", decision, "invalid", 3)
    assert room.view() == before
    room.apply("a", review("q"), "r", 4)
    assert room.view()["threads"][0]["status"] == "pending"
    assert room.view()["reading"]["steps"][2]["explanation"] != "Initial duration"
    assert room.view()["reading"]["cases"] == before["reading"]["cases"]
    with pytest.raises(ValueError, match="Duplicate"):
        room.apply("a", challenge(room), "r", 5)


@pytest.mark.parametrize("changes", [
    {"actor": "forged"}, {"type": "publish"}, {"claim": []}, {"version": "old"},
    {"source": "unrecorded"}, {"reason": " "}, {"reason": "x" * 4001}, {"reason": "\ud800"},
    {"correction": None}, {"correction": ""}, {"cells": []}, {"cells": None},
    {"cells": [dict(result="Valley", why="", extra="x")]},
    {"cells": [dict(result=False, why="Changed")]},
    {"cells": [dict(result="Valley", why="  ")]},
    {"correction": "Initial distance", "cells": [dict(result="Ridge", why="Shorter")]},
])
def test_invalid_challenge_is_atomic(changes):
    room = Review(baseline())
    before = room.view()
    with pytest.raises(ValueError):
        room.apply("a", dict(challenge(room), **changes), "invalid", 1)
    assert room.view() == before
