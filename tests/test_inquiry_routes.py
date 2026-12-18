"""Only the opt-in loopback demo can inspect a transcript or retain a source."""
import json

import pytest
from fastapi.testclient import TestClient

from epist import graph_io, inquiry_search
from test_inquiry import case, note
from test_practice import LOCAL, overlay, write_pack
from test_reader import bundle, public
from web import reader


API = "/api/inquiry"
EVENTS = API + "/events"
SEARCH = API + "/search"
QUERY = dict(query="Regional trail planning", confirm=True)


@pytest.fixture
def client(case, bundle, overlay, monkeypatch, tmp_path):
    store, guide, db = bundle
    original = graph_io.export_graph(store)
    lesson = tmp_path / "lesson.json"
    lesson.write_text(json.dumps(guide))
    for key, value in dict(EPIST_PRACTICE=write_pack(tmp_path / "pack.json", overlay),
                           EPIST_WORKSPACES=store.home.parent, EPIST_LESSON=lesson,
                           EPIST_STUDY_KIND="demo", EPIST_STUDY_DB=db,
                           EPIST_INQUIRY=case.path, EPIST_INQUIRY_DB=case.db).items():
        monkeypatch.setenv(key, str(value))
    monkeypatch.setattr(inquiry_search, "enabled", lambda: False)
    monkeypatch.setattr(inquiry_search, "search", lambda *_: pytest.fail("Unexpected search"))
    with TestClient(reader.create_app(), base_url=LOCAL) as demo:
        yield demo
    assert not db.exists() and graph_io.export_graph(store) == original


def test_private_source_is_isolated_and_protected(client, case, monkeypatch):
    assert client.get("/", follow_redirects=False).headers["location"] == "/inquiry"
    for entry in (public(client.get("/api/read")), public(client.get("/api/practice"))[0]):
        assert entry["hasInquiry"] is True and "lines" not in entry
    response = client.get(API)
    assert response.headers["cache-control"] == "no-store"
    assert response.headers["referrer-policy"] == "no-referrer"
    assert response.headers["x-frame-options"] == "DENY"
    assert public(response) == dict(case.snapshot(), aiEnabled=False)
    assert client.get(API, headers={"Host": "example.org"}).status_code == 403
    assert client.get(API, headers={"Origin": "https://example.org"}).status_code == 403
    monkeypatch.setenv("EPISTEME_TOKEN", "fixture-token")
    assert client.get(API).status_code == 401
    assert client.get(API, headers={"Authorization": "Bearer fixture-token"}).status_code == 200
    assert not case.db.exists()


@pytest.mark.parametrize("kind", ["demo", "simulation", "human"])
def test_absent_by_default_and_excluded_from_study(case, bundle, kind, tmp_path, overlay):
    client = TestClient(reader.reader_app(*bundle, kind=kind), base_url=LOCAL)
    assert "hasInquiry" not in public(client.get("/api/read"))
    for path in (API, "/inquiry"):
        assert client.get(path).status_code == 404
    for path in (EVENTS, SEARCH):
        assert client.post(path, json={}).status_code == 404
    pack = None if kind == "demo" else write_pack(tmp_path / "pack.json", overlay)
    with pytest.raises(ValueError, match="private practice demo"):
        reader.reader_app(*bundle, kind=kind, practice_path=pack, case=case)


def test_same_origin_json_required_before_search_or_write(client, case, monkeypatch):
    monkeypatch.setattr(inquiry_search, "enabled", lambda: True)
    for endpoint, body in ((EVENTS, note(case.snapshot())), (SEARCH, QUERY)):
        for headers in ({}, {"Origin": "null"}, {"Origin": LOCAL + ":9911"},
                        {"Origin": LOCAL, "Content-Type": "application/problem+json"}):
            assert client.post(endpoint, json=body, headers=headers).status_code == 403
    assert not case.db.exists()


def test_manual_reference_and_review_without_ai(client):
    client.headers["Origin"] = LOCAL
    assert client.post(SEARCH, json=QUERY).status_code == 503
    body = note(public(client.get(API)), title="Guidebook", excerpt="Trails need approval.")
    state = public(client.post(EVENTS, json=body))
    assert "ai" not in state["events"][0] and state["events"][0]["title"] == "Guidebook"
    assert client.post(EVENTS, json=body).status_code == 409
    review = dict(kind="review", head=state["head"], issue=body["issue"], target=state["head"],
                  status="disputed", text="That rule may be outdated.")
    after = public(client.post(EVENTS, json=review))
    assert public(client.get(API)) == after
    assert after["events"][:-1] == state["events"] and after["events"][-1]["status"] == "disputed"


def test_only_approved_query_leaves_and_only_chosen_citation_is_saved(client, case, monkeypatch):
    calls = []

    def search(query):
        calls.append(query)
        return dict(query=query, model="fixture", at=987, summary="Synthetic suggestion [1].",
                    sources=[dict(title="Trail rules", url="https://example.org/one"),
                             dict(title="Trail archives", url="https://example.org/two")])

    monkeypatch.setattr(inquiry_search, "search", search)
    monkeypatch.setattr(inquiry_search, "enabled", lambda: True)
    client.headers["Origin"] = LOCAL
    original = public(client.get(API))
    assert original["aiEnabled"] is True
    for invalid in (dict(QUERY, confirm=False), dict(QUERY, confirm=1), dict(QUERY, lines=[])):
        assert client.post(SEARCH, json=invalid).status_code == 400
    assert not calls
    results = public(client.post(SEARCH, json=QUERY))
    assert calls == [QUERY["query"]] and public(client.get(API)) == original
    assert not case.db.exists()

    source, other = results["sources"]
    body = note(original, **source)
    for attempt in (dict(body, url=other["url"]), dict(body, title="Edited"),
                    dict(body, ai=dict(source["ai"], query="Changed")),
                    dict(body, receipt=None), dict(body, receipt=other["receipt"])):
        assert client.post(EVENTS, json=attempt).status_code == 400
    assert not case.db.exists()
    state = public(client.post(EVENTS, json=body))
    event, = state["events"]
    assert event["ai"] == dict(query=QUERY["query"], model="fixture", at=987)
    assert event["url"] == source["url"] and event["title"] == source["title"]
    assert "receipt" not in event and "summary" not in event and other["url"] not in json.dumps(state)
    assert public(client.get(API)) == state
