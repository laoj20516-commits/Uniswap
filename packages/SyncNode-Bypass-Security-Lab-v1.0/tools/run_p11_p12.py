#!/usr/bin/env python3
"""P11 full R01–R10 + unit/mutation regression; P12 repackage + SHA-256."""
from __future__ import annotations

import json
import os
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PY = sys.executable
EVIDENCE = ROOT / "evidence" / "f01-archive"


def run(cmd: list[str], env: dict | None = None) -> subprocess.CompletedProcess[str]:
    merged = {**os.environ, **(env or {})}
    return subprocess.run(
        cmd,
        cwd=str(ROOT),
        capture_output=True,
        encoding="utf-8",
        errors="replace",
        check=False,
        env=merged,
    )


def main() -> int:
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    report: dict = {"generatedAt": datetime.now(timezone.utc).isoformat(), "P11": {}, "P12": {}}

    # P11-a: unittest + R01–R10 via run_acceptance
    acc = run([PY, str(ROOT / "tools" / "run_acceptance.py")])
    report["P11"]["acceptance_exit"] = acc.returncode
    report["P11"]["acceptance_tail"] = ((acc.stdout or "") + (acc.stderr or ""))[-4000:]
    acc_ok = acc.returncode == 0

    # P11-b: mutation (must catch all mutants)
    mut = run([PY, str(ROOT / "tools" / "mutate.py")])
    report["P11"]["mutation_exit"] = mut.returncode
    report["P11"]["mutation_tail"] = ((mut.stdout or "") + (mut.stderr or ""))[-2000:]
    mut_ok = mut.returncode == 0

    p11_ok = acc_ok and mut_ok
    report["P11"]["ok"] = p11_ok

    # P12: package to roomier volume (C: preferred when E:/D: tight)
    dist = Path(
        os.environ.get("BYPASS_LAB_DIST")
        or r"C:\SyncNode-Bypass-Lab-backup\dist"
    )
    dist.mkdir(parents=True, exist_ok=True)
    pkg = run(
        [PY, str(ROOT / "tools" / "package_release.py")],
        env={"BYPASS_LAB_DIST": str(dist)},
    )
    report["P12"]["package_exit"] = pkg.returncode
    report["P12"]["package_out"] = ((pkg.stdout or "") + (pkg.stderr or "")).strip()
    zip_path = dist / "SyncNode-Bypass-Security-Lab-Full-Integrated.zip"
    sha_path = dist / "SyncNode-Bypass-Security-Lab-Full-Integrated.sha256"
    pkg_ok = pkg.returncode == 0 and zip_path.is_file() and sha_path.is_file()
    digest = sha_path.read_text(encoding="utf-8").split()[0] if sha_path.is_file() else None
    report["P12"]["ok"] = pkg_ok
    report["P12"]["zip"] = str(zip_path)
    report["P12"]["sha256"] = digest
    if zip_path.is_file():
        report["P12"]["bytes"] = zip_path.stat().st_size

    EVIDENCE.mkdir(parents=True, exist_ok=True)
    out = EVIDENCE / f"p11-p12-report-{stamp}.json"
    out.write_text(json.dumps(report, indent=2), encoding="utf-8")
    (EVIDENCE / "p11-p12-report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")

    f01_path = EVIDENCE / "f01-status.json"
    f01 = json.loads(f01_path.read_text(encoding="utf-8")) if f01_path.is_file() else {}
    f01["P11_full_regression"] = "PASS" if p11_ok else "FAIL"
    f01["P12_repackage"] = "PASS" if pkg_ok else "FAIL"
    if digest:
        f01["P12_sha256"] = digest
    f01_path.write_text(json.dumps(f01, indent=2), encoding="utf-8")

    print(json.dumps({"P11": "PASS" if p11_ok else "FAIL", "P12": "PASS" if pkg_ok else "FAIL", "sha256": digest, "zip": str(zip_path)}, indent=2))
    return 0 if p11_ok and pkg_ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
