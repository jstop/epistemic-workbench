"""
Epistemic analysis engine.
- ATMS (Assumption-based Truth Maintenance)
- Coherence checking (7 checks)
- Bayesian updating
- Blind spot detection
- Assumption surfacing
- Stress testing
"""
import math
from .model import effective_support_mode
from .model import (
    Claim, Evidence, Argument, Evaluation, Prediction,
    Modality, InferencePattern, DefeaterStatus, EvaluationJudgment,
    PATTERN_METADATA,
)


# ── ATMS ──────────────────────────────────────────────────────────────

class ATMSStatus:
    ACCEPTED = "accepted"
    PROVISIONAL = "provisional"
    DEFEATED = "defeated"
    UNKNOWN = "unknown"


def compute_atms(store):
    """
    Compute ATMS status for every object.
    Returns dict of {id: status}.
    """
    status = {}

    # Evidence with a RECORDED source starts accepted (grounded). Evidence that is
    # merely asserted — a source string with nothing behind it, which is what
    # generation produces — starts provisional: it still lets arguments go
    # through, but it never reads as settled.
    from epist.provenance import is_recorded
    for eid, ev in store.evidence.items():
        status[eid] = ATMSStatus.ACCEPTED if is_recorded(ev) else ATMSStatus.PROVISIONAL

    # Claims start as provisional
    for cid in store.claims:
        status[cid] = ATMSStatus.PROVISIONAL

    # Process arguments: if all premises accepted/provisional and
    # no active defeaters → conclusion gets promoted
    changed = True
    iterations = 0
    while changed and iterations < 20:
        changed = False
        iterations += 1
        for aid, arg in store.arguments.items():
            # Check premises
            premise_ok = all(
                status.get(p, ATMSStatus.UNKNOWN) in (ATMSStatus.ACCEPTED, ATMSStatus.PROVISIONAL)
                for p in arg.premises
            )
            has_defeated_premise = any(
                status.get(p) == ATMSStatus.DEFEATED for p in arg.premises
            )
            # Defeaters that still defeat the argument:
            # - ACTIVE: unaddressed objection
            # - CONCEDED: explicitly accepted as a valid criticism
            # ANSWERED and WITHDRAWN do not defeat.
            has_defeating_defeater = any(
                d.status in (DefeaterStatus.ACTIVE, DefeaterStatus.CONCEDED)
                for d in arg.defeaters
            )

            if has_defeating_defeater or has_defeated_premise:
                new_status = ATMSStatus.DEFEATED
            elif premise_ok and len(arg.premises) > 0:
                new_status = ATMSStatus.ACCEPTED
            else:
                new_status = ATMSStatus.PROVISIONAL

            status[aid] = new_status

            # Propagate to conclusion
            if new_status == ATMSStatus.ACCEPTED:
                if status.get(arg.conclusion) != ATMSStatus.ACCEPTED:
                    status[arg.conclusion] = ATMSStatus.ACCEPTED
                    changed = True
            elif new_status == ATMSStatus.DEFEATED:
                # Only defeat conclusion if this was its only support
                other_supports = [
                    a for a in store.arguments.values()
                    if a.conclusion == arg.conclusion and a.id != aid
                    and status.get(a.id) != ATMSStatus.DEFEATED
                ]
                if not other_supports:
                    if status.get(arg.conclusion) != ATMSStatus.DEFEATED:
                        status[arg.conclusion] = ATMSStatus.DEFEATED
                        changed = True

    # Apply evaluations
    for eid, ev in store.evaluations.items():
        if ev.judgment == EvaluationJudgment.REJECT:
            status[ev.target] = ATMSStatus.DEFEATED
        elif ev.judgment == EvaluationJudgment.ACCEPT:
            status[ev.target] = ATMSStatus.ACCEPTED

    # Predictions inherit from their evidence
    for pid in store.predictions:
        status[pid] = ATMSStatus.PROVISIONAL

    return status


# ── Coherence Checker ─────────────────────────────────────────────────

