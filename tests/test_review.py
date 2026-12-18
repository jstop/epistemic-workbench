"""Answering an objection is free; the owner signs off at publishing.

An agent's answer counts in the working view at once. The reviewed view (what a
belief's anchor and a Braid publish read) counts it only after an owner channel
accepts it."""
import importlib
import json

import pytest

from epist import actor, review
from epist.engine import ATMSStatus, compute_atms
from epist.graph_io import add_argument, add_claim, export_graph, import_graph
from epist.model import Defeater, DefeaterStatus, DefeaterType
from epist.store import Store

AGENT = "agent:claude-desktop"


def _ws(path):
    """A thesis held up by one argument that carries one objection."""
    s = Store(path)
    s.git_init()
    t = add_claim(s, "the thesis", node_type="thesis", confidence=0.8)
    p = add_claim(s, "a premise", confidence=0.8)
    a = add_argument(s, t.id, [p.id], label="premise therefore thesis")
    a.defeaters.append(Defeater(type=DefeaterType.UNDERCUTTING, description="the objection"))
    s.save()
    return s, t, a


def _status(store, cid):
    return compute_atms(store).get(cid)


def test_agent_answer_counts_in_working_view_but_not_reviewed(tmp_path):
    s, t, a = _ws(tmp_path / "ws")
    assert _status(s, t.id) == ATMSStatus.DEFEATED

    review.set_status(a.defeaters[0], DefeaterStatus.ANSWERED, "here is why it fails", actor=AGENT)
    d = a.defeaters[0]
    assert d.answered_by == AGENT and d.reviewed_by is None
    assert _status(s, t.id) != ATMSStatus.DEFEATED                       # the agent can move on
    assert _status(review.reviewed_view(s), t.id) == ATMSStatus.DEFEATED  # but nothing publishes it
    assert a.defeaters[0].status == DefeaterStatus.ANSWERED              # the view did not touch the store
    assert [p["answered_by"] for p in review.pending(s)] == [AGENT]


def test_owner_answer_is_reviewed_by_giving_it(tmp_path):
    s, t, a = _ws(tmp_path / "ws")
    review.set_status(a.defeaters[0], DefeaterStatus.ANSWERED, "mine", actor="owner:web")
    assert a.defeaters[0].reviewed_by == "owner:web"
    assert review.pending(s) == []
    assert _status(review.reviewed_view(s), t.id) != ATMSStatus.DEFEATED


def test_concession_and_reactivation_need_no_review(tmp_path):
    s, t, a = _ws(tmp_path / "ws")
    review.set_status(a.defeaters[0], DefeaterStatus.CONCEDED, "fair", actor=AGENT)
    assert review.pending(s) == []           # conceding only weakens the case
    review.set_status(a.defeaters[0], DefeaterStatus.ACTIVE, actor=AGENT)
    assert a.defeaters[0].answered_by is None and review.pending(s) == []


def test_withdrawal_by_an_agent_awaits_review(tmp_path):
    s, t, a = _ws(tmp_path / "ws")
    review.set_status(a.defeaters[0], DefeaterStatus.WITHDRAWN, actor=AGENT)
    assert len(review.pending(s)) == 1
    assert _status(review.reviewed_view(s), t.id) == ATMSStatus.DEFEATED


def test_only_the_owner_reviews(tmp_path):
    s, t, a = _ws(tmp_path / "ws")
    review.set_status(a.defeaters[0], DefeaterStatus.ANSWERED, "x", actor=AGENT)
    with pytest.raises(review.ReviewRefused):
        review.review(s, [{"argument_id": a.id, "index": 0, "accept": True}], actor=AGENT)
    with pytest.raises(review.ReviewRefused):
        review.review(s, [{"argument_id": a.id, "index": 0, "accept": True}], actor="agent:cli")


def test_accept_and_reject(tmp_path):
    s, t, a = _ws(tmp_path / "ws")
    review.set_status(a.defeaters[0], DefeaterStatus.ANSWERED, "good answer", actor=AGENT)
    r = review.review(s, [{"argument_id": a.id, "index": 0, "accept": True}], actor="owner")
    assert r["accepted"] == 1 and review.pending(s) == []
    assert a.defeaters[0].reviewed_by == "owner" and a.defeaters[0].answered_by == AGENT
    assert _status(review.reviewed_view(s), t.id) != ATMSStatus.DEFEATED

    s2, t2, a2 = _ws(tmp_path / "ws2")
    review.set_status(a2.defeaters[0], DefeaterStatus.ANSWERED, "weak answer", actor=AGENT)
    r = review.review(s2, [{"argument_id": a2.id, "index": 0, "accept": False}], actor="owner")
    d = a2.defeaters[0]
    assert r["rejected"] == 1 and d.status == DefeaterStatus.ACTIVE
    assert "weak answer" in d.response                     # the attempt stays visible
    assert _status(s2, t2.id) == ATMSStatus.DEFEATED


