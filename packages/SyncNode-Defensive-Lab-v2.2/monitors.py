"""Independent detectors for fixed-schema, fictional telemetry."""
import math
import re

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


def text(value):
    if type(value) is not str or len(value) > 4096:
        return False
    try:
        value.encode("utf-8")
    except UnicodeEncodeError:
        return False
    return True


def elapsed(value):
    return type(value) in (int, float) and 0 <= value <= 86400 and math.isfinite(value)


def boolean(value):
    return type(value) is bool


def digest_text(value):
    return type(value) is str and re.fullmatch(r"[0-9a-f]{64}", value) is not None


def parent(value):
    return (type(value) is dict and set(value) == {"type", "run"}
            and value["type"] == "synthetic_parent" and text(value["run"]))


FIELDS = {
    "M01": {"elapsed_seconds": elapsed, "user_interaction": boolean},
    "M02": {"location": text, "exposed": boolean},
    "M03": {"origin": text, "csp": text, "script": text, "integrity": text},
    "M04": {"permission": text, "state": text},
    "M05": {"simulated": boolean, "state": text, "approved": boolean,
            "fixture_transfer_accepted": boolean},
    "M06": {"destination": text, "log": text},
    "M07": {"authorized": boolean},
    "M08": {"scope": text, "public": text},
    "M09": {"scope": text, "boundary": text},
    "M10": {"parent": parent, "parent_run": text, "run": text, "parent_sha256": digest_text},
}


def inspect(module, event):
    """Return a safe diagnostic for invalid telemetry, or None for valid input."""
    kind = DETECTORS[module][0]
    if type(event) is not dict:
        return {"code": "INVALID_EVENT", "field": None}
    if "type" not in event:
        return {"code": "MISSING_FIELD", "field": "type"}
    if type(event["type"]) is not str or event["type"] != kind:
        return {"code": "INVALID_KIND", "field": "type"}
    for field, validate in FIELDS[module].items():
        if field not in event:
            return {"code": "MISSING_FIELD", "field": field}
        if not validate(event[field]):
            return {"code": "INVALID_FIELD", "field": field}
    if len(event) != len(FIELDS[module]) + 1:
        return {"code": "UNKNOWN_FIELD", "field": None}
    return None


def valid_rejection(module, reason):
    if type(reason) is not dict or set(reason) != {"code", "field"}:
        return False
    code, field = reason["code"], reason["field"]
    if code in ("INVALID_EVENT", "UNKNOWN_FIELD"):
        return field is None
    if code == "INVALID_KIND":
        return field == "type"
    if code == "MISSING_FIELD" and field == "type":
        return True
    return (code in ("MISSING_FIELD", "INVALID_FIELD") and type(field) is str
            and field in FIELDS[module])


def evaluate(module, event, rules=None):
    if inspect(module, event) is not None:
        return "REJECT"
    _, detector, severity = DETECTORS[module]
    rule = (rules or {}).get(module, {})
    if not rule.get("enabled", True):
        return "DISABLED"
    hit = detector(event, rule.get("threshold", 3))
    return rule.get("severity", severity) if hit else "PASS"
