"""Support mode follows the inference pattern, and derived confidence is computed
under every calculation method side by side, none privileged."""
import json

import pytest

from epist.engine import (METHODS, band_of, confidence_gap_report, method_sensitive_arguments,
                          propagate_all, propagate_confidence)
from epist.graph_io import add_argument, add_claim, set_support_mode
from epist.model import effective_support_mode
from epist.store import Store, _stored_support_mode


def _two_premise(tmp_path, pattern="modus_ponens", mode=None, name="ws"):
    s = Store(tmp_path / name)
    t = add_claim(s, "thesis", node_type="thesis", confidence=0.9)
    p1 = add_claim(s, "p1", confidence=0.8)
    p2 = add_claim(s, "p2", confidence=0.5)
    a = add_argument(s, t.id, [p1.id, p2.id], pattern=pattern, confidence=1.0, support_mode=mode)
    return s, t, a


@pytest.mark.parametrize("pattern,mode", [
    ("modus_ponens", "conjunctive"), ("abduction", "conjunctive"), ("causal", "conjunctive"),
    ("analogy", "conjunctive"), ("elimination", "conjunctive"),
    ("induction", "independent"), ("statistical", "independent"),
])
def test_mode_follows_pattern(tmp_path, pattern, mode):
    s, t, a = _two_premise(tmp_path, pattern)
    assert a.support_mode is None and effective_support_mode(a) == mode


def test_legacy_default_reads_as_unchosen():
    assert _stored_support_mode({"support_mode": "independent"}) is None
    assert _stored_support_mode({"support_mode": "independent", "support_mode_set_by": "owner"}) == "independent"
    assert _stored_support_mode({"support_mode": "conjunctive"}) == "conjunctive"
    assert _stored_support_mode({}) is None


def test_choice_is_recorded_and_survives_reload(tmp_path):
    s, t, a = _two_premise(tmp_path)
    set_support_mode(s, a.id, "independent")
    a2 = Store(tmp_path / "ws").arguments[a.id]
    assert a2.support_mode == "independent" and a2.support_mode_set_by
    set_support_mode(s, a.id, "pattern")
    a3 = Store(tmp_path / "ws").arguments[a.id]
    assert a3.support_mode is None and effective_support_mode(a3) == "conjunctive"


def test_every_method_computed(tmp_path):
    s, t, a = _two_premise(tmp_path)          # modus ponens over 0.8 and 0.5
    all_d = propagate_all(s)
    assert set(all_d) == set(METHODS)
    v = {m: all_d[m][t.id] for m in METHODS}
    assert v["product"] == pytest.approx(0.4)
    assert v["by_pattern"] == pytest.approx(0.4)          # conjunctive → product
    assert v["weakest_link"] == pytest.approx(0.5)        # min
    assert v["noisy_or"] == pytest.approx(0.9)            # 1 - 0.2*0.5
    band = band_of(all_d, t.id)
    assert band["low"] == pytest.approx(0.4) and band["high"] == pytest.approx(0.9)
    assert band["spread"] == pytest.approx(0.5)


def test_an_explicit_choice_holds_under_every_method(tmp_path):
    s, t, a = _two_premise(tmp_path, mode="disjunctive")
    band = band_of(propagate_all(s), t.id)
    assert band["computed"]["spread"] == pytest.approx(0.0) and band["computed"]["low"] == pytest.approx(0.8)
    assert band["methods"]["estimate"] == pytest.approx(0.9)      # the estimate is reported, not judged
    assert method_sensitive_arguments(s) == []


def test_unchosen_arguments_are_named_as_method_sensitive(tmp_path):
    s, t, a = _two_premise(tmp_path)
    sens = method_sensitive_arguments(s)
    assert [x["argument_id"] for x in sens] == [a.id]


def test_unknown_method_rejected(tmp_path):
    s, t, a = _two_premise(tmp_path)
    with pytest.raises(ValueError):
        propagate_confidence(s, method="average")


def test_gap_only_when_every_method_falls_short(tmp_path):
    s, t, a = _two_premise(tmp_path)          # stored 0.9; noisy-OR also gives 0.9
    assert confidence_gap_report(s, t.id) is None
    s2, t2, a2 = _two_premise(tmp_path, mode="conjunctive", name="ws2")   # every method ≤ 0.5
    rep = confidence_gap_report(s2, t2.id)
    assert rep is not None and rep["derived"]["computed"]["high"] == pytest.approx(0.5)


