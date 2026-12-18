"""Offline, descriptive summaries of epist.study exports. No result is a learning claim.

Run with --template on a blind export. Reviewers enter 1 for a demonstrated
criterion, 0 for a failed one, or leave null if unassessed. Each item grades
the reason against its rubric. Also judge the explanation of the decisive
reasoning, the identification of controlling evidence and the recognition
of assumptions across the submission. Grade a challenge separately for a
specific, supported objection and an actionable correction.

Run on the full export with --grades to join the reviews. Time to justified
understanding is a proxy: elapsed time to a complete submission with every
choice correct and every reason and overall criterion passed. No imputation.
"""
import argparse
from collections import Counter, defaultdict
import json
from pathlib import Path
from statistics import median

from epist.study import metrics

KEY = ("edition", "actor", "phase")
CRITERIA = ("explanation", "evidence", "assumptions")


def _key(row):
    return tuple(row[k] for k in KEY)


def _template(row):
    form = {k: row[k] for k in KEY}
    form["items"] = {i["id"]: None for i in row["items"] if not i["missing"]}
    if form["items"]:
        form.update(dict.fromkeys(CRITERIA))
    if row.get("challenge"):
        form["challenge"] = None
    return form


def _checked_grades(rows, grades):
    checked = {}
    for grade in grades:
        key = _key(grade)
        if key in checked or key not in rows or not rows[key]["submitted"]:
            raise ValueError("Duplicate grade or no matching submission")
        form = _template(rows[key])
        items = grade.get("items", {})
        if (not grade.keys() <= form.keys() or not isinstance(items, dict)
                or not items.keys() <= form["items"].keys()):
            raise ValueError("Unexpected grade field or score for a missing response")
        scores = [grade.get(c) for c in (*CRITERIA, "challenge")] + list(items.values())
        if any(v is not None and (type(v) is not int or v not in (0, 1)) for v in scores):
            raise ValueError("Grades must be 0, 1 or null")
        checked[key] = grade
    return checked


def _median(values):
    observed = [v for v in values if v is not None]
    return dict(n=len(observed), median=median(observed) if observed else None)


def _scores(values):
    observed = [v for v in values if v is not None]
    return dict(graded=len(observed), passed=sum(observed))


def _questions(items):
    return dict(**metrics(items),
                confident_answers=sum(i.get("confidence", 0) >= 80 for i in items),
                reasoning=_scores(i["grade"] for i in items))


def _phase(rows, grades):
    submitted = [r for r in rows if r["submitted"]]
    reviewed = [grades.get(_key(r), {}) for r in submitted]
    items, times = [], []
    complete = assessed = 0
    for row, grade in zip(submitted, reviewed):
        responses = [dict(i, grade=grade.get("items", {}).get(i["id"])) for i in row["items"]]
        items.extend(responses)
        if not responses or any(i["missing"] for i in responses):
            continue
        complete += 1
        marks = [i["grade"] for i in responses] + [grade.get(c) for c in CRITERIA]
        if None in marks:
            continue
        assessed += 1
        if all(marks) and all(i["correct"] for i in responses):
            times.append(row.get("elapsed_ms"))
    return dict(
        started=len(rows), submitted=len(submitted), not_submitted=len(rows) - len(submitted),
        complete=complete, questions=_questions(items),
        dimensions={d: _questions([i for i in items if i["dimension"] == d])
                    for d in sorted({i["dimension"] for i in items})},
        criteria={c: _scores(g.get(c) for g in reviewed) for c in CRITERIA},
        challenge=dict(submitted=sum(r["challenged"] for r in submitted),
                       **_scores(g.get("challenge") for g in reviewed)),
        justified=dict(assessed=assessed, met=len(times), elapsed_ms=_median(times)),
        elapsed_ms=_median(r.get("elapsed_ms") for r in submitted),
        help_requested=sum(r["effort"]["help"] for r in submitted),
        **{k: _median(r["effort"][k] for r in submitted)
           for k in ("reading_ms", "answer_ms", "actions")},
    )


def summarize(observations, grades=()):
    """Count each session once per phase. Keep every assignment in its original group."""
    rows = {}
    groups = defaultdict(lambda: {"immediate": [], "retention": []})
    for row in observations:
        if _key(row) in rows:
            raise ValueError("Duplicate observation")
        rows[_key(row)] = row
        group = row["edition"], row["kind"], row["condition"]
        groups[group][row["phase"]].append(row)
    checked = _checked_grades(rows, grades)
    results = []
    for (edition, kind, condition), phases in sorted(groups.items()):
        starts, returns = phases["immediate"], phases["retention"]
        eligible = {r["actor"] for r in starts if r["submitted"]}
        if any(r["actor"] not in eligible for r in returns):
            raise ValueError("Return lacks a matching immediate submission in the same group")
        retention = _phase(returns, checked)
        # Includes those still inside the waiting period. This is not a dropout count.
        retention["no_return_observed"] = len(eligible) - len(returns)
        retention["delay_seconds"] = _median(r.get("delay_seconds") for r in returns)
        results.append(dict(edition=edition, kind=kind, condition=condition,
                            assigned=len(starts), familiarity=Counter(r["familiarity"] for r in starts),
                            immediate=_phase(starts, checked), retention=retention))
    return results


def _read(path):
    with path.open(encoding="utf-8") as stream:
        return [json.loads(line) for line in stream if line.strip()]


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("observations", type=Path, help="JSONL export from python -m epist.study")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--template", action="store_true", help="Print blank grades from a blind export")
    mode.add_argument("--grades", type=Path, help="Reviewed JSONL to join with the full export")
    args = parser.parse_args(argv)
    try:
        rows = _read(args.observations)
        if args.template:
            if any("condition" in r for r in rows):
                parser.error("--template requires the --blind export")
            for row in rows:
                if row["submitted"]:
                    print(json.dumps(_template(row)))
        else:
            print(json.dumps(summarize(rows, _read(args.grades) if args.grades else ()), indent=2))
    except (OSError, ValueError, KeyError, TypeError) as exc:
        parser.error(f"Invalid export or grades ({exc})")


if __name__ == "__main__":
    main()
