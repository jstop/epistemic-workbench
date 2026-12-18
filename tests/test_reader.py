"""Synthetic reader traffic only, including tests of the human assignment policy."""
import json
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from epist import graph_io, lesson, library_client, study
from epist.model import Argument, Claim, Confidence, Edge, Evidence
from epist.store import Store
from web import reader


PRIVATE = "DO-NOT-SERVE"
READ = "/api/read"


@pytest.fixture
def bundle(tmp_path, monkeypatch):
    monkeypatch.delenv("EPISTEME_TOKEN", raising=False)
    store = Store(tmp_path / "workspaces" / "trails")
    store.add_evidence(Evidence("Field notes", PRIVATE, id="map", provenance=dict(
        kind="recorded", evidence_id="ev1", url="https://example.org/map",
        quote="The short trail is steep.", notes=PRIVATE)))
    for key in ("distance", "slope", "unselected"):
        store.add_claim(Claim(key, "", "", Confidence(0.5), id=key, notes=key + PRIVATE))
    store.add_edge(Edge("map", "grounds", "distance"))
    store.add_argument(Argument("slope", ["map"], label=PRIVATE))
    step = dict(source="map", explanation="Compare paths.", section="Paths", scope="On foot", notes=PRIVATE)
    item = dict(choices=["Short", "Long"], correct=0, dimension=PRIVATE, rubric=PRIVATE)
    guide = dict(
        workspace="trails", graph_sha256=study.edition_id(graph_io.export_graph(store)),
        title="Which trail?", topic="Hiking", intro="Pick a route.", crux="Effort",
        alternative="Prefer views", open="Weather", basis="Field notes", key=PRIVATE,
        steps=[dict(step, heading="Length", claim="distance"),
               dict(step, heading="Grade", claim="slope", requires=["distance"])],
        compare=["distance", "slope"],
        cases=[dict(label="Hill", facts="A steep shortcut", outcomes={
            "distance": dict(result="Short", why="Fewer steps", notes=PRIVATE),
            "slope": dict(result="Long", why="Gentler grade")})],
        immediate=[dict(item, id="one", prompt="Which path is shorter?")],
        retention=[dict(item, id="two", prompt="Delayed prompt")])
    return store, guide, tmp_path / "study.db"


def public(response):
    assert response.status_code == 200, response.text
    assert PRIVATE not in response.text and "unselected" not in response.text
    for key in ("correct", "rubric", "dimension", "answers", "score", "graph_sha256"):
        assert f'"{key}"' not in response.text
    return response.json()


def test_minimum_distinguishing_examples():
    # The first row agrees across models. Neither informative row suffices alone.
    rows = ["000", "001", "010", "100"]
    assert lesson.contrast_set(rows) == [1, 2]
    assert lesson.contrast_set(rows + ["abc"]) == [4]
    assert lesson.contrast_set(["001", "110"]) == []
    with pytest.raises(ValueError):
        lesson.contrast_set(["01"] * 17)


@pytest.mark.parametrize("change", [
    {"kind": "asserted"}, {"evidence_id": ""}, {"quote": " "},
    {"url": "file:///private"}, {"url": "https://user@example.org"},
])
def test_rejects_bad_citation_even_when_pinned(bundle, change):
    store, guide, _ = bundle
    store.evidence["map"].provenance.update(change)
    guide["graph_sha256"] = study.edition_id(graph_io.export_graph(store))
    with pytest.raises(ValueError):
        lesson.project(store, guide)


def test_requires_link_order_and_valid_keys(bundle):
    store, guide, _ = bundle
    with pytest.raises(ValueError, match="prerequisites"):
        lesson.project(store, dict(guide, steps=guide["steps"][::-1]))
    with pytest.raises(ValueError, match="marking key"):
        lesson.project(store, dict(guide, retention=[dict(guide["retention"][0], correct=True)]))
    store.edges.clear()
    guide["graph_sha256"] = study.edition_id(graph_io.export_graph(store))
    with pytest.raises(ValueError, match="recorded evidence"):
        lesson.project(store, guide)


def test_author_preview_and_reader_startup_reject_drift(bundle, monkeypatch, tmp_path):
    from web import server
    store, guide, db = bundle
    path = tmp_path / "trails.json"
    monkeypatch.setattr(server, "WORKSPACES_DIR", store.home.parent)
    monkeypatch.setenv("EPIST_GUIDES", str(tmp_path))
    monkeypatch.setenv("EPIST_LESSON", str(path))
    monkeypatch.setenv("EPIST_WORKSPACES", str(store.home.parent))
    monkeypatch.setenv("EPIST_STUDY_DB", str(db))
    monkeypatch.setenv("EPIST_STUDY_KIND", "demo")
    author = TestClient(server.app)
    stress = author.get("/api/workspaces/trails/analysis/stress-test/map")
    assert stress.status_code == 200 and stress.json()["modality"] == "evidence"
    assert stress.json()["crux_questions"]
    preview = "/api/workspaces/trails/lesson"
    assert public(author.get(preview)) is None
    path.write_text(json.dumps(guide))
    reading = public(author.get(preview))["reading"]
    assert reading == lesson.project(store, guide)
    assert public(TestClient(reader.create_app()).get(READ))["edition"] == reading["edition"]
    store.claims["distance"].notes += " changed"
    store.save()
    assert author.get(preview).status_code == 409
    with pytest.raises(ValueError, match="changed"):
        reader.create_app()
    path.write_text(json.dumps(dict(guide, workspace="../trails")))
    with pytest.raises(ValueError, match="Invalid workspace"):
        reader.create_app()
    assert not db.exists()