def check_coherence(store):
    """
    Run coherence checks. Returns list of {check, severity, message, objects}.
    """
    issues = []
    status = compute_atms(store)

    # 1. Probabilistic coherence: conclusion confidence > weakest premise
    for aid, arg in store.arguments.items():
        conclusion = store.get(arg.conclusion)
        if not conclusion:
            continue
        conc_conf = conclusion.confidence.level if hasattr(conclusion, 'confidence') else 0

        for pid in arg.premises:
            premise = store.get(pid)
            if not premise:
                continue
            prem_conf = (premise.confidence.level if hasattr(premise, 'confidence')
                         else premise.reliability if hasattr(premise, 'reliability') else 1.0)
            if conc_conf > prem_conf + 0.05:
                issues.append({
                    "check": "probabilistic_coherence",
                    "severity": "warning",
                    "message": f"Conclusion confidence ({conc_conf:.0%}) exceeds weakest premise ({prem_conf:.0%})",
                    "objects": [arg.conclusion, pid],
                })

    # 2. Hume's guillotine: normative conclusion from purely empirical premises
    for aid, arg in store.arguments.items():
        conclusion = store.claims.get(arg.conclusion)
        if not conclusion or conclusion.modality != Modality.NORMATIVE:
            continue
        premise_modalities = set()
        for pid in arg.premises:
            p = store.claims.get(pid)
            if p:
                premise_modalities.add(p.modality)
        if premise_modalities and Modality.NORMATIVE not in premise_modalities:
            issues.append({
                "check": "humes_guillotine",
                "severity": "warning",
                "message": f"Normative conclusion derived from purely empirical premises (is→ought gap)",
                "objects": [arg.conclusion, aid],
            })

    # 3. Unsupported claims: claims with no supporting argument
    supported = set()
    for arg in store.arguments.values():
        supported.add(arg.conclusion)
    for cid, claim in store.claims.items():
        if cid not in supported:
            issues.append({
                "check": "unsupported_claim",
                "severity": "info",
                "message": f"Claim '{claim.subject} {claim.predicate} {claim.object}' has no supporting argument",
                "objects": [cid],
            })

    # 4. Orphaned evidence: evidence not used in any argument
    used_evidence = set()
    for arg in store.arguments.values():
        for pid in arg.premises:
            if pid in store.evidence:
                used_evidence.add(pid)
    for eid in store.evidence:
        if eid not in used_evidence:
            issues.append({
                "check": "orphaned_evidence",
                "severity": "info",
                "message": f"Evidence '{store.evidence[eid].title}' not connected to any argument",
                "objects": [eid],
            })

    # 5. Circular dependencies
    acyclic = set()  # memoize nodes known to be cycle-free

    def find_cycles(start, path=None):
        if start in acyclic:
            return False
        if path is None:
            path = set()
        if start in path:
            return True
        path.add(start)
        for arg in store.arguments.values():
            if arg.conclusion == start:
                for pid in arg.premises:
                    if pid in store.claims and find_cycles(pid, path):
                        return True
        path.discard(start)
        acyclic.add(start)
        return False

    for cid in store.claims:
        if find_cycles(cid):
            issues.append({
                "check": "circular_dependency",
                "severity": "error",
                "message": f"Circular dependency detected involving claim {cid[:12]}",
                "objects": [cid],
            })
            break  # only report once

    # 6. Pattern validity: check inference pattern requirements
    for aid, arg in store.arguments.items():
        meta = PATTERN_METADATA.get(arg.pattern, {})
        min_p = meta.get("min_premises", 1)
        if len(arg.premises) < min_p:
            issues.append({
                "check": "pattern_validity",
                "severity": "warning",
                "message": f"Argument '{arg.label or aid[:12]}' uses {arg.pattern.value} but has {len(arg.premises)} premises (needs {min_p})",
                "objects": [aid],
            })

    # 7. Defeated but relied upon: object is defeated but used as premise elsewhere
    for arg in store.arguments.values():
        for pid in arg.premises:
            if status.get(pid) == ATMSStatus.DEFEATED:
                issues.append({
                    "check": "defeated_premise",
                    "severity": "error",
                    "message": f"Argument '{arg.label or arg.id[:12]}' relies on defeated premise {pid[:12]}",
                    "objects": [arg.id, pid],
                })

    return issues


