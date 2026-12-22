"""Canonical JSON digests for evidence chains."""
from __future__ import annotations

import hashlib
import json
from typing import Any


def canonical(record: Any) -> bytes:
    return json.dumps(record, sort_keys=True, separators=(",", ":"), allow_nan=False).encode("utf-8")


def sha256(record: Any) -> str:
    return hashlib.sha256(canonical(record)).hexdigest()


def file_sha256(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()
