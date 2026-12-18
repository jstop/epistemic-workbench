"""Answering an objection is free; signing off on the answer is the owner's.

Any channel may answer (or withdraw) a defeater, and in the WORKING view the
answer counts at once: an agent can follow its own line of argument without
waiting on anyone. What the answer does not do is reach outside the workspace
unreviewed. The REVIEWED view treats every answer or withdrawal that no owner
channel has signed off on as still active, and it is the view that publishing
reads:

- `epist verify-thesis` (a library belief's anchor) re-runs the argument in the
  reviewed view, so an agent's later answers cannot quietly hold up a belief;
- publishing to Braid is refused while anything is awaiting review.

Review is batched: the owner accepts or rejects the pending answers at the
publishing step, from the web app or a terminal, never one by one as they are
written. This mirrors the library's rule that an agent's belief is capped until
the owner stands behind it.
"""
from __future__ import annotations

import copy

from epist.actor import OWNER, resolve_actor
from epist.model import DefeaterStatus

# Statuses that stop a defeater from defeating. Concession is not here: it keeps
# the defeater binding, so an agent conceding can only make the case weaker.
RELEASING = (DefeaterStatus.ANSWERED, DefeaterStatus.WITHDRAWN)


class ReviewRefused(PermissionError):
    """Raised when a non-owner channel tries to review."""


def is_owner(actor: str | None) -> bool:
    a = actor or ""
    return a == OWNER or a.startswith(OWNER + ":")


def set_status(defeater, status: DefeaterStatus, response: str | None = None,
               actor: str | None = None) -> None:
    """The one way a defeater's status changes. Records who changed it; an owner
    channel's own answer is reviewed by the act of giving it."""
    actor = actor or resolve_actor()
    defeater.status = status
    if response is not None:
        defeater.response = response
    if status == DefeaterStatus.ACTIVE:
        defeater.answered_by = None
        defeater.reviewed_by = None
        return
    defeater.answered_by = actor
    defeater.reviewed_by = actor if is_owner(actor) else None


def needs_review(defeater) -> bool:
    return defeater.status in RELEASING and not defeater.reviewed_by


def pending(store) -> list[dict]:
    """Every answer or withdrawal no owner channel has signed off on."""
    out = []
    for aid, arg in store.arguments.items():
        for i, d in enumerate(arg.defeaters):
            if needs_review(d):
                out.append({
                    "argument_id": aid,
                    "argument_label": arg.label,
                    "conclusion": arg.conclusion,
                    "index": i,
                    "type": d.type.value,
                    "status": d.status.value,
                    "description": d.description,
                    "response": d.response,
                    "answered_by": d.answered_by or "unattributed",
                })
    return out


def reviewed_view(store):
    """A read-only copy of the store in which unreviewed answers and withdrawals
    are active again. Run the ordinary engine over it; never save it."""
    if not any(needs_review(d) for a in store.arguments.values() for d in a.defeaters):
        return store
    view = copy.copy(store)
    view.arguments = copy.deepcopy(store.arguments)
    for arg in view.arguments.values():
        for d in arg.defeaters:
            if needs_review(d):
                d.status = DefeaterStatus.ACTIVE

    def _no_save(*a, **k):
        raise RuntimeError("the reviewed view is read-only")
    view.save = _no_save
    view.git_commit = _no_save
    return view


def review(store, decisions: list[dict], actor: str | None = None) -> dict:
    """Apply the owner's decisions: each {argument_id, index, accept: bool}.

    accept → the answer stands, signed by this channel.
    reject → the defeater is active again; the rejected response stays on it so
             whoever answers next can see what was tried.
    Only an owner channel may review. The caller saves and commits."""
    actor = actor or resolve_actor()
    if not is_owner(actor):
        raise ReviewRefused(f"{actor} cannot review answers; only the owner's channels can")
    accepted, rejected, skipped = 0, 0, []
    for dec in decisions:
        arg = store.arguments.get(dec.get("argument_id", ""))
        idx = dec.get("index")
        if arg is None or not isinstance(idx, int) or not (0 <= idx < len(arg.defeaters)):
            skipped.append({**dec, "reason": "not found"})
            continue
        d = arg.defeaters[idx]
        if not needs_review(d):
            skipped.append({**dec, "reason": "not awaiting review"})
            continue
        if dec.get("accept"):
            d.reviewed_by = actor
            accepted += 1
        else:
            d.status = DefeaterStatus.ACTIVE
            d.answered_by = None
            d.reviewed_by = None
            if d.response:
                d.response = f"[rejected by {actor}] {d.response}"
            rejected += 1
    return {"accepted": accepted, "rejected": rejected, "skipped": skipped}