# ── Confidence propagation (F3) ───────────────────────────────────────
#
# The engine historically did NOT propagate confidence: a claim's level was a
# stored number and the only aggregate was the *average* of argument strengths
# (overstating a conjunction badly — the ~62% vs ~7% bug). This pass computes a
# DERIVED confidence bottom-up so a multi-premise, all-required argument is
# scored by the conjunction of its premises, not their average.
#
# Combination per argument support_mode (over premise DERIVED confidences):
#   conjunctive  → product   (all premises required; the honest AND)
#   disjunctive  → max       (premises are alternatives; any one suffices)
#   independent  → noisy-OR  (each premise independently lends support)
# A single-premise argument is identical under every mode.
# The argument's own `confidence` scales the result (inferential strength).
# An ATMS-defeated argument contributes 0 (its support is broken).
# A claim with multiple supporting arguments combines them by noisy-OR
# (independent lines of support). A claim with no supporting argument keeps its
# stored confidence (it is a leaf / assumption / premise).
#
# OBJECTIONS BIND ON THE CONCLUSION. Support alone is not the whole story: a
# claim targeted by `refutes`/`rebuts` edges in the generic edge layer has its
# derived confidence pulled DOWN multiplicatively —
#   derived(C) = support_term(C) × ∏ over objections O→C of (1 - derived(O))
# Without this, a multiply-supported thesis noisy-ORs up toward 1.0 while its
# objections (each only able to defeat one parallel support via ATMS) barely
# register — the 97%-with-five-live-defeaters bug. `narrows` is deliberately
# EXCLUDED: it qualifies a thesis's scope, it does not reduce its truth-
# confidence, so it is surfaced as a scope note, not a numeric penalty.

# Generic-edge relations that reduce a target claim's derived confidence.
OBJECTION_RELS = {"refutes", "rebuts"}

# Embedded defeaters synthesized from an objection edge are tagged with this
# prefix (see graph_io._apply_edge_side_effects) so the derived pass counts the
# objection once — via the edge — instead of double-counting the mirror.
EDGE_DEFEATER_PREFIX = "[edge:"


def display_text(description: str) -> str:
    """Strip the internal `[edge:rel]` marker that ties a mirrored defeater to
    its objection edge. The marker is bookkeeping for propagation, not prose."""
    if not description:
        return description
    d = description.lstrip()
    if d.startswith(EDGE_DEFEATER_PREFIX):
        close = d.find("]")
        if close != -1:
            return d[close + 1:].lstrip()
    return description

# Embedded defeaters carry no numeric strength, so an objection expressed only as
# a defeater (the generated-graph channel) reduces its target by this fixed
# factor. Heuristic, and only feeds the ADVISORY derived estimate.
DEFAULT_OBJECTION_STRENGTH = 0.7

# Stored node statuses under which an objection no longer stands, so it must NOT
# pull its target's confidence down (a rebutted/withdrawn/superseded/defeated
# objection has itself been answered).
_NON_STANDING = {"rebutted", "withdrawn", "superseded", "defeated", "retired"}


def _objection_stands(store, atms, src_id) -> bool:
    """True iff an objecting node still stands (and so should bind)."""
    obj = store.claims.get(src_id)
    if obj is not None and getattr(obj, "status", None) in _NON_STANDING:
        return False
    return atms.get(src_id) != ATMSStatus.DEFEATED


def _product(xs):
    p = 1.0
    for x in xs:
        p *= x
    return p


def _noisy_or(xs):
    """Probabilistic OR: 1 - ∏(1 - x). 0 for empty."""
    q = 1.0
    for x in xs:
        q *= (1.0 - x)
    return 1.0 - q


