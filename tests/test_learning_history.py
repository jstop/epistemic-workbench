"""Private editor projections over synthetic exports and temporary peer rooms."""
from copy import deepcopy
import json

import pytest

from epist import graph_io, learning_history, study
from epist.model import Defeater, DefeaterStatus, DefeaterType
from test_peer_log import join, proposal, reading, room, signed
from test_reader import PRIVATE, bundle


def test_graph_only_suggests_explicit_revisions_and_active_objections(bundle):
    store, _, _ = bundle
    graph_io.supersede(store, "unselected", "distance", reason="The route changed.")
    arg, = store.arguments.values()
    arg.defeaters = [Defeater(DefeaterType.UNDERCUTTING, "Check access.", status=status)
                     for status in DefeaterStatus]
    graph = graph_io.export_graph(store)
    saved = deepcopy(graph)
    revision, objection = learning_history.from_graph(graph)
    assert revision["kind"] == "revision" and revision["claim"] == "distance"
    assert revision["observed"]["before"] == store.claims["unselected"].notes
    assert revision["observed"]["statement"] == store.claims["distance"].notes
    assert revision["observed"]["reason"] == "The route changed."
    digest = study.edition_id(graph)
    assert revision["provenance"] == dict(graph_sha256=digest, previous_version="unselected")
    assert objection["kind"] == "defeater" and objection["claim"] == "slope"
    assert objection["observed"]["reason"] == "Check access."
    assert objection["provenance"] == dict(graph_sha256=digest, argument=arg.id,
                                           index=0, premises=["map"])
    for item in (revision, objection):
        assert item["review"] == "unreviewed"
        assert item["prompt"].endswith("?") and item["prompt"] not in json.dumps(graph)
    assert [revision, objection] == learning_history.from_graph(json.loads(json.dumps(graph)))
    objection["provenance"]["premises"].clear()
    assert graph == saved
    # Neither the supersedes edge nor chronology alone supplies a rationale.
    store.claims["distance"].version_meta = None
    remaining, = learning_history.from_graph(graph_io.export_graph(store))
    assert remaining["kind"] == "defeater" and remaining["id"] != objection["id"]


def test_graph_refuses_ambiguous_provenance(bundle):
    store, _, _ = bundle
    graph = graph_io.export_graph(store)
    with pytest.raises(ValueError):
        learning_history.from_graph(dict(graph, format="flat"))
    with pytest.raises(ValueError):
        learning_history.from_graph(dict(graph, claims=graph["claims"] * 2))
    graph["claims"][0].update(previous_version="unknown", version_meta={"rationale": "Missing."})
    with pytest.raises(ValueError):
        learning_history.from_graph(graph)


def export(room, key):
    request = signed(room, key, dict(type="export", nonce="download", seq=None))
    return room.read(*request, nonce="download")


@pytest.mark.parametrize("decision,status", [
    ("accept", "accepted"), ("dispute", "disputed"), (None, "pending"),
])
def test_signed_threads_keep_proposal_and_decision_separate(room, decision, status):
    author, first = join(room)
    reviewer, second = join(room)
    action = dict(proposal(second), source_claim="slope")
    pending = room.append(*signed(room, author, action))
    if decision:
        vote = dict(type="review", thread=pending["head"], decision=decision, reason="Checked elevation.")
        room.append(*signed(room, reviewer, vote))
    head = room.info()["head"]
    packet = export(room, author)
    baseline = deepcopy(packet)
    item, = learning_history.from_peer(packet, head)
    assert item["review"] == "unreviewed" and item["kind"] == "correction"
    obs, source = item["observed"], item["provenance"]
    assert obs["status"] == status
    assert obs["proposed"] == action["correction"] and obs["reason"] == action["reason"]
    assert obs["changes"][0]["proposed"] == action["cells"][0]
    assert source["source_claim"] == "slope" and source["source"] == action["source"]
    assert source["actor"] == first["actor"] and source["receipt"] == pending["head"]
    assert source["head"] == head and source["version"] == action["version"]
    if decision:
        assert source["reviewer"] == second["actor"] and source["review_receipt"] == head
        assert source["seq"] < source["review_seq"]
        assert obs["decision_reason"] == vote["reason"]
    else:
        assert source["reviewer"] is source["review_receipt"] is obs["decision_reason"] is None
    for excluded in (PRIVATE, packet["operator"], author.public_key().public_bytes_raw().hex(),
                     '"signature"', '"events"', '"reading"', '"members"', '"invite"'):
        assert excluded not in json.dumps(item)
    obs["changes"][0]["proposed"].clear()
    assert packet == baseline
    with pytest.raises(ValueError):
        learning_history.from_peer(packet, first["head"])
    packet["events"][-1]["message"] += " "
    with pytest.raises(ValueError):
        learning_history.from_peer(packet, head)


def test_objections_remain_visible_after_a_different_change(room):
    key, _ = join(room)
    reviewer, second = join(room)
    action = proposal(second)
    room.append(*signed(room, key, dict(action, correction="", cells=[])))
    submitted = room.append(*signed(room, key, action))
    review = dict(type="review", thread=submitted["head"], decision="accept", reason="Checked.")
    head = room.append(*signed(room, reviewer, review))["head"]
    stale, accepted = learning_history.from_peer(export(room, key), head)
    assert stale["kind"] == "objection" and stale["observed"]["status"] == "stale"
    assert stale["observed"]["proposed"] is None and stale["observed"]["changes"] == []
    assert stale["provenance"]["review_receipt"] is None
    assert accepted["observed"]["status"] == "accepted"


def test_offline_cli_requires_independent_receipt(room, bundle, tmp_path, capsys):
    path = tmp_path / "private.json"
    path.write_text(json.dumps(graph_io.export_graph(bundle[0])))
    learning_history.main([str(path)])
    assert json.loads(capsys.readouterr().out) == []
    key, view = join(room)
    head = room.append(*signed(room, key, dict(proposal(view), correction="", cells=[])))["head"]
    data = json.dumps(export(room, key))
    path.write_text(data)
    for extra in ([], ["--head", "0" * 64]):
        with pytest.raises(SystemExit) as exc:
            learning_history.main([str(path), *extra])
        assert exc.value.code == 2 and not capsys.readouterr().out
    learning_history.main([str(path), "--head", head])
    item, = json.loads(capsys.readouterr().out)
    assert item["kind"] == "objection" and item["observed"]["status"] == "pending"
    assert path.read_text() == data
