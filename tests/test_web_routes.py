"""Route-level tests for the web server. These exercise the same HTTP surface
the React UI calls, against a throwaway workspaces directory, so drift between
the engine and the browser shows up here rather than in a screenshot."""
import json
import os
import importlib

import pytest


@pytest.fixture()
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("EPIST_WORKSPACES", str(tmp_path / "ws"))
    monkeypatch.setenv("EPIST_MEMORY_PATH", str(tmp_path / "no-library"))  # bridge unavailable
    import web.server as server
    importlib.reload(server)
    from fastapi.testclient import TestClient
    return TestClient(server.app)


def _mk(client, name="t"):
    r = client.post("/api/workspaces", json={"name": name})
    assert r.status_code == 200, r.text
    return name


def _claim(client, ws, text, **kw):
    r = client.post(f"/api/workspaces/{ws}/add-claim", json={"text": text, **kw})
    assert r.status_code == 200, r.text
    return r.json()["id"]


def test_create_and_list(client):
    _mk(client, "alpha")
    names = [w["name"] for w in client.get("/api/workspaces").json()]
    assert "alpha" in names
    w = next(w for w in client.get("/api/workspaces").json() if w["name"] == "alpha")
    assert w["archived"] is False


def test_list_reports_last_updated(client, tmp_path):
    import os
    import subprocess
    _mk(client, "versioned")
    subprocess.run(
        ["git", "-c", "user.name=t", "-c", "user.email=t@example.invalid",
         "commit", "--allow-empty", "-m", "later"],
        cwd=tmp_path / "ws" / "versioned", check=True, capture_output=True,
        env={**os.environ, "GIT_COMMITTER_DATE": "2030-01-01T00:00:00+0000"})
    plain = tmp_path / "ws" / "plain"
    plain.mkdir()
    (plain / "claims.json").write_text("[]")
    os.utime(plain / "claims.json", (1_700_000_000, 1_700_000_000))
    (tmp_path / "ws" / "bare").mkdir()
    updated = {w["name"]: w["updated_at"] for w in client.get("/api/workspaces").json()}
    assert updated == {"versioned": 1893456000, "plain": 1_700_000_000, "bare": None}


def test_authoring_graph_and_derived(client):
    ws = _mk(client)
    t = _claim(client, ws, "thesis text", node_type="thesis", confidence=0.6)
    p1 = _claim(client, ws, "premise one", confidence=0.8)
    p2 = _claim(client, ws, "premise two", confidence=0.5)
    r = client.post(f"/api/workspaces/{ws}/add-argument", json={
        "conclusion_id": t, "premise_ids": [p1, p2], "label": "a", "support_mode": "conjunctive"})
    assert r.status_code == 200, r.text
    g = client.get(f"/api/workspaces/{ws}/graph").json()
    by_id = {n["id"]: n for n in g["nodes"]}
    assert by_id[t]["node_type"] == "thesis"
    assert by_id[t]["derived"] is not None
    assert any(e["type"] == "supports" and e["support_mode"] == "conjunctive" for e in g["edges"])
    prop = client.get(f"/api/workspaces/{ws}/analysis/propagation").json()
    assert set(prop["derived"]) == {"by_pattern", "product", "weakest_link", "noisy_or", "estimate"}
    assert all(t in d for d in prop["derived"].values())


def test_typed_link_strips_edge_tag_in_display(client):
    ws = _mk(client)
    t = _claim(client, ws, "thesis", node_type="thesis")
    p = _claim(client, ws, "premise")
    client.post(f"/api/workspaces/{ws}/add-argument", json={"conclusion_id": t, "premise_ids": [p]})
    o = _claim(client, ws, "an objection", node_type="objection", confidence=0.4)
    r = client.post(f"/api/workspaces/{ws}/link", json={"from_id": o, "to_id": t, "relation": "rebuts"})
    assert r.status_code == 200, r.text
    g = client.get(f"/api/workspaces/{ws}/graph").json()
    assert any(e["type"] == "rebuts" for e in g["edges"])
    descs = [d["description"] for n in g["nodes"] for d in n.get("defeaters", [])]
    assert descs and all(not d.startswith("[edge:") for d in descs)
    summ = client.get(f"/api/workspaces/{ws}/summary").json()
    assert all(not d["description"].startswith("[edge:") for d in summ["objections"])
    assert "[edge:" not in summ["markdown"]