# ── Calculation methods ───────────────────────────────────────────────
# There is no single right way to combine an argument's premises, and on real
# workspaces the choice moves a thesis by up to ~70 points. So the engine does
# not pick one: every method is computed, shown and published side by side, and
# the spread between them is itself reported. A method only decides arguments
# nobody has characterised; an explicit support_mode is a statement about the
# argument's structure and holds under every method (it narrows the spread).
# Four ways to CALCULATE a figure from the graph, and a fifth row that is not a
# calculation at all: the stored estimate itself (the generating model's, an
# agent's, or the owner's: see epist/confidence_source.py). It sits beside the
# calculations so they can be read against it; it never takes part in judging
# whether the calculations agree (band["computed"]).
COMPUTED_METHODS = ("by_pattern", "product", "weakest_link", "noisy_or")
ESTIMATE = "estimate"
METHODS = COMPUTED_METHODS + (ESTIMATE,)
METHOD_INFO = {
    ESTIMATE: "the stored figure itself: an estimate chosen by the generating model, an agent "
              "or the owner (its source says which); not calculated from the graph",
    "by_pattern": "each argument combined as its inference pattern implies "
                  "(independent for induction/statistical, all-required otherwise)",
    "product": "every premise required, treated as independent: the product",
    "weakest_link": "every premise required; an argument is as strong as its weakest premise (min)",
    "noisy_or": "each premise lends support on its own: 1 - prod(1 - p)",
}
_METHOD_DEFAULT_MODE = {"product": "conjunctive", "weakest_link": "conjunctive",
                        "noisy_or": "independent"}


def mode_under(arg, method: str) -> str:
    """The structure an argument is computed with under `method`."""
    if getattr(arg, "support_mode", None):
        return arg.support_mode
    if method == "by_pattern":
        return effective_support_mode(arg)
    return _METHOD_DEFAULT_MODE[method]


def _combine_premises(values, mode, method="by_pattern"):
    if not values:
        return 0.0
    if mode == "disjunctive":
        return max(values)
    if mode == "independent":
        return _noisy_or(values)
    # "conjunctive": all required. How an AND is scored is itself a method choice.
    return min(values) if method == "weakest_link" else _product(values)


def _stored_conf(obj):
    if hasattr(obj, "confidence"):
        return obj.confidence.level
    return getattr(obj, "reliability", 1.0)


def propagate_confidence(store, atms=None, method="by_pattern"):
    """Return {object_id: derived_confidence} computed bottom-up under one
    calculation method (see METHODS). Callers that show or publish a result
    use propagate_all / confidence_band, which carry every method.

    Pure: never mutates the store. Cycle-safe (a node currently being computed
    falls back to its stored confidence to break the loop)."""
    if method not in METHODS:
        raise ValueError(f"method must be one of {METHODS}, got {method!r}")
    if method == ESTIMATE:
        return {oid: _stored_conf(o) for oid, o in
                list(store.claims.items()) + list(store.evidence.items())}
    if atms is None:
        atms = compute_atms(store)

    supports = {}  # conclusion_id -> [arguments]
    for a in store.arguments.values():
        supports.setdefault(a.conclusion, []).append(a)

    # Objection edges (refutes/rebuts) grouped by the node they target.
    objections = {}  # target_id -> [source_id]
    for e in getattr(store, "edges", {}).values():
        if e.rel in OBJECTION_RELS:
            objections.setdefault(e.to, []).append(e.from_id)

    derived = {}
    in_progress = set()

    def conf(oid):
        if oid in derived:
            return derived[oid]
        obj = store.get(oid)
        if obj is None:
            return 0.0
        if oid in in_progress:
            return _stored_conf(obj)  # cycle guard
        in_progress.add(oid)

        # Support term. A supporting argument contributes 0 only when a premise
        # is genuinely broken (ATMS-defeated premise) — NOT merely because the
        # argument carries an objection defeater. Objections are applied once,
        # below, so zeroing here too would double-count them.
        args = supports.get(oid, [])
        if args and oid not in store.evidence:
            arg_contributions = []
            for a in args:
                has_defeated_premise = any(
                    atms.get(p) == ATMSStatus.DEFEATED for p in a.premises
                )
                if has_defeated_premise:
                    arg_contributions.append(0.0)
                    continue
                premise_vals = [conf(pid) for pid in a.premises]
                mode = mode_under(a, method)
                combined = _combine_premises(premise_vals, mode, method)
                arg_contributions.append(a.confidence.level * combined)
            support_term = _noisy_or(arg_contributions)
        else:
            support_term = _stored_conf(obj)

        # Objections bind on the conclusion through ONE channel (noisy-AND of the
        # complements), counting each objection exactly once:
        #   (1) standing refutes/rebuts EDGES → reduced by the objector's derived
        #       confidence (the authored/imported channel);
        #   (2) embedded active/conceded defeaters that are NOT edge-mirrors →
        #       reduced by DEFAULT_OBJECTION_STRENGTH (the generated-graph channel).
        # `narrows` is excluded (scope qualifier, not a truth penalty).
        objection_factor = 1.0
        for src in objections.get(oid, []):
            if _objection_stands(store, atms, src):
                objection_factor *= (1.0 - conf(src))
        for a in args:
            for d in a.defeaters:
                if d.status not in (DefeaterStatus.ACTIVE, DefeaterStatus.CONCEDED):
                    continue
                if (d.description or "").startswith(EDGE_DEFEATER_PREFIX):
                    continue  # already counted via its edge in (1)
                objection_factor *= (1.0 - DEFAULT_OBJECTION_STRENGTH)

        in_progress.discard(oid)
        result = support_term * objection_factor
        derived[oid] = result
        return result

    for cid in store.claims:
        conf(cid)
    return derived


