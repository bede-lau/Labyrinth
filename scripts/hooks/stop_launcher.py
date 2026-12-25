#!/usr/bin/env python3
"""Entry point for the Claude Code Stop hook.

The real hook is scripts/hooks/stop_verify.sh (bash). This launcher only finds a bash to run it with.
On Windows that is the one that comes with Git, found next to git.exe: a bare `bash` can resolve to another
program in WindowsApps or System32.

stdin (the hook JSON) is forwarded; stdout/stderr come back unchanged.

Exit codes (decision D-003: a gate answers 0 or 2, nothing else):
  0  the gate passed
  2  the gate failed (stop_verify.sh exited 2): the stop is blocked and the failing stages are
     fed back to the agent
The gate itself only ever exits 0 or 2. Anything else means the gate did not run at all: the
shell was not found or could not be started (OSError), bash could not
find the script (127), the run was killed, or this launcher itself raised. That is an
infrastructure failure, not a verdict: the launcher blocks once with 2 and the reason, and
releases with 0 when Claude Code reports `stop_hook_active` (it already blocked once), so a
machine without a working bash cannot trap a session forever (review finding SC-12). A working
gate can never reach that branch.
"""
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
HOOK = "scripts/hooks/stop_verify.sh"


def _bash() -> str:
    if os.name != "nt":
        return "bash"
    git = shutil.which("git")
    for folder in Path(git).resolve().parents if git else ():
        for rel in ("bin/bash.exe", "usr/bin/bash.exe"):
            if (folder / rel).is_file():
                return str(folder / rel)
    raise FileNotFoundError("no bash.exe next to git.exe: install Git for Windows")


def _infrastructure_failure(payload: bytes, reason: str) -> int:
    try:
        already_blocked = bool(json.loads(payload or b"{}").get("stop_hook_active"))
    except Exception:
        already_blocked = False
    sys.stderr.write(f"stop_launcher: the verify gate did not run: {reason}\n")
    if already_blocked:
        sys.stderr.write("stop_launcher: releasing the stop; record the blocker in status.md.\n")
        return 0
    return 2


def main() -> int:
    payload = b""
    cmd = ["bash", HOOK]
    try:
        payload = sys.stdin.buffer.read()  # first: the release below needs it even when no bash is found
        cmd[0] = _bash()
        proc = subprocess.run(cmd, cwd=ROOT, input=payload, check=False)
    except Exception as exc:  # OSError (no shell) or anything else: never Python's own exit 1
        return _infrastructure_failure(payload, f"cannot run {' '.join(cmd)}: {exc!r}")
    if proc.returncode in (0, 2):
        return proc.returncode
    return _infrastructure_failure(payload, f"{' '.join(cmd)} exited {proc.returncode} (the gate only exits 0 or 2)")


if __name__ == "__main__":
    sys.exit(main())