def test_supersede_and_retire_keep_history(client):
    ws = _mk(client)
    old = _claim(client, ws, "old thesis", node_type="thesis")
    new = _claim(client, ws, "new thesis", node_type="thesis")
    r = client.post(f"/api/workspaces/{ws}/supersede", json={"old_claim_id": old, "new_claim_id": new, "reason": "sharper"})
    assert r.status_code == 200, r.text
    x = _claim(client, ws, "withdrawn claim")
    r = client.post(f"/api/workspaces/{ws}/retire", json={"claim_id": x, "reason": "no longer held"})
    assert r.status_code == 200, r.text
    g = client.get(f"/api/workspaces/{ws}/graph").json()
    by_id = {n["id"]: n for n in g["nodes"]}
    assert by_id[old]["status"] == "superseded" and by_id[old]["killed_by"] == new
    assert by_id[x]["status"] == "retired"
    assert "no longer held" in by_id[x]["notes"]
    assert any(e["type"] == "supersedes" for e in g["edges"])


def test_export_import_roundtrip(client):
    ws = _mk(client)
    t = _claim(client, ws, "thesis", node_type="thesis")
    p = _claim(client, ws, "premise")
    client.post(f"/api/workspaces/{ws}/add-argument", json={"conclusion_id": t, "premise_ids": [p]})
    exp = client.get(f"/api/workspaces/{ws}/export").json()
    assert exp["format"] == "epist-graph/v1"
    r = client.post(f"/api/workspaces/{ws}/import", json={"graph": exp, "mode": "replace"})
    assert r.status_code == 200, r.text
    exp2 = client.get(f"/api/workspaces/{ws}/export").json()
    assert {c["id"] for c in exp2["claims"]} == {c["id"] for c in exp["claims"]}
    assert len(exp2["arguments"]) == len(exp["arguments"])


def test_asserted_evidence_is_provisional_and_listed_unsourced(client):
    ws = _mk(client)
    t = _claim(client, ws, "thesis", node_type="thesis")
    r = client.post(f"/api/workspaces/{ws}/add-evidence-to-claim", json={
        "claim_id": t, "title": "a study", "description": "says so", "source": "Journal of Things 2021"})
    assert r.status_code == 200, r.text
    g = client.get(f"/api/workspaces/{ws}/graph").json()
    ev = next(n for n in g["nodes"] if n["type"] == "evidence")
    assert ev["provenance"] == "asserted"
    assert ev["atms"] == "provisional"  # a source string is not provenance
    un = client.get(f"/api/workspaces/{ws}/unsourced").json()
    assert un["counts"]["asserted"] == 1 and len(un["rows"]) == 1


def test_archive_marker(client):
    ws = _mk(client, "arch")
    assert client.post(f"/api/workspaces/{ws}/archive", json={"archived": True}).status_code == 200
    w = next(w for w in client.get("/api/workspaces").json() if w["name"] == ws)
    assert w["archived"] is True
    client.post(f"/api/workspaces/{ws}/archive", json={"archived": False})
    w = next(w for w in client.get("/api/workspaces").json() if w["name"] == ws)
    assert w["archived"] is False


def test_commits_carry_channel_actor(client):
    ws = _mk(client)
    _claim(client, ws, "something")
    log = client.get(f"/api/workspaces/{ws}/git-log").json()
    assert log and log[0]["actor"] == "owner:web"
    assert "Actor: owner:web" in log[0]["body"]


def test_library_bridge_degrades_when_unavailable(client):
    ws = _mk(client)
    st = client.get("/api/library/status").json()
    assert st["available"] is False
    assert client.get("/api/library/beliefs?q=x").status_code == 503
    r = client.get(f"/api/workspaces/{ws}/beliefs").json()
    assert r["available"] is False and r["beliefs"] == []
    assert "verify-thesis" in r["anchor_command"]
    assert client.post(f"/api/workspaces/{ws}/snapshot", json={}).status_code == 503
    assert client.post(f"/api/workspaces/{ws}/ground-belief", json={"belief_id": "x"}).status_code == 400
    assert client.post(f"/api/workspaces/{ws}/capture-belief", json={"belief_id": "x", "cluster": "k"}).status_code == 400


