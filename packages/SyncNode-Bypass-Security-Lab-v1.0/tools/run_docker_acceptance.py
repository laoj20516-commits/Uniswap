#!/usr/bin/env python3
"""F10 Docker acceptance: build isolated image, run network-less container, save verdict."""
from __future__ import annotations

import json
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "evidence" / "docker"
COMPOSE = ["docker", "compose", "-f", str(ROOT / "compose.yaml")]


def run(cmd: list[str], **kwargs) -> subprocess.CompletedProcess:
    print("+", " ".join(cmd), flush=True)
    return subprocess.run(cmd, cwd=str(ROOT), text=True, encoding="utf-8", errors="replace", **kwargs)


def main() -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    build = run(COMPOSE + ["build", "--pull=false"], capture_output=True)
    (OUT / f"{stamp}-build.log").write_text(build.stdout + "\n" + build.stderr, encoding="utf-8")
    if build.returncode != 0:
        verdict = {"ok": False, "stage": "build", "log": f"{stamp}-build.log"}
        (OUT / "verdict.json").write_text(json.dumps(verdict, indent=2), encoding="utf-8")
        print(build.stderr[-2000:])
        return 1

    # Capture acceptance JSON from the isolated container.
    result = run(
        COMPOSE + ["run", "--rm", "--no-deps", "bypass-lab"],
        capture_output=True,
    )
    (OUT / f"{stamp}-run.log").write_text(result.stdout + "\n" + result.stderr, encoding="utf-8")
    summary = None
    for line in reversed(result.stdout.splitlines()):
        line = line.strip()
        if line.startswith("{") and '"gates"' in line:
            # multi-line JSON printed at end — recover from last '{'
            break
    # Prefer the trailing pretty-printed JSON block
    start = result.stdout.rfind("{\n  \"unit\"")
    if start < 0:
        start = result.stdout.rfind('{"unit"')
    if start >= 0:
        try:
            summary = json.loads(result.stdout[start:])
        except json.JSONDecodeError:
            summary = None

    inspect = run(
        ["docker", "image", "inspect", "syncnode-bypass-security-lab-v10-bypass-lab"],
        capture_output=True,
    )
    image_id = None
    if inspect.returncode == 0:
        try:
            image_id = json.loads(inspect.stdout)[0]["Id"]
        except (json.JSONDecodeError, KeyError, IndexError):
            image_id = None

    ok = result.returncode == 0 and bool(summary) and summary.get("unit", {}).get("ok") and all(
        summary.get("gates", {}).values()
    )
    verdict = {
        "ok": ok,
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "compose": "compose.yaml",
        "constraints": {
            "network_mode": "none",
            "read_only": True,
            "user": "65534:65534",
            "tmpfs": ["/tmp"],
        },
        "dockerRootHint": {
            "windowsDataDir": r"D:\DockerDesktopData",
            "engineRoot": "/var/lib/docker",
            "note": "Windows path is Docker Desktop's host data root (WSL2 VHD); containers see Linux /var/lib/docker.",
        },
        "imageId": image_id,
        "exitCode": result.returncode,
        "summary": summary,
        "logs": {"build": f"{stamp}-build.log", "run": f"{stamp}-run.log"},
    }
    (OUT / "verdict.json").write_text(json.dumps(verdict, indent=2), encoding="utf-8")
    (OUT / f"{stamp}-verdict.json").write_text(json.dumps(verdict, indent=2), encoding="utf-8")
    print(json.dumps({"ok": ok, "exitCode": result.returncode, "summary": summary}, indent=2))
    if not ok:
        print(result.stderr[-1500:] or result.stdout[-1500:])
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
