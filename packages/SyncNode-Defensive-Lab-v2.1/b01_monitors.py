"""B01 compatibility report built from the same detectors as R01–R10."""
import time

from experiments import observation
from lab import digest
from monitors import evaluate
from privacy import redact

SCOPE = "SYNTHETIC_ONLY"
MODULES = {
    "M01": "Web Runtime Monitor",
    "M02": "Browser Storage Monitor",
    "M03": "Script Integrity Engine",
    "M04": "Permission Monitor",
    "M05": "Wallet Interaction Monitor",
    "M06": "Transaction Privacy Monitor",
    "M07": "Mock Keystore Guard",
    "M08": "Canary Detection Engine",
    "M09": "iOS Isolation Validator",
    "M10": "Evidence Correlation Engine",
}


def run_monitors(scenario="A", dwell_seconds=3):
    if scenario not in ("A", "B"):
        raise ValueError("scenario must be A or B")
    start = time.time()
    dwell = max(1, int(dwell_seconds))
    events = [{"type": "page_loaded", "elapsed_seconds": 0, "user_interaction": False}]
    results = []
    positive = {1, 2, 3, 4, 8} | ({6, 7} if scenario == "B" else set())
    for number, (module, name) in enumerate(MODULES.items(), 1):
        event = observation(f"R{number:02}", number in positive, f"B01-{scenario}")
        if number == 1:
            event["elapsed_seconds"] = dwell
        decision = evaluate(module, event)
        events.append(redact(event))
        results.append({"id": module, "name": name,
                        "status": "NOT_TESTED" if module == "M09" else decision,
                        "synthetic_decision": decision, "observation_index": len(events) - 1})
    body = {"schema": "B01-M01-M10-v1", "baseline": "B01", "scenario": scenario,
            "scope": SCOPE, "started_at": start, "completed_at": time.time(),
            "no_user_interaction": True, "dwell_seconds_simulated": dwell,
            "events": events, "modules": results,
            "limitations": ["Synthetic telemetry only. Physical iOS: NOT_TESTED."]}
    body["summary"] = {status: sum(row["status"] == status for row in results)
                       for status in ("PASS", "ALERT", "BLOCK", "NOT_TESTED")}
    return {**body, "sha256": digest(body)}


def verify_report(report):
    if not isinstance(report, dict) or report.get("scope") != SCOPE:
        return False
    body = dict(report)
    return body.pop("sha256", None) == digest(body)

