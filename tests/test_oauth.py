"""ChatGPT's door: OAuth in front of /chatgpt/mcp, approved by the owner's key."""
import base64
import hashlib
import time
from urllib.parse import parse_qs, urlsplit

import pytest
from starlette.applications import Starlette
from starlette.responses import JSONResponse
from starlette.routing import Route
from starlette.testclient import TestClient

from epist import oauth as o

HOST = "https://episteme.example"
CLIENT = "https://chatgpt.com/oauth/client.json"
REDIRECT = "https://chatgpt.com/connector_platform_oauth_redirect"
VERIFIER = "v" * 64
CHALLENGE = base64.urlsafe_b64encode(hashlib.sha256(VERIFIER.encode()).digest()).rstrip(b"=").decode()
RESOURCE = HOST + o.MCP_PATH


@pytest.fixture
def c(monkeypatch, tmp_path):
    monkeypatch.setenv("EPISTEME_TOKEN", "s3cret")

    async def echo(request):
        return JSONResponse({"ok": True})
    oauth = o.OAuth(HOST, o.Grants(tmp_path / "oauth" / "grants.db"))
    app = Starlette(routes=[*oauth.routes(), Route(o.MCP_PATH, echo, methods=["POST"]), Route("/{p:path}", echo)])
    app.add_middleware(o.OAuthMiddleware, oauth=oauth)
    client = TestClient(app, base_url=HOST, follow_redirects=False)
    client.oauth = oauth
    return client


def params(**kw):
    return {"response_type": "code", "client_id": CLIENT, "redirect_uri": REDIRECT, "state": "st&<1>",
            "scope": "episteme", "code_challenge": CHALLENGE, "code_challenge_method": "S256",
            "resource": RESOURCE, **kw}


def approve(c, **kw):
    r = c.post(o.AUTHORIZE_PATH, data={**params(), "key": "s3cret", "decision": "allow", **kw})
    assert r.status_code == 303, r.text
    return {k: v[0] for k, v in parse_qs(urlsplit(r.headers["location"]).query).items()}


def exchange(c, code, **kw):
    return c.post(o.TOKEN_PATH, data={"grant_type": "authorization_code", "code": code, "client_id": CLIENT,
                                      "redirect_uri": REDIRECT, "code_verifier": VERIFIER, "resource": RESOURCE, **kw})


def refresh(c, value, **kw):
    return c.post(o.TOKEN_PATH, data={"grant_type": "refresh_token", "refresh_token": value, "client_id": CLIENT, **kw})


def call(c, value):
    return c.post(o.MCP_PATH, headers={"Authorization": f"Bearer {value}"}).status_code


def test_discovery_agrees_with_itself(c):
    r = c.post(o.MCP_PATH)
    assert r.status_code == 401
    url = r.headers["www-authenticate"].split('resource_metadata="')[1].split('"')[0]
    prm = c.get(url).json()
    assert prm["resource"] == RESOURCE
    meta = c.get(o.SERVER_METADATA_PATH).json()
    assert prm["authorization_servers"] == [meta["issuer"]]
    assert meta["code_challenge_methods_supported"] == ["S256"]
    assert meta["client_id_metadata_document_supported"] and "registration_endpoint" not in meta


def test_the_whole_flow(c):
    page = c.get(o.AUTHORIZE_PATH, params=params())
    assert page.status_code == 200 and "st&amp;&lt;1&gt;" in page.text and "<1>" not in page.text
    back = approve(c)
    assert back["state"] == "st&<1>" and back["iss"] == HOST
    t = exchange(c, back["code"]).json()
    assert call(c, t["access_token"]) == 200
    assert exchange(c, back["code"]).status_code == 400          # a code works once
    t2 = refresh(c, t["refresh_token"]).json()
    assert call(c, t2["access_token"]) == 200


