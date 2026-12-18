"""Local operator commands for a single private review room."""
import argparse
import json
import os
from pathlib import Path

from . import lesson, paths
from .auth import valid_workspace_name
from .peer_log import Room, ROLES, verify
from .store import Store


def configured_room():
    guide = json.loads(Path(os.environ["EPIST_LESSON"]).read_text())
    name = guide["workspace"]
    if not valid_workspace_name(name):
        raise ValueError("Invalid workspace")
    store = Store(Path(os.environ.get("EPIST_WORKSPACES", paths.WORKSPACES)) / name)
    return Room(Path(os.environ["EPIST_PEER_DB"]), lesson.project(store, guide),
                os.environ.get("EPIST_PEER_MODE", "private"))


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("invite").add_argument("role", choices=ROLES)
    commands.add_parser("revoke").add_argument("actor")
    commands.add_parser("status")
    replay = commands.add_parser("verify")
    replay.add_argument("bundle", type=Path)
    replay.add_argument("--head", required=True, help="Independent receipt saved at export")
    args = parser.parse_args(argv)
    try:
        if args.command == "verify":
            record = json.loads(args.bundle.read_text(encoding="utf-8"))
            view = verify(record, args.head)
            print(json.dumps(view, indent=2, ensure_ascii=False))
            return
        room = configured_room()
        if args.command == "invite":
            print(room.invite(args.role))
            return
        if args.command == "revoke":
            room.revoke(args.actor)
        state = room.inspect()
        print(json.dumps({k: state[k] for k in ("room", "head", "members")}, indent=2))
    except (KeyError, ValueError, TypeError, OSError, IndexError, AttributeError, RecursionError) as exc:
        parser.error(f"Cannot process the room or verify its history ({exc})")


if __name__ == "__main__":
    main()