def test_reader_has_no_author_endpoints_and_honours_auth(bundle, monkeypatch):
    client = TestClient(reader.reader_app(*bundle))
    monkeypatch.setenv("EPISTEME_TOKEN", "synthetic")
    assert client.get(READ).status_code == 401
    assert client.post(READ + "/start", json={}).status_code == 401
    client.headers["Authorization"] = "Bearer synthetic"
    info = client.get(READ)
    assert set(public(info)) == {"kind", "topic", "title", "count", "edition"}
    assert info.headers["cache-control"] == "no-store"
    assert info.headers["referrer-policy"] == "no-referrer"
    for path in ("/api/workspaces", "/api/library/status", "/api/workspaces/trails/graph",
                 "/api/workspaces/trails/export", "/api/workspaces/trails/lesson", "/openapi.json"):
        assert client.get(path).status_code == 404
    assert client.post("/api/workspaces/trails/add-claim", json={}).status_code == 404


def test_read_only_author_preview(bundle, monkeypatch):
    from web import server
    store, _, _ = bundle
    monkeypatch.setattr(server, "WORKSPACES_DIR", store.home.parent)
    monkeypatch.setenv("EPIST_PREVIEW_ONLY", "1")
    client = TestClient(server.app)
    ws = "/api/workspaces/trails"
    assert client.get(ws).json()["preview_only"]
    assert client.get(ws + "/graph").status_code == 200
    assert client.get(ws, headers={"Origin": server.BRAID_ORIGIN}).status_code == 403
    assert client.get(ws + "/braid-bundle").status_code == 403
    assert client.post(ws + "/publish-to-braid").status_code == 403
    assert client.post(ws + "/add-claim", json={"text": "another claim"}).status_code == 403


def test_both_conditions_share_projection_and_instrument(bundle):
    store, guide, _ = bundle
    client = TestClient(reader.reader_app(*bundle))
    body = dict(consent=True, familiarity="new", edition=study.edition_id(guide))
    a, b = [public(client.post(READ + "/start", json=dict(body, condition=c))) for c in ("A", "B")]
    assert (a["condition"], b["condition"]) == ("A", "B") and a["token"] != b["token"]
    assert a["reading"] == b["reading"] == lesson.project(store, guide)
    assert a["reading"]["steps"][1]["evidence"]["quote"] == "The short trail is steep."
    assert a["questions"] == b["questions"] == [
        dict(id="one", prompt="Which path is shorter?", choices=["Short", "Long"])]


def test_assigned_session_challenge_and_retention(bundle, monkeypatch):
    store, guide, db = bundle
    monkeypatch.setattr(reader.secrets, "choice", lambda options: options[-1])
    monkeypatch.setattr(study, "time", SimpleNamespace(time=lambda: now))
    now = 100
    client = TestClient(reader.reader_app(*bundle, kind="human"))
    edition = study.edition_id(guide)
    start = dict(consent=True, familiarity="new", edition=edition)
    for change in ({"consent": False}, {"condition": "A"}, {"edition": "wrong"}):
        assert client.post(READ + "/start", json=dict(start, **change)).status_code == 400
    session = public(client.post(READ + "/start", json=start))
    assert session["condition"] == "B" and "Delayed prompt" not in json.dumps(session)
    code = {"token": session["token"]}
    assert public(client.post(READ + "/resume", json=code)) == session
    challenge = dict(claim="slope", hash="forged", reason="Too broad", correction="In rain", source="map")
    attempt = dict(**code, phase="immediate", edition=edition, challenge=challenge,
                   answers={"one": dict(choice=1, reason="Synthetic", confidence=50)},
                   effort=dict(reading_ms=100, answer_ms=50, actions=2, help=False))
    submit = READ + "/submit"
    assert client.post(submit, json=dict(attempt, edition="wrong")).status_code == 409
    invalid = dict(attempt, challenge=dict(challenge, claim="unselected"))
    assert client.post(submit, json=invalid).status_code == 400
    waiting = public(client.post(submit, json=attempt))
    assert waiting["phase"] == "waiting" and "reading" not in waiting and "questions" not in waiting
    assert client.post(submit, json=attempt).status_code == 400
    row, = study.report(db, guide)
    assert row["challenge"] == dict(challenge, hash=library_client.claim_hash("slope" + PRIVATE),
                                    status="unreviewed")
    assert study.edition_id(graph_io.export_graph(Store(store.home))) == guide["graph_sha256"]
    delayed = dict(attempt, phase="retention", challenge=None, answers={})
    now += 7 * 86400 - 1
    assert client.post(submit, json=delayed).status_code == 400
    now += 1
    # Eligibility alone does not record when the participant opened the
    # questions. A direct submit must not bypass the follow-up timer.
    assert client.post(submit, json=delayed).status_code == 400
    demo = TestClient(reader.reader_app(*bundle))
    assert demo.post(READ + "/resume", json=code).status_code == 400
    assert demo.post(submit, json=delayed).status_code == 400
    assert len(list(study.report(db, guide))) == 1  # Wrong channel cannot record a return.
    retest = public(client.post(READ + "/resume", json=code))
    assert retest["questions"][0]["id"] == "two" and "reading" not in retest
    now += 15
    assert public(client.post(submit, json=delayed))["phase"] == "complete"
    _, followup = study.report(db, guide)
    assert followup["elapsed_ms"] == 15_000
