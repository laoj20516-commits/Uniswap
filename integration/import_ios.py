"""Import a fixed-scope iOS lab receipt for review, never mark device acceptance."""
import argparse
from hashlib import sha256
import hmac
import json
from pathlib import Path

from gateway import Ledger, exact, parse_json

TARGETS = {"LabWriter", "LabReader", "LabOutside"}
TEST = "SandboxAuthorizationTests/testAuthorizedSharingAndEntitlementDenial"


def read_pinned(path, expected):
    with path.open("rb") as stream:
        data = stream.read(4 * 1024 * 1024 + 1)
    actual = sha256(data).hexdigest()
    if len(data) > 4 * 1024 * 1024 or not hmac.compare_digest(actual, expected.lower()):
        raise ValueError("receipt digest mismatch or size limit exceeded")
    return parse_json(data), actual


def leaf_tests(node):
    if type(node) is dict:
        if node.get("nodeType") == "Test Case":
            yield node
        for value in node.values():
            yield from leaf_tests(value)
    elif type(node) is list:
        for value in node:
            yield from leaf_tests(value)


def os_decision(fixture_present, authorized_read, unauthorized_read):
    if not all(type(field) is bool for field in (fixture_present, authorized_read, unauthorized_read)):
        return "REJECT"
    if unauthorized_read:
        return "ALERT"
    if not fixture_present:
        return "INCONCLUSIVE"
    return "PASS" if authorized_read else "FAIL"


def import_receipt(db, signed_file, signed_sha, tests_file, tests_sha):
    signed, signed_digest = read_pinned(signed_file, signed_sha)
    test_data, test_digest = read_pinned(tests_file, tests_sha)
    exact(signed, {"signed_entitlements", "targets"})
    if (signed["signed_entitlements"] != "PASS" or type(signed["targets"]) is not list
            or len(signed["targets"]) != 3 or set(signed["targets"]) != TARGETS):
        raise ValueError("signed entitlement receipt does not match the lab")
    matches = [test for test in leaf_tests(test_data)
               if test.get("nodeIdentifier") in (TEST, TEST + "()", "SandboxLabUITests/" + TEST,
                                              "SandboxLabUITests/" + TEST + "()")]
    if len(matches) != 1 or matches[0].get("result") != "Passed":
        raise ValueError("required passing XCTest case not found")
    return db.append("ios_evidence",
                     {"signed_receipt_sha256": signed_digest, "xctest_receipt_sha256": test_digest,
                      "device_acceptance": "REVIEW_REQUIRED"},
                     {"M04": "REVIEW_REQUIRED", "M09": os_decision(True, True, False)})


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db", type=Path, required=True)
    parser.add_argument("--signed", type=Path, required=True)
    parser.add_argument("--signed-sha256", required=True)
    parser.add_argument("--tests", type=Path, required=True)
    parser.add_argument("--tests-sha256", required=True)
    args = parser.parse_args()
    args.db.parent.mkdir(parents=True, exist_ok=True)
    try:
        row = import_receipt(Ledger(args.db), args.signed, args.signed_sha256, args.tests, args.tests_sha256)
    except (OSError, ValueError, TypeError, KeyError) as error:
        parser.error(str(error))
    print(json.dumps(row))


if __name__ == "__main__":
    main()