def propagate_all(store, atms=None) -> dict:
    """{method: {object_id: derived}} for every calculation method."""
    if atms is None:
        atms = compute_atms(store)
    return {m: propagate_confidence(store, atms, m) for m in METHODS}


def band_of(all_derived: dict, oid, fallback=None):
    """One object's results across methods: {methods, low, high, spread,
    computed}, or None when no method derives a value for it. low/high/spread
    cover every row including the estimate; `computed` covers the four
    calculations only, which is what "the methods disagree" and "every method
    falls short of the estimate" are judged on."""
    vals = {m: d.get(oid) for m, d in all_derived.items() if d.get(oid) is not None}
    if not vals:
        if fallback is None:
            return None
        vals = {m: fallback for m in all_derived}
    lo, hi = min(vals.values()), max(vals.values())
    comp = [v for m, v in vals.items() if m in COMPUTED_METHODS] or list(vals.values())
    clo, chi = min(comp), max(comp)
    return {"methods": vals, "low": lo, "high": hi, "spread": hi - lo,
            "computed": {"low": clo, "high": chi, "spread": chi - clo}}


def confidence_band(store, claim_id, atms=None):
    return band_of(propagate_all(store, atms), claim_id)


def method_sensitive_arguments(store, atms=None, all_derived=None, limit=5, min_spread=0.1):
    """Arguments nobody has characterised whose result depends most on the
    method: where choosing a support_mode would actually narrow the band."""
    if all_derived is None:
        all_derived = propagate_all(store, atms)
    base = all_derived["by_pattern"]
    out = []
    for a in store.arguments.values():
        if a.support_mode or len(a.premises) < 2:
            continue
        vals = [base.get(p, _stored_conf(store.get(p))) if store.get(p) else 0.0 for p in a.premises]
        per = {m: _combine_premises(vals, mode_under(a, m), m) for m in COMPUTED_METHODS}
        spread = max(per.values()) - min(per.values())
        if spread >= min_spread:
            out.append({"argument_id": a.id, "label": a.label, "pattern": a.pattern.value,
                        "premises": len(a.premises), "methods": per, "spread": spread})
    out.sort(key=lambda x: -x["spread"])
    return out[:limit]


def _node_label(obj, fallback=""):
    if obj is None:
        return fallback
    notes = (getattr(obj, "notes", "") or "").strip()
    if notes:
        return notes
    if hasattr(obj, "subject"):
        return f"{obj.subject} {obj.predicate} {obj.object}".replace("-", " ").strip()
    return getattr(obj, "title", "") or getattr(obj, "label", "") or fallback


def standing_objections(store, claim_id, atms=None) -> list[dict]:
    """Every objection currently binding on a claim, from both channels: open or
    conceded defeaters on the arguments that conclude it, and standing
    refutes/rebuts edges from objection nodes."""
    if atms is None:
        atms = compute_atms(store)
    out = []
    for aid, a in store.arguments.items():
        if a.conclusion != claim_id:
            continue
        for i, d in enumerate(a.defeaters):
            if d.status not in (DefeaterStatus.ACTIVE, DefeaterStatus.CONCEDED):
                continue
            if (d.description or "").startswith(EDGE_DEFEATER_PREFIX):
                continue  # the edge below is the same objection
            out.append({"kind": "defeater", "argument_id": aid, "index": i,
                        "type": d.type.value, "status": d.status.value,
                        "label": display_text(d.description)})
    for e in getattr(store, "edges", {}).values():
        if e.to == claim_id and e.rel in OBJECTION_RELS and _objection_stands(store, atms, e.from_id):
            out.append({"kind": "edge", "id": e.from_id, "type": e.rel, "status": "active",
                        "label": _node_label(store.get(e.from_id), e.from_id)})
    return out


