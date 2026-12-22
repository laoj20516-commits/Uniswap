"""Verify an RBP evidence file without starting the dashboard or a lab run."""
import argparse
from collections import Counter
import hashlib
from hmac import compare_digest
import json
import math
from pathlib import Path
import re

from experiments import EXPERIMENTS
from lab import digest
from monitors import inspect, valid_rejection

SCOPE = "SYNTHETIC_ONLY"
GENESIS = "0" * 64
CASE = re.compile(r"[0-9a-f]{32}")
MAX_FILE_BYTES = 8 * 1024 * 1024


def classify(sample, decision):
    if decision == "REJECT":
        return "REJECT"
    hit = decision in ("ALERT", "BLOCK")
    if sample == "suspicious":
        return "TP" if hit else "FN"
    return "FP" if hit else "TN"


def score(events):
    counts = Counter(dict.fromkeys(("TP", "TN", "FP", "FN"), 0))
    rejected = 0
    for row in events:
        if row["topic"] == "detected":
            classification = row["data"]["classification"]
            if classification == "REJECT":
                rejected += 1
            else:
                counts[classification] += 1
    return dict(counts), rejected


def verify(report):
    try:
        body = dict(report)
        schema = body["schema"]
        if (body.pop("sha256") != digest(body) or body["scope"] != SCOPE
                or schema not in ("RBP-2.1", "RBP-2.2")):
            return False
        current = schema == "RBP-2.2"
        run, events, policy = body["run_id"], body["events"], body["policy"]
        selection = body["selection"]
        if not CASE.fullmatch(run) or len(events) < 3 or (
                selection != "ALL" and selection not in EXPERIMENTS):
            return False
        cases = EXPERIMENTS if selection == "ALL" else (selection,)
        expected_samples = {(case, sample) for case in cases for sample in ("control", "suspicious")}
        approval = events[0]["data"]
        if (events[0]["topic"] != "approved" or approval["selection"] != selection
                or approval["policy_version"] != policy["version"]
                or not CASE.fullmatch(approval["approval_id"]) or body["physical_ios"] != "NOT_TESTED"):
            return False

        previous = GENESIS
        observations = {}
        observed_samples = set()
        classified_samples = set()
        policy_seen = False
        regression_seen = False
        execution_error = False
        for seq, item in enumerate(events, 1):
            row = dict(item)
            claimed = row.pop("sha256")
            if (type(row["sequence"]) is not int or row["sequence"] != seq or row["run_id"] != run
                    or row["previous_sha256"] != previous or digest(row) != claimed):
                return False
            data, topic = row["data"], row["topic"]
            if topic == "approved":
                if seq != 1:
                    return False
            elif topic == "policy":
                if policy_seen or data != policy or seq not in (2, 3):
                    return False
                if seq == 3 and events[1]["topic"] != "delivery_error":
                    return False
                policy_seen = True
            elif topic == "observed":
                pair = data["case"], data["sample"]
                if (not policy_seen or regression_seen or execution_error
                        or pair not in expected_samples or pair in observed_samples):
                    return False
                observed_samples.add(pair)
                module = EXPERIMENTS[data["case"]][0]
                if current:
                    if data["rejection"] is not None:
                        if data["event"] is not None or not valid_rejection(module, data["rejection"]):
                            return False
                    elif inspect(module, data["event"]) is not None:
                        return False
                observations[seq] = data
            elif topic == "detected":
                source = observations[data["observation_sequence"]]
                pair = data["case"], data["sample"]
                decision = data["decision"]
                if (regression_seen or execution_error or pair in classified_samples
                        or decision not in ("PASS", "ALERT", "BLOCK", "DISABLED", "REJECT")
                        or pair != (source["case"], source["sample"])
                        or data["policy_version"] != policy["version"]
                        or data["module"] != EXPERIMENTS[source["case"]][0]
                        or data["classification"] != classify(pair[1], decision)):
                    return False
                if (current and "rejection" not in data) or (not current and decision == "REJECT"):
                    return False
                rejection = source.get("rejection")
                if (decision == "REJECT") != (rejection is not None) or data.get("rejection") != rejection:
                    return False
                classified_samples.add(pair)
            elif topic == "regression":
                if regression_seen or execution_error or classified_samples != expected_samples:
                    return False
                regression_seen = True
            elif topic == "execution_error":
                if execution_error or seq != len(events) - 1:
                    return False
                execution_error = True
            elif topic == "supervised":
                if seq != len(events):
                    return False
            elif topic != "delivery_error":
                return False
            previous = claimed

        counts, rejected = score(events)
        status = "ERROR" if execution_error else "FAIL" if rejected or counts["FP"] or counts["FN"] else "PASS"
        if not policy_seen or body["status"] != status:
            return False
        if current:
            if type(body["rejected"]) is not int or body["rejected"] != rejected or body["counts"] != counts:
                return False
        elif not execution_error and body["counts"] != counts:
            return False
        if not execution_error and (
                not regression_seen or events[-2]["topic"] != "regression"
                or events[-2]["data"] != ({"counts": counts, "rejected": rejected} if current else counts)):
            return False
        return (body["head_sha256"] == previous and events[-1]["topic"] == "supervised"
                and events[-1]["data"]["approval_id"] == approval["approval_id"]
                and events[-1]["data"]["status"] == status)
    except (TypeError, ValueError, AttributeError, KeyError, IndexError, RecursionError):
        return False


def unique_object(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError("duplicate JSON key")
        result[key] = value
    return result


def reject_constant(value):
    raise ValueError("non-standard JSON number")


def finite_number(value):
    number = float(value)
    if not math.isfinite(number):
        raise ValueError("non-finite JSON number")
    return number


def read_verified(path, expected_sha256=None):
    with Path(path).open("rb") as stream:
        raw = stream.read(MAX_FILE_BYTES + 1)
    if len(raw) > MAX_FILE_BYTES:
        raise ValueError("evidence file too large")
    if expected_sha256 is not None:
        if not re.fullmatch(r"[0-9a-fA-F]{64}", expected_sha256) or not compare_digest(
                hashlib.sha256(raw).hexdigest(), expected_sha256.lower()):
            raise ValueError("trusted file digest mismatch")
    report = json.loads(raw.decode("utf-8"), object_pairs_hook=unique_object,
                        parse_constant=reject_constant, parse_float=finite_number)
    if not verify(report):
        raise ValueError("evidence integrity check failed")
    return report


def verify_file(path, expected_sha256=None):
    try:
        read_verified(path, expected_sha256)
    except (OSError, ValueError, RecursionError):
        return False
    return True


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("file", type=Path)
    parser.add_argument("--expected-sha256")
    args = parser.parse_args()
    valid = verify_file(args.file, args.expected_sha256)
    print(json.dumps({"verified": valid}))
    return int(not valid)


if __name__ == "__main__":
    raise SystemExit(main())