def test_attribution_survives_save_and_load(tmp_path):
    s, t, a = _ws(tmp_path / "ws")
    review.set_status(a.defeaters[0], DefeaterStatus.ANSWERED, "x", actor=AGENT)
    s.save()
    d = Store(tmp_path / "ws").arguments[a.id].defeaters[0]
    assert d.answered_by == AGENT and d.reviewed_by is None


def test_legacy_answers_await_review(tmp_path):
    s, t, a = _ws(tmp_path / "ws")
    a.defeaters[0].status = DefeaterStatus.ANSWERED       # as written before the rule
    assert review.pending(s)[0]["answered_by"] == "unattributed"


def test_an_agent_cannot_import_a_signoff(tmp_path, monkeypatch):
    s, t, a = _ws(tmp_path / "ws")
    review.set_status(a.defeaters[0], DefeaterStatus.ANSWERED, "x", actor="owner")
    g = json.loads(json.dumps(export_graph(s)))
    monkeypatch.setattr(actor, "CHANNEL_ACTOR", AGENT)
    dst = Store(tmp_path / "dst")
    import_graph(dst, g)
    d = dst.arguments[a.id].defeaters[0]
    assert d.status == DefeaterStatus.ANSWERED and d.reviewed_by is None
    assert d.answered_by == "owner"                       # who answered is kept; the sign-off is not

    monkeypatch.setattr(actor, "CHANNEL_ACTOR", "owner:web")
    dst2 = Store(tmp_path / "dst2")
    import_graph(dst2, g)
    assert dst2.arguments[a.id].defeaters[0].reviewed_by == "owner"


def test_braid_refuses_while_review_is_pending(tmp_path):
    from epist import braid
    s, t, a = _ws(tmp_path / "ws")
    review.set_status(a.defeaters[0], DefeaterStatus.ANSWERED, "x", actor=AGENT)
    with pytest.raises(braid.ReviewPending) as e:
        braid.build_bundle(s, "ws")
    assert len(e.value.items) == 1
    review.review(s, [{"argument_id": a.id, "index": 0, "accept": True}], actor="owner")
    braid.build_bundle(s, "ws")                            # now it builds


def test_verify_thesis_reads_the_reviewed_view(tmp_path, monkeypatch):
    from click.testing import CliRunner
    from epist.cli import cli
    monkeypatch.setenv("EPIST_WORKSPACES", str(tmp_path))
    s, t, a = _ws(tmp_path / "ws")
    review.set_status(a.defeaters[0], DefeaterStatus.ANSWERED, "x", actor=AGENT)
    s.save()
    r = CliRunner().invoke(cli, ["verify-thesis", "ws"])
    assert r.exit_code == 2, r.output
    assert json.loads(r.output)["pending_review"] == 1

    review.review(s, [{"argument_id": a.id, "index": 0, "accept": True}], actor="owner")
    s.save()
    r = CliRunner().invoke(cli, ["verify-thesis", "ws"])
    assert r.exit_code == 0, r.output


def test_web_review_route(tmp_path, monkeypatch):
    monkeypatch.setenv("EPIST_WORKSPACES", str(tmp_path / "wsroot"))
    monkeypatch.setenv("EPIST_MEMORY_PATH", str(tmp_path / "no-library"))
    import web.server as server
    importlib.reload(server)
    from fastapi.testclient import TestClient
    client = TestClient(server.app)

    s, t, a = _ws(tmp_path / "wsroot" / "w")
    review.set_status(a.defeaters[0], DefeaterStatus.ANSWERED, "x", actor=AGENT)
    s.save()

    assert len(client.get("/api/workspaces/w/summary").json()["pending_review"]) == 1
    assert client.post("/api/workspaces/w/publish-to-braid").status_code == 409
    r = client.post("/api/workspaces/w/review",
                    json={"decisions": [{"argument_id": a.id, "index": 0, "accept": True}]})
    assert r.status_code == 200, r.text
    assert r.json()["accepted"] == 1 and r.json()["pending"] == []
    d = Store(tmp_path / "wsroot" / "w").arguments[a.id].defeaters[0]
    assert d.reviewed_by == "owner:web"
