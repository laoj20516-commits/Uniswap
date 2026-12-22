"""R01–R10 synthetic observations (adapted from Defensive Lab v2.2 semantics)."""
from __future__ import annotations

import hashlib

from .digest import sha256


MARKER = "LAB_CANARY_NOT_A_SECRET"
POLICY = "default-src 'none'; script-src 'self'; object-src 'none'; base-uri 'none'"


def sri(data: bytes) -> str:
    import base64

    return "sha256-" + base64.b64encode(hashlib.sha256(data).digest()).decode()


def runtime(suspicious: bool, run: str):
    return {"elapsed_seconds": 3 if suspicious else 1, "user_interaction": False}


def storage(suspicious: bool, run: str):
    return {"location": "isolated_fixture", "exposed": suspicious}


def script(suspicious: bool, run: str):
    text = "/* inert fixture */"
    return {
        "origin": "local-fixture.invalid",
        "csp": POLICY,
        "script": text,
        "integrity": "" if suspicious else sri(text.encode()),
    }


def permission(suspicious: bool, run: str):
    return {"permission": "fixture_camera", "state": "unexpected" if suspicious else "expected"}


def wallet(suspicious: bool, run: str):
    return {
        "simulated": True,
        "state": "TRANSACTION_PENDING",
        "approved": not suspicious,
        "fixture_transfer_accepted": not suspicious,
    }


def privacy(suspicious: bool, run: str):
    return {"destination": "fixture_log", "log": MARKER if suspicious else "[REDACTED]"}


def keystore(suspicious: bool, run: str):
    return {"authorized": not suspicious}


def canary(suspicious: bool, run: str):
    return {"scope": "fixture_only", "public": MARKER if suspicious else ""}


def isolation(suspicious: bool, run: str):
    return {"scope": "fixture_only", "boundary": "crossed" if suspicious else "intact"}


def correlation(suspicious: bool, run: str):
    parent = {"type": "synthetic_parent", "run": run}
    return {
        "parent": parent,
        "parent_run": run,
        "run": run,
        "parent_sha256": "0" * 64 if suspicious else sha256(parent),
    }


EXPERIMENTS = {
    "R01": ("M01", runtime),
    "R02": ("M02", storage),
    "R03": ("M03", script),
    "R04": ("M04", permission),
    "R05": ("M05", wallet),
    "R06": ("M06", privacy),
    "R07": ("M07", keystore),
    "R08": ("M08", canary),
    "R09": ("M09", isolation),
    "R10": ("M10", correlation),
}


def observation(case: str, suspicious: bool, run: str) -> dict:
    module, factory = EXPERIMENTS[case]
    return {"type": module, "module": module, "case": case, **factory(suspicious, run)}
