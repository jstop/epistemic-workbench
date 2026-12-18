"""Replay verified peer actions over a frozen reader projection.

The log authenticates each actor and receipt before calling apply(). Peer
acceptance changes only the explanation and its worked examples in this view.
The graph's claim hash, source passages and owner review stay untouched.
"""
from copy import deepcopy

from .lesson import contrast_set
from .study import edition_id


def _fields(record, *names):
    if not isinstance(record, dict) or set(record) != set(names):
        raise ValueError("Missing or unexpected fields")


def _text(value):
    if not isinstance(value, str) or not value.strip() or len(value) > 4000:
        raise ValueError("Expected 1–4000 characters of text")
    # Reject unpaired surrogates in JSON escapes before recording an event
    # that cannot be returned in a UTF-8 response.
    value.encode("utf-8")
    return value


class Review:
    def __init__(self, reading):
        self._reading = deepcopy(reading)
        self._steps = {step["claim"]: step for step in self._reading["steps"]}
        self._columns = {claim: i for i, claim in enumerate(reading["compare"])}
        self._threads = {}
        self._receipts = set()
        for claim in self._steps:
            self._stamp(claim, None)

    def view(self):
        return deepcopy(dict(reading=self._reading, threads=list(self._threads.values())))

    def _cells(self, claim):
        if claim not in self._columns:
            return []
        return [case["cells"][self._columns[claim]] for case in self._reading["cases"]]

    def _stamp(self, claim, receipt):
        step = self._steps[claim]
        # Returning to the same words later must not reopen an old proposal.
        step["version"] = edition_id(dict(
            edition=self._reading["edition"], claim=claim, base=step["hash"],
            explanation=step["explanation"], cells=self._cells(claim), receipt=receipt,
        ))

    def _affected(self, claim):
        # lesson.project guarantees prerequisites precede dependents. Show
        # which topics need another look without rewriting their conclusions.
        seen = {claim}
        for key, step in self._steps.items():
            if seen.intersection(step["requires"]):
                seen.add(key)
                yield key

    def apply(self, actor: str, action: dict, receipt: str, at: int):
        _text(actor)
        if _text(receipt) in self._receipts:
            raise ValueError("Duplicate receipt")
        if not isinstance(action, dict):
            raise ValueError("Expected a peer action")
        _text(action.get("reason"))
        if action.get("type") == "challenge":
            self._challenge(actor, action, receipt, at)
        elif action.get("type") == "review":
            self._review(actor, action, receipt, at)
        else:
            raise ValueError("Unknown peer action")
        self._receipts.add(receipt)

    def _challenge(self, actor, action, receipt, at):
        fields = ("type", "claim", "version", "reason", "source", "correction", "cells")
        if "source_claim" in action:
            fields += ("source_claim",)
        _fields(action, *fields)
        claim = _text(action["claim"])
        step = self._steps.get(claim)
        if not step or action["version"] != step["version"]:
            raise ValueError("Unknown claim or stale version")
        # One registered item can appear in several steps with different
        # excerpts. An ID alone is sufficient only when it is unambiguous.
        source = _text(action["source"])
        matches = [s["claim"] for s in self._steps.values() if s["evidence"]["evidence_id"] == source]
        source_claim = action.get("source_claim", matches[0] if len(matches) == 1 else None)
        if source_claim not in matches:
            raise ValueError("Cite one specific source passage from this reading")

        before, cells = self._cells(claim), action["cells"]
        correction = action["correction"]
        if correction != "":
            _text(correction)
            if correction == step["explanation"] and cells == before:
                raise ValueError("The correction makes no change")
        if not isinstance(cells, list) or len(cells) != (len(before) if correction else 0):
            raise ValueError("Include all outcomes for a correction and none for an objection")
        for cell in cells:
            _fields(cell, "result", "why")
            _text(cell["result"])
            _text(cell["why"])

        self._threads[receipt] = dict(
            id=receipt, actor=actor, at=at, claim=claim, version=step["version"],
            reason=action["reason"], source=source, source_claim=source_claim, correction=correction,
            cells=deepcopy(cells), before=step["explanation"], before_cells=before,
            status="pending", review=None, affected=list(self._affected(claim)),
        )

    def _review(self, actor, action, receipt, at):
        _fields(action, "type", "thread", "decision", "reason")
        thread = self._threads.get(_text(action["thread"]))
        if not thread or thread["status"] != "pending":
            raise ValueError("Only pending challenges can be reviewed")
        if actor == thread["actor"]:
            raise ValueError("An independent participant must review this challenge")
        decision = action["decision"]
        if decision == "accept":
            if not thread["correction"]:
                raise ValueError("There is no proposed correction to accept")
            self._accept(thread, receipt)
            thread["status"] = "accepted"
        elif decision == "dispute":
            thread["status"] = "disputed"
        else:
            raise ValueError("Choose accept or dispute")
        thread["review"] = dict(id=receipt, actor=actor, at=at, decision=decision,
                                reason=action["reason"])

    def _accept(self, thread, receipt):
        claim = thread["claim"]
        self._steps[claim]["explanation"] = thread["correction"]
        if claim in self._columns:
            cases = self._reading["cases"]
            for case, cell in zip(cases, thread["cells"], strict=True):
                case["cells"][self._columns[claim]] = cell
            self._reading["contrast"] = contrast_set([
                [cell["result"] for cell in case["cells"]] for case in cases])
        self._stamp(claim, receipt)
        for other in self._threads.values():
            if other is not thread and other["claim"] == claim and other["status"] == "pending":
                other["status"] = "stale"
