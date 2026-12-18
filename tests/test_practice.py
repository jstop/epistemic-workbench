"""Synthetic practice overlays. The private exercise never needs a study session."""
from copy import deepcopy
import json

import pytest
from fastapi.testclient import TestClient

from epist import graph_io, lesson, practice
from test_reader import PRIVATE, bundle, public
from web import reader


LOCAL = "http://127.0.0.1"
API = "/api/practice"


@pytest.fixture
def overlay(bundle):
    store, guide, _ = bundle
    return dict(
        uses_guide=True, reading=lesson.project(store, guide), focus="distance",
        question="Which route?", situation="Two routes", prediction="Predict the choice.",
        teaching_note="Compare grade with length.", teach="Explain the tradeoff.",
        history=dict(kind="objection", before="Only length.", turn="Consider elevation.",
                     limit="One report.", reference="trail log", candidate="draft-1",
                     reviewed_by="agent:fixture", raw_event=PRIVATE),
        transfer=dict(prompt="Which route after rain?", rubric=PRIVATE, correct=PRIVATE),
        author_notes=PRIVATE,
    )


def argument_overlay(overlay):
    item = deepcopy(overlay)
    item.update(uses_guide=False, focus=None, question="Whose preferences matter?")
    for step in item["reading"]["steps"]:
        del step["evidence"]
        step["position"] = dict(text="Prefer the easier climb.", reference="Argument 1",
                                status="asserted", private_notes=PRIVATE)
    return item


def write_pack(path, *items):
    path.write_text(json.dumps([practice.seal(item) for item in items]))
    return path


@pytest.fixture
def opening():
    return dict(
        title="Getting home", setting="Two hikers disagree at a fork.",
        first="Take the shortcut.", second="Stay in the valley.",
        invitation="See the two routes", context_title="The trail map",
        context="The valley follows a river.", contrast="The shortcut crosses a hill.",
        pivot="Look at the climb", pivot_text="It takes longer to climb a steep hill.",
        takeaway="The shortest path can be harder.", next_question="How steep is the hill?",
        views=[
            dict(claim="distance", label="Distance", meaning="Length of trail",
                 result="Shortcut", detail="One mile.", notes=PRIVATE),
            dict(claim="slope", label="Slope", meaning="Grade of trail",
                 result="Valley", detail="Level ground."),
        ],
        groups=[dict(label="Flat", count=12, notes=PRIVATE), dict(label="Uphill", count=9),
                dict(label="Downhill", count=9)],
        rubric=PRIVATE,
    )


def test_story_reveals_only_the_setting_before_the_lesson(bundle, overlay, opening, tmp_path):
    old_start, old_lesson, _ = practice.project(practice.seal(overlay))
    assert "opening" not in old_start and "story" not in old_lesson
    overlay["opening"] = opening
    path = write_pack(tmp_path / "practice.json", overlay)
    client = TestClient(reader.reader_app(*bundle, practice_path=path), base_url=LOCAL)
    assert client.get("/", follow_redirects=False).headers["location"] == "/practice"
    info = public(client.get("/api/read"))
    assert info["invitation"] == opening["invitation"] and opening["takeaway"] not in json.dumps(info)
    start, = public(client.get(API))
    assert start["edition"] != old_start["edition"]
    assert start["opening"] == {k: opening[k] for k in ("title", "setting", "first", "second", "invitation")}
    assert "story" not in start and opening["takeaway"] not in json.dumps(start)
    url = f"{API}/{start['edition']}"
    story = public(client.get(url + "/lesson"))["story"]
    assert set(story) == {"context_title", "context", "contrast", "pivot", "pivot_text",
                          "takeaway", "next_question", "views", "groups"}
    assert [v["claim"] for v in story["views"]] == ["distance", "slope"]
    assert story["groups"][0] == {"label": "Flat", "count": 12}
    assert public(client.get(url + "/transfer")) == {"prompt": overlay["transfer"]["prompt"]}
    del opening["groups"]
    _, explanation, _ = practice.project(practice.seal(argument_overlay(overlay)))
    assert "groups" not in explanation["story"]