def test_everything_else_is_refused(c):
    assert call(c, "s3cret") == 401                              # the owner's key is not an access token
    for path in ("/", "/mcp", "/api/x", "/chatgpt/mcp/", "/chatgpt/oauth/authorize/x"):
        assert c.get(path).status_code == 401, path


def test_only_the_owner_approves(c):
    for key in ("", "wrong", "é"):
        r = c.post(o.AUTHORIZE_PATH, data={**params(), "key": key, "decision": "allow"})
        assert r.status_code == 401 and "location" not in r.headers
    assert approve(c, decision="deny", key="")["error"] == "access_denied"


@pytest.mark.parametrize("bad", [
    {"redirect_uri": "https://evil.example/cb"}, {"redirect_uri": "https://chatgpt.com.evil.example/connector/oauth/x"},
    {"redirect_uri": REDIRECT + "\n"}, {"redirect_uri": "https://chatgpt.com/connector/oauth/../../x"},
    {"client_id": "https://evil.example/oauth/client.json"}, {"client_id": ""},
])
def test_never_redirects_anywhere_but_chatgpt(c, bad):
    r = c.get(o.AUTHORIZE_PATH, params=params(**bad))
    assert r.status_code == 400 and "location" not in r.headers


@pytest.mark.parametrize("bad", [{"code_challenge_method": "plain"}, {"code_challenge": "x"},
                                 {"resource": HOST + "/mcp"}, {"response_type": "token"}])
def test_bad_requests_go_back_with_an_error(c, bad):
    r = c.get(o.AUTHORIZE_PATH, params=params(**bad))
    q = parse_qs(urlsplit(r.headers["location"]).query)
    assert r.status_code == 303 and "error" in q and q["iss"] == [HOST]


@pytest.mark.parametrize("bad", [{"code_verifier": "w" * 64}, {"client_id": "https://chatgpt.com/oauth/x/client.json"},
                                 {"redirect_uri": "https://chatgpt.com/connector/oauth/x"}, {"resource": HOST + "/mcp"}])
def test_a_code_is_bound_to_its_request(c, bad):
    assert exchange(c, approve(c)["code"], **bad).status_code == 400


def test_expiry(c, monkeypatch):
    code = approve(c)["code"]
    t = exchange(c, approve(c)["code"]).json()
    real = time.time
    monkeypatch.setattr(o.time, "time", lambda: real() + o.ACCESS_TTL + 1)
    assert exchange(c, code).status_code == 400
    assert call(c, t["access_token"]) == 401
    assert refresh(c, t["refresh_token"]).status_code == 200


def test_a_replayed_refresh_token_ends_the_connection(c, monkeypatch):
    t = exchange(c, approve(c)["code"]).json()
    t2 = refresh(c, t["refresh_token"]).json()
    assert refresh(c, t["refresh_token"]).status_code == 200     # a retry straight away is fine
    real = time.time
    monkeypatch.setattr(o.time, "time", lambda: real() + o.ROTATION_GRACE + 5)
    assert refresh(c, t["refresh_token"]).status_code == 400
    assert call(c, t2["access_token"]) == 401
    assert refresh(c, t2["refresh_token"]).status_code == 400


def test_rotating_the_key_or_revoking_ends_connections(c, monkeypatch):
    t = exchange(c, approve(c)["code"]).json()
    monkeypatch.setenv("EPISTEME_TOKEN", "new")
    assert call(c, t["access_token"]) == 401 and refresh(c, t["refresh_token"]).status_code == 400
    monkeypatch.setenv("EPISTEME_TOKEN", "s3cret")
    assert call(c, t["access_token"]) == 200
    assert c.oauth.grants.revoke_all() == 1
    assert call(c, t["access_token"]) == 401


def test_tokens_are_stored_hashed(c):
    t = exchange(c, approve(c)["code"]).json()
    raw = c.oauth.grants.path.read_bytes()
    assert t["access_token"].encode() not in raw and t["refresh_token"].encode() not in raw
    assert c.oauth.grants.path.stat().st_mode & 0o077 == 0
