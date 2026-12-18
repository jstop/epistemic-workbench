"""Every stored confidence says where it came from, and the estimate is shown as
a fifth row beside the calculation methods, never as one of them."""
import importlib
import json

import pytest

from epist import actor
from epist.confidence_source import describe, label, short_label
from epist.engine import COMPUTED_METHODS, METHODS, band_of, propagate_all
from epist.graph_io import add_claim
from epist.model import Claim, Confidence
from epist.store import Store


def test_authored_figure_records_channel(tmp_path, monkeypatch):
    monkeypatch.setattr(actor, "CHANNEL_ACTOR", "agent:claude-desktop")
    s = Store(tmp_path / "ws")
    c = add_claim(s, "a claim", confidence=0.6)
    src = c.confidence.source
    assert src["kind"] == "authored" and src["by"] == "agent:claude-desktop"
    s.save()
    again = Store(tmp_path / "ws").claims[c.id].confidence.source
    assert again["kind"] == "authored"                       # survives save and load
    assert describe(s, c)["short_label"] == "Agent's estimate"


def test_generated_figure_names_the_model(tmp_path):
    from epist.llm import GENERATE_MODEL
    from epist.confidence_source import sourced
    conf = sourced(0.62, "generated", model=GENERATE_MODEL)
    assert conf.source["model"] == GENERATE_MODEL
    assert label(conf.source).startswith("Model's estimate at generation")
    assert short_label(conf.source) == "Model's estimate"


def test_labels_for_each_kind():
    assert short_label({"kind": "set", "by": "owner:web"}) == "Your estimate"
    assert label({"kind": "set", "by": "owner:web"}) == "Set by you"
    assert label({"kind": "adopted", "by": "owner", "method": "weakest_link"}) == "Adopted from weakest link by you"
    assert short_label(None) == "Stored estimate"


def _legacy_generated(tmp_path):
    """A workspace written before sources: a [generate] commit creates the thesis."""
    s = Store(tmp_path / "old")
    s.git_init()
    t = Claim(subject="old-thesis", predicate="holds", object="here",
              confidence=Confidence(0.62), is_root=True, notes="the old thesis")
    s.claims[t.id] = t
    s.save()
    s.git_commit("[generate] the old thesis")
    return s, t


def test_legacy_source_inferred_from_history(tmp_path):
    s, t = _legacy_generated(tmp_path)
    d = describe(s, t)
    assert d["source"]["kind"] == "generated" and d["source"]["inferred"] is True
    assert d["label"].startswith("Model's estimate at generation") and "from history" in d["label"]


def test_legacy_set_confidence_inferred(tmp_path):
    s, t = _legacy_generated(tmp_path)
    t.confidence = Confidence(0.4)
    s.save()
    triple = f"{t.subject} {t.predicate} {t.object}"
    s.git_commit(f"[manual] Set confidence 62% -> 40%: {triple[:40]}")
    d = describe(Store(tmp_path / "old"), Store(tmp_path / "old").claims[t.id])
    assert d["source"]["kind"] == "set"


def test_estimate_is_a_fifth_row_not_a_calculation(tmp_path):
    s, t = _legacy_generated(tmp_path)
    p = add_claim(s, "premise", confidence=0.5)
    from epist.graph_io import add_argument
    add_argument(s, t.id, [p.id])
    band = band_of(propagate_all(s), t.id)
    assert set(band["methods"]) == set(METHODS) == set(COMPUTED_METHODS) | {"estimate"}
    assert band["methods"]["estimate"] == pytest.approx(0.62)
    assert band["computed"]["high"] < 0.62                    # the calculations alone


def test_summary_and_bundle_carry_the_source(tmp_path):
    from epist import braid
    from epist.llm import compute_summary
    s, t = _legacy_generated(tmp_path)
    r = compute_summary(s, t.id)
    assert r["confidence_assessment"]["estimate_source"]["short_label"] == "Model's estimate"
    assert "Model's estimate" in r["markdown"]
    b = braid.build_bundle(s, "old")
    root = next(c for c in b["claims"] if c["id"] == t.id)
    assert root["confidence_source"]["kind"] == "generated"
    assert "estimate" in b["calculation_methods"]


def test_web_adopt_records_the_method(tmp_path, monkeypatch):
    monkeypatch.setenv("EPIST_WORKSPACES", str(tmp_path / "wsroot"))
    monkeypatch.setenv("EPIST_MEMORY_PATH", str(tmp_path / "no-library"))
    monkeypatch.setattr(actor, "CHANNEL_ACTOR", actor.CHANNEL_ACTOR)   # restored after: the reload declares owner:web
    import web.server as server
    importlib.reload(server)
    from fastapi.testclient import TestClient
    client = TestClient(server.app)
    s = Store(tmp_path / "wsroot" / "w"); s.git_init()
    c = add_claim(s, "x", node_type="thesis", confidence=0.7); s.save()
    r = client.post("/api/workspaces/w/set-confidence",
                    json={"claim_id": c.id, "confidence": 0.3, "method": "product"})
    assert r.status_code == 200, r.text
    src = Store(tmp_path / "wsroot" / "w").claims[c.id].confidence.source
    assert src["kind"] == "adopted" and src["method"] == "product" and src["by"] == "owner:web"
    node = next(n for n in client.get("/api/workspaces/w/graph").json()["nodes"] if n["id"] == c.id)
    assert node["confidence_source"]["label"] == "Adopted from product by you"
