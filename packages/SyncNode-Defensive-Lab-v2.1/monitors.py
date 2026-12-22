"""Independent detectors for fixed-schema, fictional telemetry."""
from detection import csp_valid, sri
from lab import digest
from privacy import contains


def runtime(event, threshold):
    return event["elapsed_seconds"] >= threshold and not event["user_interaction"]


def storage(event, threshold):
    return event["exposed"]


def script(event, threshold):
    return (event["origin"] != "local-fixture.invalid" or not csp_valid(event["csp"])
            or sri(event["script"].encode()) != event["integrity"])


def permission(event, threshold):
    return event["state"] != "expected"


def wallet(event, threshold):
    return event["simulated"] is not True or (
        event["state"] == "TRANSACTION_PENDING"
        and (not event["approved"] or event["fixture_transfer_accepted"] is not True))


def privacy(event, threshold):
    return contains(event["log"])


def keystore(event, threshold):
    return not event["authorized"]


def canary(event, threshold):
    return contains(event["public"])


def isolation(event, threshold):
    return event["scope"] != "fixture_only" or event["boundary"] != "intact"


def correlation(event, threshold):
    return (event["parent_run"] != event["run"] or
            digest(event["parent"]) != event["parent_sha256"])


DETECTORS = {
    "M01": ("scheduled_runtime_check", runtime, "ALERT"),
    "M02": ("synthetic_storage_canary", storage, "ALERT"),
    "M03": ("synthetic_external_script", script, "BLOCK"),
    "M04": ("synthetic_permission_change", permission, "ALERT"),
    "M05": ("mock_wallet_state", wallet, "BLOCK"),
    "M06": ("mock_input_marker", privacy, "BLOCK"),
    "M07": ("mock_keystore_access", keystore, "BLOCK"),
    "M08": ("mock_storage_scan", canary, "ALERT"),
    "M09": ("mock_isolation_boundary", isolation, "BLOCK"),
    "M10": ("evidence_link", correlation, "BLOCK"),
}


def evaluate(module, event, rules=None):
    kind, detector, severity = DETECTORS[module]
    if event["type"] != kind:
        return "NOT_OBSERVED"
    rule = (rules or {}).get(module, {})
    if not rule.get("enabled", True):
        return "DISABLED"
    hit = detector(event, rule.get("threshold", 3))
    return rule.get("severity", severity) if hit else "PASS"