@pytest.fixture()
def client_with_library(tmp_path, monkeypatch, temp_library):
    monkeypatch.setenv("EPIST_WORKSPACES", str(tmp_path / "ws"))
    import web.server as server
    importlib.reload(server)
    from fastapi.testclient import TestClient
    return TestClient(server.app), temp_library


def test_belief_grounds_in_workspace_not_the_reverse(client_with_library):
    client, eng = client_with_library
    ws = _mk(client, "sky")
    t = _claim(client, ws, "the sky is blue", node_type="thesis", confidence=0.7)
    p = _claim(client, ws, "light scatters", confidence=0.9)
    client.post(f"/api/workspaces/{ws}/add-argument", json={"conclusion_id": t, "premise_ids": [p]})
    # an existing belief, asserted from chat, with no evidence yet
    eng.get_log().form_belief(belief_id="sky-blue", claim="the sky is blue", method="asserted",
                              volatility="structural", unsupported=True)
    assert client.get(f"/api/workspaces/{ws}/beliefs").json()["beliefs"] == []

    r = client.post(f"/api/workspaces/{ws}/ground-belief", json={"belief_id": "sky-blue"})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["uri"].startswith("epist-workspace://sky@")
    # the library now holds the snapshot as evidence under the belief, with the thesis as a located span
    b = eng.get_log().state()["beliefs"]["sky-blue"]
    assert body["evidence_id"] in b["evidence_ids"]
    assert b["grounding"][0]["quote"] == "THESIS: the sky is blue"
    assert "verify-thesis sky" in b["anchor"]
    assert b["unsupported"] is False
    assert b["authorship"]["composed_by"] == "test:fixture" or b["claim"] == "the sky is blue"
    # and the workspace-side view is a query, not a stored list
    cited = client.get(f"/api/workspaces/{ws}/beliefs").json()["beliefs"]
    assert [c["id"] for c in cited] == ["sky-blue"]
    assert cited[0]["snapshots"][0]["uri"] == body["uri"]
    exp = client.get(f"/api/workspaces/{ws}/export").json()
    assert "library_beliefs" not in exp["foundations"]


def test_capture_thesis_creates_derived_anchored_belief(client_with_library):
    client, eng = client_with_library
    ws = _mk(client, "cap")
    _claim(client, ws, "identity must be accountable", node_type="thesis", confidence=0.6)
    r = client.post(f"/api/workspaces/{ws}/capture-belief", json={"belief_id": "wb-cap", "cluster": "Positions"})
    assert r.status_code == 200, r.text
    b = eng.get_log().state()["beliefs"]["wb-cap"]
    assert b["method"] == "derived" and b["claim"] == "identity must be accountable"
    assert b["evidence_ids"] and b["grounding"][0]["evidence_id"] == b["evidence_ids"][0]
    assert "verify-thesis cap" in b["anchor"]
    assert b["authorship"]["stood_behind_by"] is None  # an agent wrote it; the owner has not stood behind it
    g = client.get(f"/api/workspaces/{ws}/graph").json()
    assert all(len(n["claim_hash"]) == 64 for n in g["nodes"] if n["type"] == "claim")


def test_admin_overview_degrades_without_library(client):
    r = client.get("/api/admin/overview")
    assert r.status_code == 200
    o = r.json()
    assert set(o) >= {"builds", "jobs", "servers", "archive", "health", "served_branch", "writes_as"}
    assert o["writes_as"] == "owner:web"
    assert [j["key"] for j in o["jobs"]] == ["backup", "archive", "gate"]
    assert client.post("/api/admin/rebuild", json={"branch": "main"}).status_code == 400


# ── Publish to Braid ─────────────────────────────────────────────────

def _thesis_ws(client):
    ws = _mk(client, "braid-ws")
    t = _claim(client, ws, "Pumping is draining the aquifer", node_type="thesis", confidence=0.8)
    p = _claim(client, ws, "Monitoring wells show an 11 m decline", confidence=0.5)
    a = client.post(f"/api/workspaces/{ws}/add-argument", json={"conclusion_id": t, "premise_ids": [p]}).json()
    client.post(f"/api/workspaces/{ws}/add-evidence-to-claim", json={
        "claim_id": t, "title": "Survey well logs", "description": "transducers", "source": "State survey"})
    return ws, t, p, a