def support_cut_report(store, claim_id, atms=None):
    """When every argument for a claim rests on an ATMS-defeated premise, its
    support is cut before any calculation method runs, so every method gives 0
    for the same structural reason. Returns which premises are defeated and the
    objections that defeat them, or None when some argument still stands."""
    if atms is None:
        atms = compute_atms(store)
    args = [a for a in store.arguments.values() if a.conclusion == claim_id]
    if not args:
        return None
    report = []
    for a in args:
        dead = [p for p in a.premises if atms.get(p) == ATMSStatus.DEFEATED]
        if not dead:
            return None
        report.append({
            "argument_id": a.id, "label": a.label,
            "defeated_premises": [{
                "id": p, "label": _node_label(store.get(p), p),
                "objections": standing_objections(store, p, atms),
            } for p in dead],
        })
    return {"claim_id": claim_id, "arguments": report,
            "own_objections": standing_objections(store, claim_id, atms)}


def conjunction_report(store, claim_id, atms=None):
    """Explain a claim's derived confidence vs its averaged display value.

    Returns a dict suitable for a summary note, or None if the claim has no
    multi-premise conjunctive support worth warning about."""
    if atms is None:
        atms = compute_atms(store)
    all_derived = propagate_all(store, atms)
    derived = all_derived["by_pattern"]

    args = [a for a in store.arguments.values() if a.conclusion == claim_id]
    if not args:
        return None

    # Focus on the conjunctive, multi-premise supporters — the overstatement risk.
    conj = [a for a in args
            if effective_support_mode(a) != "disjunctive"
            and len(a.premises) >= 2]
    if not conj:
        return None

    # Pick the dominant supporting argument (most premises) for the note.
    arg = max(conj, key=lambda a: len(a.premises))
    premises = []
    for pid in arg.premises:
        p = store.get(pid)
        if not p:
            continue
        label = (f"{p.subject} {p.predicate} {p.object}" if hasattr(p, "subject")
                 else getattr(p, "title", pid[:12]))
        premises.append({"id": pid, "label": label, "confidence": derived.get(pid, _stored_conf(p))})
    premises_sorted = sorted(premises, key=lambda x: x["confidence"])
    weakest = premises_sorted[:2]

    product = _product([pp["confidence"] for pp in premises])
    average = sum(pp["confidence"] for pp in premises) / len(premises) if premises else 0.0

    return {
        "claim_id": claim_id,
        "n_premises": len(premises),
        "product": product,
        "average": average,
        "derived": band_of(all_derived, claim_id, 0.0),
        "weakest_links": weakest,
        "support_mode": effective_support_mode(arg),
    }


def confidence_gap_report(store, claim_id, atms=None, threshold=0.15):
    """Explain WHY a claim's derived (propagated) confidence is materially below
    its stored value — naming the standing objections that bind on it.

    Unlike conjunction_report (which fires only for a multi-premise conjunctive
    *argument*), this covers the common authored/imported case where the drag is
    objection-driven: a thesis with many parallel supports but live refutes/rebuts
    edges (osmio). Returns a dict or None if the gap is below `threshold`. Honest
    about cause: it reports the binding objections, not a premise product that
    isn't there.

    The gap is measured against EVERY calculation method: it fires only when the
    stored value sits above the highest method's result by `threshold`, i.e. when
    no way of combining the premises supports the number of record."""
    if atms is None:
        atms = compute_atms(store)
    all_derived = propagate_all(store, atms)
    claim = store.claims.get(claim_id)
    if claim is None:
        return None
    stored = claim.confidence.level
    band = band_of(all_derived, claim_id, stored)
    if stored - band["computed"]["high"] < threshold:
        return None

    binding = []
    for o in standing_objections(store, claim_id, atms):
        if o["kind"] == "edge":
            sb = band_of(all_derived, o["id"], 0.0)
            binding.append({"id": o["id"], "rel": o["type"], "label": o["label"][:80],
                            "strength": sb, "strength_high": sb["high"]})
        else:
            # An objection attached to an argument has no node of its own; the
            # engine weighs it at DEFAULT_OBJECTION_STRENGTH under every method.
            s = DEFAULT_OBJECTION_STRENGTH
            sb = {"methods": {m: s for m in COMPUTED_METHODS}, "low": s, "high": s, "spread": 0.0,
                  "computed": {"low": s, "high": s, "spread": 0.0}}
            binding.append({"id": o["argument_id"], "rel": o["type"], "label": o["label"][:80],
                            "strength": sb, "strength_high": s})
    binding.sort(key=lambda b: b["strength_high"], reverse=True)
    return {
        "claim_id": claim_id,
        "stored": stored,
        "derived": band,
        "binding_objections": binding,
    }


