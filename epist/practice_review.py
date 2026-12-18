"""Check a private practice export against a separately kept receipt.

Replay verifies internal consistency. A browser can generate an entire chain
and receipt, so neither authorship nor independence follows from this check.
"""
import argparse
import hashlib
import json
from pathlib import Path
import re

from .study import edition_id

AXES = ("reconstruction", "assumptions", "evidence", "counterexample", "application")


def _require(ok, reason):
    if not ok:
        raise ValueError(reason)


def _fields(record, *keys):
    _require(isinstance(record, dict) and record.keys() == set(keys), "Unexpected or missing fields")


def _unique(pairs):
    result = dict(pairs)
    _require(len(result) == len(pairs), "Duplicate JSON field")
    return result


def _parse(text):
    result = json.loads(text, object_pairs_hook=_unique)
    # Reject nonfinite numbers and escaped lone surrogates even in nested fields.
    json.dumps(result, allow_nan=False, ensure_ascii=False).encode("utf-8")
    return result


def _transfer(pack, edition):
    _require(isinstance(pack, list), "Expected a private practice pack")
    indexed = {}
    for item in pack:
        _require(isinstance(item, dict), "Invalid pack entry")
        key = edition_id({k: v for k, v in item.items() if k != "edition"})
        _require(item.get("edition") == key and key not in indexed, "Changed or duplicate practice edition")
        indexed[key] = item
    _require(edition in indexed, "Practice edition absent from pack")
    transfer = indexed[edition].get("transfer")
    _require(isinstance(transfer, dict) and all(
        isinstance(transfer.get(k), str) and transfer[k].strip() for k in ("prompt", "rubric")
    ), "Missing private transfer prompt or rubric")
    return transfer


def _events(bundle, head):
    _fields(bundle, "protocol", "events")
    records = bundle["events"]
    _require(bundle["protocol"] == "practice/v1" and isinstance(records, list) and records,
             "Expected a nonempty practice/v1 export")
    events = []
    previous_ms = 0
    for seq, record in enumerate(records, start=1):
        _fields(record, "message", "digest")
        message = record["message"]
        _require(isinstance(message, str), "Expected an exact message string")
        digest = hashlib.sha256(message.encode("utf-8")).hexdigest()
        _require(record["digest"] == digest, "Message digest mismatch")
        event = _parse(message)
        _fields(event, "previous", "seq", "edition", "mode", "kind", "ms", "data")
        if seq == 1:
            edition, mode = event["edition"], event["mode"]
            _require(isinstance(edition, str) and re.fullmatch("[0-9a-f]{64}", edition), "Invalid edition")
            _require(mode in ("A", "B", "C", "D", "E"), "Unknown practice mode")
            previous = edition
        _require(event["edition"] == edition and event["mode"] == mode, "Mixed edition or mode")
        _require(type(event["seq"]) is int and event["seq"] == seq and event["previous"] == previous,
                 "Broken practice event chain")
        _require(type(event["ms"]) is int and event["ms"] >= previous_ms, "Invalid elapsed time")
        _require(isinstance(event["data"], dict), "Expected an event data object")
        events.append(event)
        previous, previous_ms = digest, event["ms"]
    _require(previous == head, "History differs from the saved receipt")

    kinds = [e["kind"] for e in events]
    order = ["start"]
    if mode in ("C", "D"):
        order.append("predict")
    order.append("lesson")
    if mode == "D":
        order += ["adjust"] * kinds.count("adjust")
    if mode == "E":
        order.append("teach")
    order += ["transfer", "answer"] + ["challenge"] * kinds.count("challenge")
    _require(kinds == order, "Incomplete or out-of-order practice phases")
    return events


def _answer(data):
    _fields(data, "response", "reason", "confidence", "help", "skipped", "stance")
    _require(all(isinstance(data[k], str) for k in ("response", "reason", "stance"))
             and all(type(data[k]) is bool for k in ("help", "skipped")), "Invalid answer fields")
    confidence = data["confidence"]
    _require(confidence is None or (type(confidence) is int and 0 <= confidence <= 100),
             "Invalid confidence")
    _require(data["skipped"] or (data["response"].strip() and data["reason"].strip()),
             "Supply a response and explanation or skip the item")
    return data


def _join(packet, grades):
    _fields(grades, *packet)
    for k in packet.keys() - {"review"}:
        _require(type(grades[k]) is type(packet[k]) and grades[k] == packet[k],
                 "Review does not match this receipt and response")
    axes = grades["review"]
    _fields(axes, *AXES)
    for value in axes.values():
        _require(value is None or (type(value) is int and value in (0, 1) and not packet["skipped"]),
                 "Use 0, 1 or null for each axis and leave skipped answers ungraded")
    return axes


def replay(bundle, head, pack, *, blind=False, grades=None):
    """Verify a complete export. Return a minimal blind packet or a descriptive report."""
    _require(not (blind and grades is not None), "Choose either blind export or review import")
    events = _events(bundle, head)
    start = events[0]
    walkthrough = start["data"].get("walkthrough")
    _require(walkthrough is None or type(walkthrough) is bool, "Invalid walkthrough flag")
    _require(not walkthrough or start["mode"] == "B", "Walkthrough leads to guided reading only")
    transfer = _transfer(pack, start["edition"])
    phases = {e["kind"]: e for e in events}
    data = _answer(phases["answer"]["data"])
    skipped = data["skipped"]
    packet = dict(head=head, prompt=transfer["prompt"], rubric=transfer["rubric"],
                  response="" if skipped else data["response"], reason="" if skipped else data["reason"],
                  skipped=skipped, review=dict.fromkeys(AXES))
    if blind:
        return packet
    axes = packet["review"] if grades is None else _join(packet, grades)
    end = phases["answer"]["ms"]
    return dict(head=head, edition=start["edition"], mode=start["mode"], skipped=skipped,
                after_walkthrough=walkthrough,
                help=data["help"], confidence=None if skipped else data["confidence"],
                assistance="skipped" if skipped else ("help_reported" if data["help"] else "no_help_reported"),
                elapsed_ms=end - start["ms"], transfer_ms=end - phases["transfer"]["ms"],
                challenges=sum(e["kind"] == "challenge" for e in events), axes=axes)


def _read(path):
    return _parse(path.read_text(encoding="utf-8"))


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("file", type=Path, help="Private practice/v1 JSON download")
    parser.add_argument("--head", required=True, help="Separately saved final receipt")
    parser.add_argument("--pack", required=True, type=Path, help="Private sealed practice pack")
    action = parser.add_mutually_exclusive_group()
    action.add_argument("--blind", action="store_true", help="Emit a blank review packet")
    action.add_argument("--grades", type=Path, help="Join a completed blind packet")
    args = parser.parse_args(argv)
    try:
        grades = _read(args.grades) if args.grades else None
        _require(not args.grades or isinstance(grades, dict), "Expected a completed review packet")
        result = replay(_read(args.file), args.head, _read(args.pack), blind=args.blind, grades=grades)
    except (OSError, ValueError, TypeError, RecursionError) as exc:
        parser.error(f"Cannot review practice record ({exc})")
    print(json.dumps(result, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