def test_invalid_story_cannot_be_served(overlay, opening):
    for edit in (
        lambda o: o.pop("setting"),
        lambda o: o.update(invitation=" "),
        lambda o: o.update(context=None),
        lambda o: o["views"].pop(),
        lambda o: o["views"][0].update(claim="slope"),
        lambda o: o["views"][0].update(claim="unknown"),
        lambda o: o["views"][1].update(meaning=" "),
        lambda o: o["groups"].pop(),
        lambda o: o["groups"][0].update(label=""),
        lambda o: o["groups"][0].update(count=13),
        lambda o: o["groups"][0].update(count=0),
        lambda o: o["groups"][0].update(count=True),
        lambda o: o["groups"][0].update(count=1.5),
    ):
        invalid = deepcopy(opening)
        edit(invalid)
        with pytest.raises(ValueError):
            practice.project(practice.seal(dict(overlay, opening=invalid)))


def test_minimum_common_diagnostic_and_equivalent_alternatives():
    # Each column can be taught by one positive label. A common test needs three.
    rows = ["1000", "0100", "0010", "0001"]
    assert practice.sequence(rows) == ([0, 1, 2], [])
    assert practice.sequence(rows + ["abcd"]) == ([4], [])
    # Repeated signatures survive as explicit groups, ordered by first appearance.
    assert practice.sequence(["00000", "00101", "01000"]) == ([1, 2], [[0, 3], [2, 4]])


@pytest.mark.parametrize("rows", [[], ["x"], ["aa", "bb"], ["ab", "abc"], ["ab"] * 17, ["a" * 12 + "b"]])
def test_degenerate_or_unbounded_diagnostic_fails_closed(rows):
    with pytest.raises(ValueError):
        practice.sequence(rows)


def test_partial_separation_does_not_claim_a_complete_contrast(overlay):
    item = argument_overlay(overlay)
    reading = item["reading"]
    reading["steps"].append(dict(reading["steps"][0], claim="alternate"))
    reading["compare"].append("alternate")
    cells = reading["cases"][0]["cells"]
    cells.append(dict(cells[0], why="A different reason for the same result."))
    start, lesson_view, _ = practice.project(practice.seal(item))
    assert start["alternatives"] == 3 and start["ties"] == [[0, 2]]
    assert lesson_view["selected"] == [0] and lesson_view["reading"]["contrast"] == []


def test_pin_covers_private_metadata_and_guide_drift(overlay, tmp_path):
    original = deepcopy(overlay["reading"])
    path = tmp_path / "pack.json"
    sealed = practice.seal(overlay)
    with pytest.raises(ValueError):
        practice.seal(sealed)
    modified = deepcopy(sealed)
    modified["transfer"]["rubric"] = "Different criterion"
    path.write_text(json.dumps([modified]))
    with pytest.raises(ValueError, match="edition"):
        practice.load_pack(path, original)
    overlay["reading"]["steps"][0]["evidence"]["quote"] = "Different text"
    with pytest.raises(ValueError, match="pinned"):
        practice.load_pack(write_pack(path, overlay), original)
    for items in ([], [overlay, overlay]):
        with pytest.raises(ValueError):
            practice.load_pack(write_pack(path, *items), overlay["reading"])


def test_resealing_cannot_bypass_source_type_or_teaching_checks(overlay):
    for invalid in (False, 1, None):
        with pytest.raises(ValueError):
            practice.project(practice.seal(dict(overlay, uses_guide=invalid)))
    argument = argument_overlay(overlay)
    with pytest.raises(ValueError):
        practice.project(practice.seal(dict(argument, uses_guide=True)))
    argument["reading"]["steps"][0]["evidence"] = overlay["reading"]["steps"][0]["evidence"]
    with pytest.raises(ValueError):
        practice.project(practice.seal(argument))
    for change in (
        lambda i: i.update(focus="missing"),
        lambda i: i["history"].update(reviewed_by=" "),
        lambda i: i["reading"]["steps"].reverse(),
        lambda i: i["reading"]["compare"].append("distance"),
        lambda i: i["reading"]["cases"][0]["cells"].pop(),
        lambda i: i["transfer"].update(prompt=i["reading"]["cases"][0]["facts"]),
        lambda i: i["transfer"].update(rubric=""),
    ):
        invalid = deepcopy(overlay)
        change(invalid)
        with pytest.raises(ValueError):
            practice.project(practice.seal(invalid))