# ── Bayesian Update ───────────────────────────────────────────────────

def bayesian_update(prior, likelihood_if_true, likelihood_if_false):
    """Simple Bayesian update. Returns posterior probability."""
    numerator = likelihood_if_true * prior
    denominator = numerator + likelihood_if_false * (1 - prior)
    if denominator == 0:
        return prior
    return numerator / denominator


# ── Blind Spot Detection ─────────────────────────────────────────────

def find_blind_spots(store):
    """
    Find high-risk blind spots: load-bearing beliefs with
    minimal structural support.
    """
    spots = []
    status = compute_atms(store)

    for cid, claim in store.claims.items():
        # How many arguments depend on this claim?
        dependents = sum(
            1 for arg in store.arguments.values()
            if cid in arg.premises
        )
        # How many arguments support this claim?
        supporters = sum(
            1 for arg in store.arguments.values()
            if arg.conclusion == cid
        )
        # Direct evidence count
        evidence_count = sum(
            1 for arg in store.arguments.values()
            if arg.conclusion == cid
            for pid in arg.premises
            if pid in store.evidence
        )

        conf = claim.confidence.level
        risk = "low"

        if conf >= 0.8 and supporters == 0:
            risk = "high"
        elif conf >= 0.6 and evidence_count == 0:
            risk = "high" if dependents > 0 else "medium"
        elif dependents > 0 and supporters == 0:
            risk = "medium"

        if risk != "low":
            spots.append({
                "risk": risk,
                "claim_id": cid,
                "label": f"{claim.subject} {claim.predicate} {claim.object}",
                "confidence": conf,
                "dependents": dependents,
                "supporters": supporters,
                "evidence": evidence_count,
                "message": (
                    f"{'HIGH' if risk == 'high' else 'MEDIUM'} RISK: "
                    f"'{claim.subject} {claim.predicate} {claim.object}' "
                    f"at {conf:.0%} confidence with {supporters} supporting arguments, "
                    f"{evidence_count} evidence, and {dependents} downstream dependents"
                ),
            })

    spots.sort(key=lambda s: (0 if s["risk"] == "high" else 1, -s["dependents"]))
    return spots


# ── Assumption Surfacer ───────────────────────────────────────────────

def surface_assumptions(store, target_id):
    """
    Trace all assumptions (explicit and implicit) that a claim depends on.
    """
    target = store.get(target_id)
    if not target:
        return []

    assumptions = []
    visited = set()

    def trace(oid, depth=0):
        if oid in visited or depth > 10:
            return
        visited.add(oid)

        obj = store.get(oid)
        if not obj:
            return

        # Explicit assumes
        if hasattr(obj, 'assumes'):
            for aid in obj.assumes:
                a = store.get(aid)
                if a:
                    assumptions.append({
                        "type": "explicit",
                        "id": aid,
                        "label": f"{a.subject} {a.predicate} {a.object}" if hasattr(a, 'subject') else str(aid[:12]),
                        "depth": depth,
                        "supported": any(arg.conclusion == aid for arg in store.arguments.values()),
                    })
                    trace(aid, depth + 1)

        # Implicit: unsupported premises of arguments that support this
        for arg in store.arguments.values():
            if arg.conclusion == oid:
                for pid in arg.premises:
                    if pid in store.claims:
                        p = store.claims[pid]
                        has_support = any(a.conclusion == pid for a in store.arguments.values())
                        if not has_support:
                            assumptions.append({
                                "type": "implicit",
                                "id": pid,
                                "label": f"{p.subject} {p.predicate} {p.object}",
                                "depth": depth + 1,
                                "supported": False,
                            })
                    trace(pid, depth + 1)

    trace(target_id)
    return assumptions