def test_summary_carries_every_method(tmp_path):
    from epist.llm import compute_summary
    s, t, a = _two_premise(tmp_path)
    r = compute_summary(s, t.id)
    assert set(r["confidence_assessment"]["derived"]["methods"]) == set(METHODS)
    assert set(r["confidence_assessment"]["methods"]) == set(METHODS)
    assert "Weakest link" in r["markdown"] or "weakest link" in r["markdown"]


def test_braid_bundle_publishes_every_method(tmp_path):
    from epist import braid
    s, t, a = _two_premise(tmp_path)
    b = braid.build_bundle(s, "ws")
    root = next(c for c in b["claims"] if c["id"] == t.id)
    assert set(root["derived"]) == set(METHODS)
    assert set(b["calculation_methods"]) == set(METHODS)
    assert b["arguments"][0]["support_mode"] is None


def test_verify_thesis_threshold_per_method(tmp_path, monkeypatch):
    from click.testing import CliRunner
    from epist.cli import cli
    monkeypatch.setenv("EPIST_WORKSPACES", str(tmp_path))
    _two_premise(tmp_path)                    # 0.4 / 0.4 / 0.5 / 0.9
    run = lambda *a: CliRunner().invoke(cli, ["verify-thesis", "ws", *a])
    r = run()
    assert r.exit_code == 0 and set(json.loads(r.output)["derived"]) == set(METHODS)
    assert run("--min-derived", "0.45").exit_code == 3                       # all methods by default
    assert run("--min-derived", "0.45", "--method", "weakest_link").exit_code == 0
    assert run("--min-derived", "0.45", "--method", "noisy_or", "--method", "product").exit_code == 3
    assert run("--min-derived", "0.45", "--method", "average").exit_code == 5


def _cut_off(tmp_path):
    """global-recourse-alliance's shape: the thesis's only argument rests on a
    premise whose own argument carries an open objection."""
    from epist.model import Defeater, DefeaterType
    s = Store(tmp_path / "cut")
    t = add_claim(s, "the thesis", node_type="thesis", confidence=0.62)
    good = add_claim(s, "a sound premise", confidence=0.8)
    weak = add_claim(s, "a contested premise", confidence=0.6)
    e = add_claim(s, "its support", confidence=0.7)
    a_weak = add_argument(s, weak.id, [e.id], pattern="abduction")
    a_weak.defeaters.append(Defeater(type=DefeaterType.UNDERMINING, description="the evidence is anecdotal"))
    a_t = add_argument(s, t.id, [good.id, weak.id])
    a_t.defeaters.append(Defeater(type=DefeaterType.REBUTTING, description="a federation would do"))
    s.save()
    return s, t, weak, a_weak, a_t


def test_support_cut_explains_an_all_zero_result(tmp_path):
    from epist.engine import support_cut_report
    from epist.llm import compute_summary
    s, t, weak, a_weak, a_t = _cut_off(tmp_path)
    band = band_of(propagate_all(s), t.id)
    assert band["computed"]["high"] == 0.0                      # every calculation: 0
    assert band["methods"]["estimate"] == pytest.approx(0.62)   # the estimate stands beside them
    cut = support_cut_report(s, t.id)
    prem = cut["arguments"][0]["defeated_premises"]
    assert [p["id"] for p in prem] == [weak.id]
    assert prem[0]["objections"][0]["label"] == "the evidence is anecdotal"
    assert prem[0]["objections"][0]["argument_id"] == a_weak.id and prem[0]["objections"][0]["index"] == 0
    assert cut["own_objections"][0]["label"] == "a federation would do"
    r = compute_summary(s, t.id)
    assert r["confidence_assessment"]["support_cut"]["claim_id"] == t.id
    assert "Support Cut Off" in r["markdown"] and "not a calculation" in r["markdown"]


def test_no_support_cut_while_an_argument_stands(tmp_path):
    from epist.engine import support_cut_report
    s, t, a = _two_premise(tmp_path)
    assert support_cut_report(s, t.id) is None


def test_gap_names_objections_attached_to_arguments(tmp_path):
    from epist.model import Defeater, DefeaterType
    s, t, a = _two_premise(tmp_path, mode="disjunctive")        # 0.8 under every method
    a.defeaters.append(Defeater(type=DefeaterType.REBUTTING, description="an open objection"))
    s.save()
    rep = confidence_gap_report(s, t.id)
    assert rep is not None
    assert [o["label"] for o in rep["binding_objections"]] == ["an open objection"]
