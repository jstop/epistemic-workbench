"""Compile reviewed teaching overlays into three bounded, read-only projections.

Learning hypotheses and probes belong to a private edition, never to the
workspace's assertion log. A practice response need not leave the browser.
"""
import json
from pathlib import Path

from . import lesson, study


def _fields(record, *keys):
    return lesson._fields(record, *keys)


def _case(step):
    if ("evidence" in step) == ("position" in step):
        raise ValueError("Select either a recorded source or an argument excerpt")
    result = _fields(step, "claim", "heading", "explanation", "scope", "section", "hash")
    result["requires"] = list(step.get("requires", []))
    if "evidence" in step:
        e = step["evidence"]
        source = _fields(e, "url", "quote", "node", "evidence_id")
        if not source["url"].startswith(("https://", "http://")):
            raise ValueError("Unexpected source URL")
        result["evidence"] = source
    else:
        # Quoting an argument and its defeater must never promote either to
        # a registered piece of evidence.
        result["position"] = _fields(step["position"], "text", "reference", "status")
    return result


def sequence(rows):
    """One common set, distinct prediction signatures. Report unresolved pairs.

    If exact separation fails, keep one representative per distinct column
    and solve the smaller problem. Equivalent models remain equivalent.
    """
    if not rows or not 2 <= len(rows[0]) <= 12 or len(rows) > 16 or any(
            len(row) != len(rows[0]) for row in rows):
        raise ValueError("Expected a small rectangular prediction table")
    groups = {}
    for i, signature in enumerate(zip(*rows)):
        groups.setdefault(signature, []).append(i)
    representatives = [g[0] for g in groups.values()]
    if len(representatives) == 1:
        raise ValueError("No supplied case makes a distinction. Review the alternatives.")
    selected = lesson.contrast_set([[row[i] for i in representatives] for row in rows])
    return selected, [g for g in groups.values() if len(g) > 1]


def seal(item):
    """Pin the entire private authoring input, including the offline rubric."""
    if "edition" in item:
        raise ValueError("Expected an unsealed overlay")
    return dict(item, edition=study.edition_id(item))


def project(item):
    edition = item["edition"]
    if edition != study.edition_id({k: v for k, v in item.items() if k != "edition"}):
        raise ValueError("Practice edition changed. Recheck the material.")
    src = item["reading"]
    reading = _fields(src, "title", "topic", "intro", "crux", "basis", "alternative", "open", "edition")
    reading["editor"] = lesson._text(src, "editor") if src.get("editor") else None
    steps = [_case(s) for s in src["steps"]]
    if type(item.get("uses_guide")) is not bool or any(
            ("evidence" in step) != item["uses_guide"] for step in steps):
        raise ValueError("Recorded sources require the pinned guide")
    seen = set()
    for step in steps:
        if step["claim"] in seen or not set(step["requires"]) <= seen:
            raise ValueError("Check the teaching order")
        seen.add(step["claim"])
    columns = list(src["compare"])
    if len(columns) != len(set(columns)) or not set(columns) <= seen:
        raise ValueError("Unknown or repeated comparison")
    rows = [dict(**_fields(row, "label", "facts"),
                 cells=[_fields(cell, "result", "why") for cell in row["cells"]])
            for row in src["cases"]]
    if any(len(row["cells"]) != len(columns) for row in rows):
        raise ValueError("Missing practice outcome")
    matrix = [[cell["result"] for cell in row["cells"]] for row in rows]
    indices, ties = sequence(matrix)
    # A selected case must make sense by itself, even in a reordered set.
    start = _fields(item, "question", "situation", "prediction")
    start.update(edition=edition, topic=reading["topic"],
                 probes=[_fields(rows[i], "label", "facts") for i in indices],
                 choices=sorted({value for row in matrix for value in row}),
                 available=len(rows), alternatives=len(columns), ties=ties)
    focus = item.get("focus")
    if focus is not None and focus not in columns:
        raise ValueError("Unknown comparison focus")
    history = _fields(item["history"], "kind", "before", "turn", "limit", "reference",
                      "candidate", "reviewed_by")
    reading.update(steps=steps, cases=rows, contrast=[] if ties else indices, compare=columns)
    explanation = dict(reading=reading, focus=focus, selected=indices, history=history,
                       **_fields(item, "teaching_note", "teach"))
    transfer = _fields(item["transfer"], "prompt")
    lesson._text(item["transfer"], "rubric")
    if transfer["prompt"] in {row["facts"] for row in rows}:
        raise ValueError("Use a new situation for transfer")
    return start, explanation, transfer


def load_pack(path, reading):
    items = json.loads(Path(path).read_text())
    result = {}
    for item in items:
        if item.get("uses_guide") and item["reading"] != reading:
            raise ValueError("The practice guide differs from the pinned reader")
        entry = project(item)
        if item["edition"] in result:
            raise ValueError("Duplicate practice edition")
        result[item["edition"]] = entry
    if not result:
        raise ValueError("No practice material")
    return result