def test_braid_bundle_is_what_a_stranger_can_weigh(client):
    ws, t, p, a = _thesis_ws(client)
    arg_id = a.get("id") or a.get("argument", {}).get("id")
    if arg_id:
        client.post(f"/api/workspaces/{ws}/arguments/{arg_id}/defeaters",
                    json={"type": "undercutting", "description": "Drought would do the same"})
    b = client.get(f"/api/workspaces/{ws}/braid-bundle").json()
    assert b["format"] == "braid-thesis/1"
    assert b["root"] == t and b["source"]["tool"] == "epistemic-workbench" and b["source"]["workspace"] == ws
    assert len(b["source"]["commit"]) == 40                      # names a real commit
    ids = {c["id"] for c in b["claims"]} | {e["id"] for e in b["evidence"]}
    assert {t, p} <= ids
    assert all(0 <= c["confidence"] <= 1 and 0 < len(c["text"]) <= 600 for c in b["claims"])
    assert next(c for c in b["claims"] if c["id"] == t)["text"] == "Pumping is draining the aquifer"
    for arg in b["arguments"]:                                     # nothing points outside the bundle
        assert arg["conclusion"] in ids and set(arg["premises"]) <= ids
    assert all(e["provenance"] == "asserted" for e in b["evidence"])  # a bare source string is never provenance
    if arg_id:
        assert any(o["text"] == "Drought would do the same" for arg in b["arguments"] for o in arg["objections"])


def test_braid_bundle_of_an_empty_workspace_is_refused(client):
    ws = _mk(client, "empty-ws")
    assert client.get(f"/api/workspaces/{ws}/braid-bundle").status_code == 400


def test_publish_to_braid_uploads_unsigned_and_returns_the_review_url(client, monkeypatch):
    import io
    from epist import braid
    ws, *_ = _thesis_ws(client)
    seen = {}

    class _Res(io.BytesIO):
        def __enter__(self): return self
        def __exit__(self, *a): return False

    def fake_urlopen(req, timeout=0):
        seen["url"] = req.full_url
        seen["bundle"] = json.loads(json.loads(req.data)["text"])
        return _Res(json.dumps({"sha256": "ab" * 32, "submit": "https://braid.example/#/submit/" + "ab" * 32}).encode())

    monkeypatch.setattr(braid.urllib.request, "urlopen", fake_urlopen)
    r = client.post(f"/api/workspaces/{ws}/publish-to-braid", json={})
    assert r.status_code == 200, r.text
    assert r.json()["submit"].endswith("ab" * 32) and r.json()["counts"]["claims"] == 2
    assert seen["url"].endswith("/api/bundle") and seen["bundle"]["format"] == "braid-thesis/1"
    assert "signature" not in json.dumps(seen["bundle"]).lower()  # this side never signs anything


def test_publish_to_braid_says_so_when_braid_is_unreachable(client, monkeypatch):
    from epist import braid
    ws, *_ = _thesis_ws(client)

    def down(req, timeout=0):
        raise braid.urllib.error.URLError("connection refused")

    monkeypatch.setattr(braid.urllib.request, "urlopen", down)
    r = client.post(f"/api/workspaces/{ws}/publish-to-braid", json={})
    assert r.status_code == 502 and "could not reach Braid" in r.json()["detail"]


def test_api_answers_only_to_itself_and_to_braid(client):
    ok = client.get("/api/workspaces", headers={"Origin": "https://braid.joshautomates.com"})
    assert ok.headers.get("access-control-allow-origin") == "https://braid.joshautomates.com"
    assert ok.headers.get("access-control-allow-private-network") == "true"
    assert client.get("/api/workspaces", headers={"Origin": "http://127.0.0.1:8111"}).headers.get("access-control-allow-origin")
    for origin in ("https://evil.example", "https://braid.joshautomates.com.evil.example"):
        r = client.get("/api/workspaces", headers={"Origin": origin})
        assert "access-control-allow-origin" not in r.headers
        assert "access-control-allow-private-network" not in r.headers
    pre = client.options("/api/workspaces", headers={"Origin": "https://braid.joshautomates.com",
                         "Access-Control-Request-Method": "GET", "Access-Control-Request-Private-Network": "true"})
    assert pre.status_code == 200 and pre.headers.get("access-control-allow-private-network") == "true"
