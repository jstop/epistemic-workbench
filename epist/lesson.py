"""A private guide selects a bounded reading from one exact Workbench graph.

The authoring graph may itself contain marking notes or previous experiments.
Only explicitly selected fields cross into a lesson. The key stays offline.
"""
from itertools import combinations
from urllib.parse import urlsplit

from . import graph_io, library_client, provenance, study


def _text(record, key):
    value = record[key]
    if not isinstance(value, str) or not value.strip():
        raise ValueError(f"Expected text for {key}")
    return value


def _fields(record, *names):
    return {name: _text(record, name) for name in names}


def contrast_set(rows):
    """First minimum set giving each column a unique signature, or none.

    Small authored practice sets only. Ties follow author order. This identifies
    a difference in predictions and makes no inference about a person's beliefs.
    """
    if not rows or len(rows[0]) < 2 or len(rows) > 16 or any(len(r) != len(rows[0]) for r in rows):
        raise ValueError("Use 1–16 examples and at least two alternatives")
    for n in range(1, len(rows) + 1):
        for indices in combinations(range(len(rows)), n):
            signatures = set(zip(*(rows[i] for i in indices)))
            if len(signatures) == len(rows[0]):
                return list(indices)
    return []


def _step(store, entry, seen):
    claim_id, source_id = entry["claim"], entry["source"]
    claim, evidence = store.claims[claim_id], store.evidence[source_id]
    requires = entry.get("requires", [])
    if claim_id in seen or not isinstance(requires, list) or not set(requires) <= seen:
        raise ValueError("Each claim must follow its prerequisites")
    if claim.status in ("retired", "superseded"):
        raise ValueError("The guide cites an inactive claim")
    grounded = any(e.from_id == source_id and e.to == claim_id and e.rel in ("grounds", "supports")
                   for e in store.edges.values())
    supported = any(a.conclusion == claim_id and source_id in a.premises for a in store.arguments.values())
    p = evidence.provenance or {}
    if not (grounded or supported) or not provenance.is_recorded(evidence) or not p.get("evidence_id"):
        raise ValueError("Every step must link to recorded evidence")
    url = urlsplit(_text(p, "url"))
    if url.scheme not in {"http", "https"} or not url.hostname or url.username is not None:
        raise ValueError("Expected an HTTP(S) citation")
    text = (claim.notes or f"{claim.subject} {claim.predicate} {claim.object}").strip()
    seen.add(claim_id)
    return dict(**_fields(entry, "heading", "explanation", "section", "scope"),
                claim=claim_id, hash=library_client.claim_hash(text), requires=requires,
                evidence=dict(**_fields(p, "url", "quote", "evidence_id"), node=source_id))


def questions(guide, phase):
    """Validate private keys but return just the common instrument."""
    output = []
    seen = set()
    for q in guide[phase]:
        key = _text(q, "id")
        _fields(q, "dimension", "rubric")
        choices = q["choices"]
        if (key in seen or not isinstance(choices, list) or len(choices) < 2
                or not all(isinstance(c, str) and c.strip() for c in choices)
                or len(set(choices)) != len(choices) or type(q["correct"]) is not int
                or not 0 <= q["correct"] < len(choices)):
            raise ValueError("Invalid item, choices or marking key")
        seen.add(key)
        output.append(dict(id=key, prompt=_text(q, "prompt"), choices=choices))
    if not output:
        raise ValueError("Missing assessment")
    return output


def project(store, guide):
    if guide["workspace"] != store.home.name or guide["graph_sha256"] != study.edition_id(graph_io.export_graph(store)):
        raise ValueError("Workspace changed. Review and re-pin the lesson before use.")
    seen = set()
    steps = [_step(store, s, seen) for s in guide["steps"]]
    # Trace metadata is optional for offline exports. Never substitute file
    # timestamps or an importer's identity for the source registration.
    logs = {log["source"]: log for log in guide.get("source_log", [])}
    for step in steps:
        evidence = step["evidence"]
        if log := logs.get(evidence["node"]):
            if log["evidence_id"] != evidence["evidence_id"]:
                raise ValueError("Trace does not match the recorded evidence")
            evidence.update(_fields(log, "recorded_at", "actor"))
    columns = guide["compare"]
    if not isinstance(columns, list) or len(set(columns)) != len(columns) or not set(columns) <= seen:
        raise ValueError("Invalid comparison columns")
    cases = []
    for case in guide["cases"]:
        cells = [_fields(case["outcomes"][c], "result", "why") for c in columns]
        cases.append(dict(**_fields(case, "label", "facts"), cells=cells))
    contrast = contrast_set([[c["result"] for c in case["cells"]] for case in cases])
    for phase in ("immediate", "retention"):
        questions(guide, phase)
    return dict(**_fields(guide, "topic", "title", "intro", "crux", "alternative", "open", "basis"),
                editor=_text(guide, "editor") if "editor" in guide else None,
                edition=study.edition_id(guide), steps=steps, compare=columns,
                cases=cases, contrast=contrast)
