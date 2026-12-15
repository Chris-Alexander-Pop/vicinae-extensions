#!/usr/bin/env python3
"""One-shot NetworkManager helper. Request JSON on stdin, result JSON on stdout."""

from __future__ import annotations

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import nm_dbus


def reply(payload: dict) -> None:
    sys.stdout.write(json.dumps(payload))
    sys.stdout.write("\n")


def main() -> int:
    try:
        request = json.loads(sys.stdin.read() or "{}")
    except json.JSONDecodeError:
        reply({"ok": False, "error": "Invalid request"})
        return 1

    op = request.get("op")
    try:
        if op == "list":
            reply({"ok": True, "networks": nm_dbus.list_saved()})
        elif op == "load":
            reply({"ok": True, "profile": nm_dbus.load_profile(request["uuid"])})
        elif op == "apply":
            result = nm_dbus.apply_profile(
                request["profile"],
                request.get("secrets") or {},
                request.get("files") or {},
                bool(request.get("activate")),
            )
            reply({"ok": True, **result})
        elif op == "activate":
            nm_dbus.activate(request["uuid"])
            reply({"ok": True})
        elif op == "delete":
            nm_dbus.delete_connection(request["uuid"])
            reply({"ok": True})
        else:
            reply({"ok": False, "error": "Unknown request"})
            return 1
    except Exception as exc:
        message = f"{type(exc).__name__}: {exc}"
        reply({"ok": False, "error": message[:500]})
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