# ── Stress Tester ─────────────────────────────────────────────────────

def stress_test(store, target_id):
    """
    Generate attack surface for a claim.
    Returns structured prompts for challenging the claim.
    """
    target = store.get(target_id)
    if isinstance(target, Evidence):
        return {
            "target": target.title,
            "modality": "evidence",
            "attack_surfaces": [
                "Can you locate the cited passage and check its surrounding context?",
                "Does the source describe the same circumstances as the claim?",
            ],
            "crux_questions": ["Which conclusion would change if this source were mistaken?"],
            "steelman_prompts": ["What is the strongest alternative reading of this evidence?"],
            "alternative_explanations": [],
        }
    if not isinstance(target, Claim):
        return None

    label = f"{target.subject} {target.predicate} {target.object}" if hasattr(target, 'subject') else str(target_id[:12])
    modality = target.modality.value if hasattr(target, 'modality') else "empirical"

    # Gather supporting arguments
    supports = [a for a in store.arguments.values() if a.conclusion == target_id]
    assumptions = surface_assumptions(store, target_id)
    blind_spots = [s for s in find_blind_spots(store) if s["claim_id"] == target_id]

    challenges = {
        "target": label,
        "modality": modality,
        "attack_surfaces": [],
        "crux_questions": [],
        "steelman_prompts": [],
        "alternative_explanations": [],
    }

    # Modality-specific attacks
    if modality == "empirical":
        challenges["attack_surfaces"].append("What counter-evidence exists?")
        challenges["attack_surfaces"].append("Is the sample representative?")
        challenges["attack_surfaces"].append("Could a confounding variable explain this?")
    elif modality == "normative":
        challenges["attack_surfaces"].append("What competing values would this violate?")
        challenges["attack_surfaces"].append("Does this generalize or is it context-dependent?")
    elif modality == "analytic":
        challenges["attack_surfaces"].append("Are the definitions precise enough?")
        challenges["attack_surfaces"].append("Does the logic actually follow?")

    # Assumption-based attacks
    unsupported = [a for a in assumptions if not a["supported"]]
    for ua in unsupported:
        challenges["attack_surfaces"].append(
            f"Unsupported assumption: '{ua['label']}' — what if this is wrong?"
        )

    # Crux questions
    challenges["crux_questions"].append(
        f"What single piece of evidence would make you abandon '{label}'?"
    )
    challenges["crux_questions"].append(
        f"If you had to bet your salary on this, would you?"
    )
    if supports:
        weakest = min(supports, key=lambda a: a.confidence.level)
        challenges["crux_questions"].append(
            f"Your weakest supporting argument is '{weakest.label or weakest.id[:12]}' at {weakest.confidence.level:.0%}. Is this the real crux?"
        )

    # Steelman the opposite
    challenges["steelman_prompts"].append(
        f"Make the strongest possible case that '{target.subject} does NOT {target.predicate} {target.object}'"
    )

    # Alternative explanations
    challenges["alternative_explanations"].append(
        f"What if {target.subject} {target.predicate} something else entirely?"
    )
    challenges["alternative_explanations"].append(
        f"What if the causation runs in the opposite direction?"
    )

    return challenges


# ── Calibration ───────────────────────────────────────────────────────

def compute_calibration(store):
    """Compute prediction calibration from resolved predictions."""
    resolved = [p for p in store.predictions.values() if p.resolved]
    if not resolved:
        return None

    # Bin by confidence
    bins = {}
    for p in resolved:
        bucket = round(p.confidence.level * 10) / 10  # round to nearest 0.1
        if bucket not in bins:
            bins[bucket] = {"total": 0, "correct": 0}
        bins[bucket]["total"] += 1
        if p.outcome:
            bins[bucket]["correct"] += 1

    calibration = []
    for conf, data in sorted(bins.items()):
        calibration.append({
            "predicted": conf,
            "actual": data["correct"] / data["total"] if data["total"] > 0 else 0,
            "n": data["total"],
        })

    return calibration
