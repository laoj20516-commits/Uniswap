#!/usr/bin/env python3
"""Build Full-Integrated ZIP + SHA-256 (F12)."""
from __future__ import annotations

import hashlib
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
# Prefer BYPASS_LAB_DIST when the repo drive is out of space (F01 full trees are large).
DIST = Path(__import__("os").environ.get("BYPASS_LAB_DIST") or (ROOT / "dist"))
EXCLUDE_DIRS = {
    "node_modules",
    "__pycache__",
    ".git",
    "dist",
    ".venv",
    "gomod",
    "gocache",
    "pkg",
    "pw-browsers",
}
# Archives and their digests are release outputs, never inputs (prevents a ZIP nesting its predecessor).
EXCLUDE_SUFFIX = {".pyc", ".sqlite", ".zip", ".sha256"}
# Extensionless Linux smoke binaries under evidence are included as build evidence.


def include(path: Path) -> bool:
    rel = path.relative_to(ROOT)
    if any(part in EXCLUDE_DIRS for part in rel.parts):
        return False
    if path.suffix in EXCLUDE_SUFFIX:
        return False
    # Old pin-only LICENSE stubs at upstream/*.LICENSE (trees keep their own LICENSE).
    if len(rel.parts) == 2 and rel.parts[0] == "upstream" and rel.name.endswith(".LICENSE"):
        return False
    return True


def main() -> int:
    DIST.mkdir(exist_ok=True)
    zip_path = DIST / "SyncNode-Bypass-Security-Lab-Full-Integrated.zip"
    with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for path in ROOT.rglob("*"):
            if not path.is_file() or not include(path):
                continue
            if path.resolve() == zip_path.resolve():
                continue
            zf.write(
                path,
                arcname=str(Path("SyncNode-Bypass-Security-Lab-Full-Integrated") / path.relative_to(ROOT)),
            )
    digest = hashlib.sha256(zip_path.read_bytes()).hexdigest()
    sha_path = DIST / "SyncNode-Bypass-Security-Lab-Full-Integrated.sha256"
    sha_path.write_text(f"{digest}  {zip_path.name}\n", encoding="utf-8")
    # also place copies at package root for delivery checklist
    (ROOT / "SyncNode-Bypass-Security-Lab-Full-Integrated.sha256").write_text(
        f"{digest}  SyncNode-Bypass-Security-Lab-Full-Integrated.zip\n", encoding="utf-8"
    )
    print(zip_path)
    print(digest)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
