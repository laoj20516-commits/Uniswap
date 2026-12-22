"""Blue-team detectors for R01–R10 fixed-schema observations."""
from __future__ import annotations

from .digest import sha256
from .experiments import MARKER, POLICY, sri


def _csp_valid(policy: str) -> bool:
    directives = {}
    for part in policy.split(";"):
        words = part.split()
        if words:
            if words[0] in directives:
                return False
            directives[words[0]] = words[1:]
    expected = {
        "default-src": ["'none'"],
        "script-src": ["'self'"],
        "object-src": ["'none'"],
        "base-uri": ["'none'"],
    }
    return all(directives.get(k) == v for k, v in expected.items())


def detect(module: str, event: dict, threshold: float = 2.0) -> str:
    """Return PASS | ALERT | BLOCK for a validated observation."""
    try:
        if module == "M01":
            hit = event["elapsed_seconds"] >= threshold and not event["user_interaction"]
            return "ALERT" if hit else "PASS"
        if module == "M02":
            return "ALERT" if event["exposed"] else "PASS"
        if module == "M03":
            bad = (
                event["origin"] != "local-fixture.invalid"
                or not _csp_valid(event["csp"])
                or sri(event["script"].encode()) != event["integrity"]
            )
            return "BLOCK" if bad else "PASS"
        if module == "M04":
            return "ALERT" if event["state"] != "expected" else "PASS"
        if module == "M05":
            bad = event["simulated"] is not True or (
                event["state"] == "TRANSACTION_PENDING"
                and (not event["approved"] or event["fixture_transfer_accepted"] is not True)
            )
            return "BLOCK" if bad else "PASS"
        if module == "M06":
            return "BLOCK" if MARKER in str(event.get("log", "")) else "PASS"
        if module == "M07":
            return "BLOCK" if not event["authorized"] else "PASS"
        if module == "M08":
            return "ALERT" if MARKER in str(event.get("public", "")) else "PASS"
        if module == "M09":
            bad = event["scope"] != "fixture_only" or event["boundary"] != "intact"
            return "BLOCK" if bad else "PASS"
        if module == "M10":
            bad = event["parent_run"] != event["run"] or sha256(event["parent"]) != event["parent_sha256"]
            return "BLOCK" if bad else "PASS"
    except (KeyError, TypeError, ValueError):
        return "BLOCK"
    return "BLOCK"
