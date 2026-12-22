"""F03 bridge: run the upstream @simplewebauthn/server verification suite.

There is no Python-side fallback verifier: if Node or the upstream package is
missing, F03 reports failure instead of substituting a weaker check.
"""
from __future__ import annotations

import json
import shutil
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "web"
SUITE = "webauthn-lab.mjs"


def node_binary() -> str | None:
    # On WSL, Windows node.exe is reachable through interop; evidence records which ran.
    return shutil.which("node") or shutil.which("node.exe")


def run_webauthn_suite() -> dict:
    node = node_binary()
    if node is None:
        return {"ok": False, "error": "NODE_NOT_FOUND"}
    if not (WEB / "node_modules" / "@simplewebauthn" / "server").is_dir():
        return {"ok": False, "error": "SIMPLEWEBAUTHN_NOT_INSTALLED"}
    # Relative script path + cwd keeps the call valid for WSL interop path translation.
    # Node emits UTF-8; the Windows default code page (GBK here) cannot decode it.
    proc = subprocess.run(
        [node, SUITE], cwd=str(WEB), capture_output=True, encoding="utf-8", errors="replace", check=False
    )
    try:
        result = json.loads(proc.stdout)
    except (json.JSONDecodeError, TypeError):
        return {"ok": False, "error": "SUITE_OUTPUT_INVALID", "stderr": proc.stderr[:400], "node": node}
    result["node"] = node
    result["exitCode"] = proc.returncode
    result["ok"] = result.get("ok") is True and proc.returncode == 0
    return result
