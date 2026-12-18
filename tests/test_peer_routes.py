"""Private room HTTP and operator CLI boundaries, using the synthetic trail guide."""
import json
from types import SimpleNamespace

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from fastapi.testclient import TestClient
import pytest

from epist import peer as operator
from web import peer
from test_peer_log import invitation, join, proposal, signed
from test_reader import PRIVATE, bundle

API = "/api/peer"
LOCAL = "http://127.0.0.1"


@pytest.fixture
def room(bundle, tmp_path, monkeypatch):
    store, guide, _ = bundle
    path = tmp_path / "guide.json"
    path.write_text(json.dumps(guide))
    monkeypatch.setenv("EPIST_WORKSPACES", str(store.home.parent))
    monkeypatch.setenv("EPIST_LESSON", str(path))
    monkeypatch.setenv("EPIST_PEER_DB", str(tmp_path / "peers.db"))
    monkeypatch.delenv("EPIST_PEER_MODE", raising=False)
    return operator.configured_room()


def request(room, key, action, **fields):
    message, signature = signed(room, key, action)
    return dict(message=message, signature=signature, **fields)


def proof(client, room, key, kind="read"):
    nonce = client.post(API + "/nonce").json()["nonce"]
    return request(room, key, dict(type=kind, nonce=nonce, seq=None), nonce=nonce)


def test_private_surface_isolated_until_admission(room, monkeypatch):
    client = TestClient(peer.create_app(), base_url=LOCAL)
    monkeypatch.setenv("EPISTEME_TOKEN", "temporary")
    assert client.get(API).status_code == 401
    assert client.post(API + "/nonce").status_code == 401
    client.headers.update({"Authorization": "Bearer temporary", "Origin": LOCAL})
    meta = client.get(API)
    assert meta.status_code == 200 and meta.json()["mode"] == "private"
    assert set(meta.json()) == {"mode", "room", "head"}
    assert meta.headers["cache-control"] == "no-store"
    assert meta.headers["referrer-policy"] == "no-referrer"
    assert meta.headers["x-frame-options"] == "DENY"
    for origin in ("null", "https://example.org", LOCAL + ":8113"):
        assert client.post(API + "/nonce", headers={"Origin": origin}).status_code == 403
    remote = {"Host": "example.org", "Origin": "http://example.org"}
    assert client.post(API + "/nonce", headers=remote).status_code == 403
    for path in ("/api/read", "/api/library/status", "/api/workspaces/trails/graph",
                 "/api/workspaces/trails/lesson", "/api/admin/overview", "/openapi.json"):
        assert client.get(path).status_code == 404
    for path in ("/invite", "/revoke", "/demo"):
        assert client.post(API + path, json={"role": "participant"}).status_code == 404
    outsider = Ed25519PrivateKey.generate()
    for kind in ("read", "export"):
        denied = client.post(API + "/read", json=proof(client, room, outsider, kind))
        assert denied.status_code == 400 and set(denied.json()) == {"detail"}


def test_demo_grants_are_explicit_and_roles_are_signed(room, tmp_path, monkeypatch):
    monkeypatch.setenv("EPIST_PEER_DB", str(tmp_path / "demo.db"))
    monkeypatch.setenv("EPIST_PEER_MODE", "demo")
    demo = operator.configured_room()
    client = TestClient(peer.create_app(), base_url=LOCAL)
    for invalid in ({"role": "operator"}, {"role": "observer", "actor": "owner"}):
        assert client.post(API + "/demo", json=invalid).status_code == 400
    code = client.post(API + "/demo", json={"role": "observer"}).json()["code"]
    key = Ed25519PrivateKey.generate()
    enroll = request(demo, key, invitation(code), code=code)
    bad = request(demo, key, dict(invitation(code), role="participant"), code=code)
    for invalid in (bad, dict(enroll, role="participant")):
        assert client.post(API + "/sign", json=invalid).status_code == 400
    state = client.post(API + "/sign", json=enroll).json()
    assert state["members"][state["actor"]]["role"] == "observer"
    assert client.post(API + "/sign", json=enroll).status_code == 409
    assert client.post(API + "/sign", json=request(demo, key, proposal(state))).status_code == 400
    assert room.inspect()["members"] == {}


def test_read_nonce_expires_and_is_consumed_even_for_bad_signatures(room, monkeypatch):
    client = TestClient(peer.review_app(room), base_url=LOCAL)
    key, joined = join(room)
    now = 100
    monkeypatch.setattr(peer, "time", SimpleNamespace(monotonic=lambda: now))
    read = API + "/read"
    once = proof(client, room, key)
    assert client.post(read, json=once).json()["actor"] == joined["actor"]
    assert client.post(read, json=once).status_code == 400
    tampered = proof(client, room, key)
    assert client.post(read, json=dict(tampered, signature="00")).status_code == 400
    assert client.post(read, json=tampered).status_code == 400
    assert client.post(read, json=dict(proof(client, room, key), actor="owner")).status_code == 400
    expired = proof(client, room, key, "export")
    now += 60
    assert client.post(read, json=expired).status_code == 400
    assert client.post(read, json=proof(client, room, key)).status_code == 200


def test_operator_cli_and_detached_replay(room, capsys, tmp_path, monkeypatch):
    def cli(*args):
        operator.main(args)
        return capsys.readouterr().out.strip()

    client = TestClient(peer.create_app(), base_url=LOCAL)
    key = Ed25519PrivateKey.generate()
    code = cli("invite", "participant")
    joined = client.post(API + "/sign", json=request(room, key, invitation(code), code=code)).json()
    posted = client.post(API + "/sign", json=request(room, key, proposal(joined))).json()
    head, actor = posted["head"], posted["actor"]
    assert json.loads(cli("status"))["head"] == head
    export = client.post(API + "/read", json=proof(client, room, key, "export"))
    assert export.status_code == 200 and export.json()["operator"] == room.operator
    for secret in (PRIVATE, code, key.private_bytes_raw().hex(), room.key_path.read_bytes().hex(),
                   '"rubric"', '"correct"', '"immediate"', '"retention"'):
        assert secret not in export.text
    path = tmp_path / "history.json"
    path.write_bytes(export.content)
    revoked = json.loads(cli("revoke", actor))
    assert revoked["members"][actor]["revoked"] and revoked["head"] != head
    assert client.post(API + "/read", json=proof(client, room, key)).status_code == 400
    # A third party can replay this earlier snapshot without the operator or live room.
    for var in ("EPIST_LESSON", "EPIST_PEER_DB", "EPIST_WORKSPACES"):
        monkeypatch.delenv(var)
    result = json.loads(cli("verify", str(path), "--head", head))
    assert result["threads"] == posted["threads"] and not result["members"][actor]["revoked"]
    with pytest.raises(SystemExit) as failure:
        cli("verify", str(path), "--head", revoked["head"])
    assert failure.value.code == 2
