"""Where a stored confidence came from.

A stored confidence is never a calculation: it is an estimate somebody or
something chose. Generated graphs get theirs from the generating model, agents
choose them when they add a node, the owner sets or adopts them, files import
them. Each figure records which, so the UI can say "the model's estimate at
generation" rather than a generic "stored confidence", and the estimate can be
shown beside the calculation methods as what it is.

Figures written before this rule carry no source. For those, the workspace's
own git history says which commit created the node and through which channel,
and whether a later "Set confidence" commit changed it; that is reported as an
inferred source.
"""
from __future__ import annotations

import datetime as dt
import functools
import re
import subprocess

from epist.actor import resolve_actor

KINDS = ("generated", "extracted", "authored", "set", "adopted", "imported")


def stamp(kind: str, *, by: str | None = None, **extra) -> dict:
    """A source record for a figure being written now."""
    src = {"kind": kind, "by": by or resolve_actor(),
           "at": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")}
    src.update({k: v for k, v in extra.items() if v is not None})
    return src


def sourced(level: float, kind: str, **extra):
    from epist.model import Confidence
    return Confidence(float(level), source=stamp(kind, **extra))


def label(src: dict | None) -> str:
    """Plain words for a source, for the UI and summaries."""
    if not src:
        return "Stored estimate (source not recorded)"
    kind, by = src.get("kind"), src.get("by") or "unattributed"
    if by == "unattributed":
        who, by_text = "an unrecorded channel's", "a channel not recorded before attribution"
    else:
        who = "your" if _is_owner(by) else ("an agent's" if by.startswith("agent:") else f"{by}'s")
        by_text = "you" if _is_owner(by) else by
    model = f" ({src['model']})" if src.get("model") else ""
    inferred = " — from history" if src.get("inferred") else ""
    if kind == "generated":
        return f"Model's estimate at generation{model}{inferred}"
    if kind == "extracted":
        return f"Model's estimate when extracting from a source{model}{inferred}"
    if kind == "authored":
        tag = "" if by == "unattributed" else f" ({by})"
        return f"{who[0].upper() + who[1:]} estimate when adding it{tag}{inferred}"
    if kind == "set":
        return f"Set by {by_text}{inferred}"
    if kind == "adopted":
        m = (src.get("method") or "a calculation method").replace("_", " ")
        return f"Adopted from {m} by {by_text}{inferred}"
    if kind == "imported":
        return f"Imported by {by_text}{inferred}"
    return f"Stored estimate ({kind}){inferred}"


def short_label(src: dict | None) -> str:
    """The estimate's name as a fifth method row."""
    if not src:
        return "Stored estimate"
    kind, by = src.get("kind"), src.get("by") or ""
    if kind in ("generated", "extracted"):
        return "Model's estimate"
    if kind == "adopted":
        return "Adopted estimate"
    if kind == "imported":
        return "Imported estimate"
    if _is_owner(by):
        return "Your estimate"
    if by.startswith("agent:"):
        return "Agent's estimate"
    return "Stored estimate"


def _is_owner(actor: str) -> bool:
    return actor == "owner" or actor.startswith("owner:")


# ── inference from history, for figures written before sources were recorded ──

def _git(home, *args) -> str:
    r = subprocess.run(["git", "-C", str(home), *args], capture_output=True, text=True)
    return r.stdout if r.returncode == 0 else ""


# Commits made before channels were attributed carry the old git identity, not
# a channel: report them as unattributed rather than as a person.
_PRE_ATTRIBUTION = {"JoshAutomates"}
_RS, _US = "\x1e", "\x1f"


def _actor_of(author: str, body: str) -> str:
    trailer = next((ln[len("Actor: "):].strip() for ln in body.splitlines()
                    if ln.startswith("Actor: ")), None)
    a = trailer or author
    return "unattributed" if a in _PRE_ATTRIBUTION else a


@functools.lru_cache(maxsize=256)
def _history(home: str, head: str) -> dict:
    """One pass over a workspace's history (cached per HEAD): the commit that
    first added each claim/argument id, and every "Set confidence" commit."""
    first = {}
    for filename in ("claims.json", "arguments.json"):
        out = _git(home, "log", "-p", "--reverse",
                   f"--format={_RS}%H%x00%an%x00%s%x00%b{_US}", "--", filename)
        for chunk in out.split(_RS)[1:]:
            header, _, diff = chunk.partition(_US)
            h, author, subject, body = (header.split("\x00") + ["", "", "", ""])[:4]
            info = {"commit": h[:12], "actor": _actor_of(author, body), "subject": subject}
            for m in re.finditer(r'^\+\s*"id":\s*"([^"]+)"', diff, re.M):
                first.setdefault(m.group(1), info)
    sets = []
    out = _git(home, "log", "--reverse", f"--format={_RS}%H%x00%an%x00%s%x00%b",
               "--grep", "Set confidence")
    for chunk in out.split(_RS)[1:]:
        h, author, subject, body = (chunk.split("\x00") + ["", "", "", ""])[:4]
        sets.append({"commit": h[:12], "actor": _actor_of(author, body), "subject": subject.rstrip()})
    return {"first": first, "sets": sets}


def _infer(home: str, head: str, oid: str, triple40: str) -> dict | None:
    hist = _history(home, head)
    info = hist["first"].get(oid)
    if info is None:
        return None
    subject, by = info["subject"], info["actor"]
    if subject.startswith(("[generate]", "[enhance]", "[merge]", "[synthesize]")):
        src = {"kind": "generated", "by": by}
    elif "Import" in subject:
        src = {"kind": "imported", "by": by}
    elif "proposal" in subject.lower() or "ingest" in subject.lower():
        src = {"kind": "extracted", "by": by}
    else:
        src = {"kind": "authored", "by": by}
    src.update({"inferred": True, "commit": info["commit"]})
    if triple40:
        # The last "Set confidence a -> b: <triple[:40]>" commit, if any, set it.
        for s in reversed(hist["sets"]):
            if s["subject"].endswith(triple40.rstrip()):
                return {"kind": "set", "by": s["actor"], "inferred": True, "commit": s["commit"]}
    return src


def source_of(store, obj) -> dict | None:
    """The recorded source, or one inferred from the workspace's history."""
    conf = getattr(obj, "confidence", None)
    src = getattr(conf, "source", None)
    if src:
        return src
    if not (hasattr(store, "is_git_repo") and store.is_git_repo()):
        return None
    head = getattr(store, "_source_head", None)
    if head is None:   # once per loaded store, not once per claim
        head = _git(store.home, "rev-parse", "HEAD").strip()
        try:
            store._source_head = head
        except AttributeError:
            pass
    # "Set confidence" commits end with the claim's triple, cut at 40 characters.
    triple = (f"{obj.subject} {obj.predicate} {obj.object}" if hasattr(obj, "subject") else "")
    src = _infer(str(store.home), head, obj.id, triple[:40])
    if src and src.get("kind") == "set":
        # The web app's Adopt wrote "[NN%] adopted derived confidence…" into the notes.
        mark = f"[{obj.confidence.level:.0%}] adopted derived confidence"
        if mark in (getattr(obj, "notes", "") or ""):
            src = dict(src, kind="adopted")
    return dict(src) if src else None


def describe(store, obj) -> dict:
    src = source_of(store, obj)
    return {"source": src, "label": label(src), "short_label": short_label(src)}