def test_reader_factory_serves_only_allowlisted_material(bundle, overlay, tmp_path, monkeypatch):
    store, guide, db = bundle
    before = graph_io.export_graph(store)
    path = write_pack(tmp_path / "practice.json", overlay, argument_overlay(overlay))
    guide_path = tmp_path / "guide.json"
    guide_path.write_text(json.dumps(guide))
    for name, value in dict(EPIST_PRACTICE=path, EPIST_WORKSPACES=store.home.parent,
                            EPIST_LESSON=guide_path, EPIST_STUDY_KIND="demo", EPIST_STUDY_DB=db).items():
        monkeypatch.setenv(name, str(value))
    client = TestClient(reader.create_app(), base_url=LOCAL)
    assert public(client.get("/api/read"))["practice"] is True
    first, second = public(client.get(API))
    assert first["edition"] != second["edition"]
    assert first["probes"] == [{"label": "Hill", "facts": "A steep shortcut"}]
    assert set(first["choices"]) == {"Short", "Long"}
    for start in (first, second):
        assert not {"reading", "history", "transfer", "steps", "selected", "focus"} & start.keys()
        url = f"{API}/{start['edition']}"
        view = public(client.get(url + "/lesson"))
        assert view["selected"] == [0] and view["history"]["candidate"] == "draft-1"
        assert "transfer" not in view and overlay["transfer"]["prompt"] not in json.dumps(view)
        step = view["reading"]["steps"][0]
        if start is first:
            assert step["evidence"]["evidence_id"] == "ev1" and "position" not in step
            assert view["focus"] == "distance" and view["reading"]["editor"] is None
        else:
            assert step["position"]["status"] == "asserted" and "evidence" not in step
            assert view["focus"] is None
        assert public(client.get(url + "/transfer")) == {"prompt": overlay["transfer"]["prompt"]}
        assert client.get(url + "/rubric").status_code == 404
        assert client.post(url + "/transfer", json={"reason": PRIVATE}).status_code == 405
    assert client.get(API + "/other/lesson").status_code == 404
    assert client.post(API, json={"answer": PRIVATE}).status_code == 405
    assert client.get(API + "/submit").status_code == 404
    assert client.get("/api/peer").status_code == 404
    assert not db.exists() and graph_io.export_graph(store) == before


@pytest.mark.parametrize("kind", ["simulation", "human", "demo"])
def test_opt_in_for_demo_only(bundle, overlay, tmp_path, kind):
    client = TestClient(reader.reader_app(*bundle, kind=kind), base_url=LOCAL)
    assert "practice" not in public(client.get("/api/read"))
    assert client.get(API).status_code == client.get("/practice").status_code == 404
    if kind != "demo":
        with pytest.raises(ValueError, match="separate"):
            reader.reader_app(*bundle, kind=kind, practice_path=write_pack(tmp_path / "pack.json", overlay))


def test_practice_is_loopback_only_and_honors_auth(bundle, overlay, tmp_path, monkeypatch):
    path = write_pack(tmp_path / "pack.json", overlay)
    client = TestClient(reader.reader_app(*bundle, practice_path=path), base_url=LOCAL)
    monkeypatch.setenv("EPISTEME_TOKEN", "synthetic")
    root = f"{API}/{practice.seal(overlay)['edition']}"
    for route in (API, root + "/lesson", root + "/transfer"):
        assert client.get(route).status_code == 401
    client.headers["Authorization"] = "Bearer synthetic"
    res = client.get(API, headers={"Origin": LOCAL})
    assert res.status_code == 200 and res.headers["cache-control"] == "no-store"
    assert res.headers["referrer-policy"] == "no-referrer" and res.headers["x-frame-options"] == "DENY"
    for origin in ("null", LOCAL + ":8113", "https://example.org"):
        assert client.get(API, headers={"Origin": origin}).status_code == 403
    remote = {"Host": "example.org", "Origin": "http://example.org"}
    assert client.get(root + "/lesson", headers=remote).status_code == 403
