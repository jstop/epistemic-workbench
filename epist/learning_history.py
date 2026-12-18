"""Suggest private editor questions from a graph snapshot or signed peer history.

Only the observed fields and provenance describe the record. Prompts are
generated questions, never claims about why a person changed their mind.
Output may contain private contributions. Keep it out of learner payloads.
"""
import argparse
import json
from pathlib import Path

from . import graph_io, peer_log
from .study import edition_id


_PROMPTS = {
    "defeater": "Which part of the argument does this objection challenge? What would settle it?",
    "revision": "What distinction could explain the revision? Which evidence would favor the earlier version?",
    "correction": "Where would the explanations lead to different judgments? What would test that difference?",
    "objection": "What does the cited passage leave unresolved? What additional evidence would help?",
}


def _candidate(kind, claim, observed, provenance):
    # Bind editorial review to the exact inputs and generated wording.
    item = dict(kind=kind, claim=claim, observed=observed, provenance=provenance,
                prompt=_PROMPTS[kind], review="unreviewed")
    return dict(id=edition_id(item), **item)


def from_peer(bundle, expected_head):
    """Verify the entire chain against an independent receipt before deriving anything.

    A thread's decision describes that proposal, even when a later proposal
    replaced it. The event sequence records chronology, never teaching order.
    """
    state = peer_log.verify(bundle, expected_head)
    seq = {event["id"]: event["seq"] for event in state["history"]}
    candidates = []
    for thread in state["threads"]:
        review = thread["review"] or {}
        correction = thread["correction"]
        changes = []
        if correction:
            for index, (old, new) in enumerate(zip(thread["before_cells"], thread["cells"], strict=True)):
                if old != new:
                    changes.append(dict(index=index, before=old, proposed=new))
        observed = dict(
            status=thread["status"], before=thread["before"], proposed=correction or None,
            reason=thread["reason"], decision_reason=review.get("reason"), changes=changes,
        )
        provenance = dict(
            room=state["room"], mode=bundle["mode"], head=state["head"],
            edition=state["reading"]["edition"], version=thread["version"],
            source=thread["source"], source_claim=thread["source_claim"],
            actor=thread["actor"], receipt=thread["id"], seq=seq[thread["id"]],
            reviewer=review.get("actor"), review_receipt=review.get("id"),
            review_seq=seq.get(review.get("id")),
        )
        kind = "correction" if correction else "objection"
        candidates.append(_candidate(kind, thread["claim"], observed, provenance))
    return candidates


def _text(value):
    if not isinstance(value, str) or not value.strip():
        raise ValueError("Expected a non-empty text field in the graph")
    return value


def _statement(claim):
    text = claim.get("notes") or " ".join(claim.get(k, "") for k in ("subject", "predicate", "object"))
    return _text(text).strip()


def _index(records):
    indexed = {_text(record["id"]): record for record in records}
    if len(indexed) != len(records):
        raise ValueError("Ambiguous graph record ID")
    return indexed


def from_graph(graph):
    """Extract only explicit revision reasons and active argument defeaters.

    A snapshot digest pins an argument and its zero-based defeater index.
    It cannot authenticate authorship or date the underlying decisions.
    """
    if not isinstance(graph, dict) or graph.get("format") != graph_io.FORMAT_VERSION:
        raise ValueError("Expected an epist-graph/v1 export. Signed histories require --head")
    digest = edition_id(graph)
    claims = _index(graph["claims"])
    candidates = []
    for claim, current in claims.items():
        previous = current.get("previous_version")
        reason = (current.get("version_meta") or {}).get("rationale")
        if not previous or not reason or not reason.strip():
            continue
        if previous == claim or previous not in claims:
            raise ValueError("Revision lacks a distinct predecessor in this graph")
        observed = dict(before=_statement(claims[previous]), statement=_statement(current),
                        reason=reason, status=current.get("status"))
        provenance = dict(graph_sha256=digest, previous_version=previous)
        candidates.append(_candidate("revision", claim, observed, provenance))

    for argument, record in _index(graph["arguments"]).items():
        for index, objection in enumerate(record.get("defeaters", [])):
            if objection.get("status", "active") != "active":
                continue
            claim = record["conclusion"]
            if claim not in claims:
                raise ValueError("Active defeater lacks a conclusion in this graph")
            observed = dict(status="active", statement=_statement(claims[claim]),
                            type=_text(objection["type"]), reason=_text(objection["description"]))
            provenance = dict(graph_sha256=digest, argument=argument, index=index,
                              premises=[_text(p) for p in record["premises"]])
            candidates.append(_candidate("defeater", claim, observed, provenance))
    return candidates


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("file", type=Path, help="Private graph export or signed peer history")
    parser.add_argument("--head", help="Separately saved receipt, required for a signed history")
    args = parser.parse_args(argv)
    try:
        data = json.loads(args.file.read_text(encoding="utf-8"))
        items = from_graph(data) if args.head is None else from_peer(data, args.head)
        print(json.dumps(items, indent=2, ensure_ascii=False))
    except (ValueError, OSError, KeyError, TypeError, IndexError, AttributeError, RecursionError) as exc:
        parser.error(f"Cannot derive review candidates ({exc})")


if __name__ == "__main__":
    main()
