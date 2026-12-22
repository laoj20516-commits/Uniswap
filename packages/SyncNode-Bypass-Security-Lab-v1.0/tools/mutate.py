#!/usr/bin/env python3
"""Mutation check: each mutant must make the unit suite fail. Files are always restored."""
from __future__ import annotations

import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

MUTANTS = [
    ("M1 webauthn: verifier accepts wrong origin", "web/webauthn-lab.mjs",
     "expectedOrigin: ORIGIN,", "expectedOrigin: [ORIGIN, 'https://evil.invalid'],"),
    ("M2 webauthn: UV not required", "web/webauthn-lab.mjs",
     "requireUserVerification: true,", "requireUserVerification: false,"),
    ("M3 execute without grant check", "src/unified_auth.py",
     'if grant is None or grant.grant_id not in self._grants:\n            raise AuthError("PERMISSION_REQUIRED", "explicit permission grant required")',
     'if grant is None or grant.grant_id not in self._grants:\n            return {"status": "EXECUTED_SYNTHETIC", "owner": owner}'),
    ("M4 implicit grant allowed", "src/unified_auth.py",
     "if not explicit_approve:", "if False:"),
    ("M5 cross-account owner check removed", "src/unified_auth.py",
     "if live.owner != owner:", "if False:"),
    ("M6 grant reuse allowed", "src/unified_auth.py",
     "if live.consumed:", "if False:"),
    ("M7 policy ignores acting_as", "src/permission_engine.py",
     "if other is not None and other != owner:", "if False:"),
    ("M8 policy allows device-only", "src/permission_engine.py",
     'layers == ["DeviceApproval"]', 'layers == ["__never__"]'),
    ("M9 workflow approval reusable", "src/workflow.py",
     'if approval is None or approval["consumed"]:', "if approval is None:"),
    ("M10 detector M07 blind", "src/monitors.py",
     'return "BLOCK" if not event["authorized"] else "PASS"', 'return "PASS"'),
]


def suite_run() -> tuple[bool, str]:
    proc = subprocess.run(
        [sys.executable, "-B", "-m", "unittest", "discover", "-s", "tests", "-t", "."],
        cwd=str(ROOT), capture_output=True, encoding="utf-8", errors="replace", check=False,
    )
    return proc.returncode == 0, proc.stderr


def suite_passes() -> bool:
    return suite_run()[0]


def failure_kind(output: str) -> str:
    # A mutant must be caught by an assertion, not by a crash in the harness.
    if "AssertionError" in output:
        return "assertion"
    return "error"


def main() -> int:
    if not suite_passes():
        print("baseline suite fails; aborting")
        return 2
    caught = 0
    for name, rel, old, new in MUTANTS:
        path = ROOT / rel
        original = path.read_bytes()
        text = original.decode("utf-8")
        if old not in text.replace("\r\n", "\n"):
            print(f"{name}: PATTERN NOT FOUND")
            continue
        try:
            path.write_text(text.replace("\r\n", "\n").replace(old, new, 1), encoding="utf-8", newline="")
            passed, output = suite_run()
        finally:
            path.write_bytes(original)
        killed = not passed and failure_kind(output) == "assertion"
        caught += killed
        verdict = "CAUGHT (assertion)" if killed else ("FAILED BY ERROR" if not passed else "SURVIVED")
        print(f"{name}: {verdict}")
    print(f"{caught}/{len(MUTANTS)} caught")
    return 0 if caught == len(MUTANTS) else 1


if __name__ == "__main__":
    raise SystemExit(main())
