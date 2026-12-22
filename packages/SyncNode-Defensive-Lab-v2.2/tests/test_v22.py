import hashlib
import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import Mock, patch

from experiments import EXPERIMENTS, observation
from lab import digest
from monitors import DETECTORS, FIELDS, evaluate, inspect
from rbp import EventBus, Lab
from verify_evidence import GENESIS, verify, verify_file


def rehash(report):
    previous = GENESIS
    for sequence, row in enumerate(report["events"], 1):
        row.pop("sha256")
        row["sequence"] = sequence
        row["previous_sha256"] = previous
        row["sha256"] = previous = digest(row)
    report["head_sha256"] = previous
    report.pop("sha256")
    report["sha256"] = digest(report)


class InputTests(unittest.TestCase):
    def test_fields_and_paired_samples_for_each_module(self):
        for case, (module, _) in EXPERIMENTS.items():
            valid = observation(case, False, "run")
            with self.subTest(module=module):
                self.assertIsNone(inspect(module, valid))
                self.assertEqual(evaluate(module, valid), "PASS")
                self.assertEqual(evaluate(module, observation(case, True, "run")), DETECTORS[module][2])
                self.assertEqual(evaluate(module, dict(valid, unexpected=True)), "REJECT")
                self.assertEqual(evaluate(module, dict(valid, type="wrong")), "REJECT")
                for field in FIELDS[module]:
                    missing = dict(valid)
                    del missing[field]
                    self.assertEqual(inspect(module, missing), {"code": "MISSING_FIELD", "field": field})
                    self.assertEqual(evaluate(module, dict(valid, **{field: None})), "REJECT")

    def test_runtime_boundary_and_non_finite_values(self):
        event = observation("R01", False, "run")
        for elapsed, expected in ((2, "PASS"), (3, "ALERT"), (4, "ALERT"),
                                  (-1, "REJECT"), (True, "REJECT"), ("3", "REJECT"),
                                  (float("nan"), "REJECT"), (float("inf"), "REJECT"),
                                  (10**500, "REJECT")):
            with self.subTest(elapsed=elapsed):
                self.assertEqual(evaluate("M01", dict(event, elapsed_seconds=elapsed)), expected)


class BusTests(unittest.TestCase):
    def test_serialized_concurrent_publishers_and_reentrance(self):
        bus = EventBus()
        events = []

        def enter(topic, payload):
            events.append(("enter", payload))
            self.assertEqual(bus.publish("nested", payload), [])

        bus.subscribe("work", enter)
        bus.subscribe("nested", lambda topic, payload: events.append(("nested", payload)))
        bus.subscribe("work", lambda topic, payload: events.append(("exit", payload)))
        with ThreadPoolExecutor(max_workers=8) as pool:
            self.assertEqual(list(pool.map(lambda i: bus.publish("work", i), range(60))), [[]] * 60)
        self.assertEqual(len(events), 180)
        for offset in range(0, len(events), 3):
            value = events[offset][1]
            self.assertEqual(events[offset:offset + 3], [("enter", value), ("nested", value), ("exit", value)])
        self.assertEqual({payload for step, payload in events if step == "enter"}, set(range(60)))

    def test_subscriber_failure_does_not_poison_following_delivery(self):
        bus = EventBus()
        seen = []

        def sometimes_fail(topic, payload):
            if payload == 1:
                raise ValueError("test fixture")

        bus.subscribe("work", sometimes_fail)
        bus.subscribe("work", lambda topic, payload: seen.append(payload))
        self.assertEqual(bus.publish("work", 1), ["ValueError"])
        self.assertEqual(bus.publish("work", 2), [])
        self.assertEqual(seen, [1, 2])


class EvidenceAndPolicyTests(unittest.TestCase):
    def setUp(self):
        directory = TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.lab = Lab(directory.name)

    def run_r01(self):
        self.lab.approve("R01")
        return self.lab.execute(self.lab.start("R01"))

    def reject_report(self):
        def fixture(case, suspicious, run):
            event = observation(case, suspicious, run)
            return event if suspicious else dict(event, elapsed_seconds=float("nan"))
        with patch("rbp.observation", side_effect=fixture):
            return self.run_r01()

    def test_rejected_sample_is_recorded_and_run_continues(self):
        report = self.reject_report()
        self.assertEqual(report["schema"], "RBP-2.2")
        self.assertEqual(report["counts"], {"TP": 1, "TN": 0, "FP": 0, "FN": 0})
        self.assertEqual((report["rejected"], report["status"]), (1, "FAIL"))
        rejected = next(row["data"] for row in report["events"]
                        if row["topic"] == "detected" and row["data"]["decision"] == "REJECT")
        self.assertEqual(rejected["rejection"], {"code": "INVALID_FIELD", "field": "elapsed_seconds"})
        self.assertIsNone(report["events"][rejected["observation_sequence"] - 1]["data"]["event"])
        self.assertEqual(self.lab.evidence(report["run_id"]), report)
        self.assertEqual(self.run_r01()["status"], "PASS")

    def test_rehashed_reject_chain_inconsistency_fails(self):
        for flaw in ("count", "link", "classification", "reason", "missing_reason", "status", "raw_event"):
            with self.subTest(flaw=flaw):
                report = self.reject_report()
                row = next(row["data"] for row in report["events"]
                           if row["topic"] == "detected" and row["data"]["decision"] == "REJECT")
                source = report["events"][row["observation_sequence"] - 1]["data"]
                if flaw == "count":
                    report["rejected"] = 0
                elif flaw == "link":
                    row["observation_sequence"] = 1
                elif flaw == "classification":
                    row["classification"] = "TN"
                elif flaw == "reason":
                    row["rejection"] = {"code": "INVALID_KIND", "field": "type"}
                elif flaw == "missing_reason":
                    del source["rejection"]
                elif flaw == "status":
                    report["status"] = report["events"][-1]["data"]["status"] = "PASS"
                else:
                    source["event"] = observation("R01", False, report["run_id"])
                rehash(report)
                self.assertFalse(verify(report))

    def test_standalone_file_verification_with_trusted_digest(self):
        report = self.reject_report()
        path = self.lab.directory / (report["run_id"] + ".json")
        original = hashlib.sha256(path.read_bytes()).hexdigest()
        self.assertTrue(verify_file(path, original))
        self.assertFalse(verify_file(path, "0" * 64))
        path.write_text(json.dumps(report, separators=(",", ":")), encoding="utf-8")
        self.assertTrue(verify_file(path))
        self.assertFalse(verify_file(path, original))
        path.write_text('{"schema":"RBP-2.2",' + json.dumps(report)[1:], encoding="utf-8")
        self.assertFalse(verify_file(path))

    def test_rollback_is_monotonic_invalidates_approval_and_is_auditable(self):
        self.lab.update_policy("M01", "5")
        self.assertEqual(self.run_r01()["counts"]["FN"], 1)
        self.lab.approve("R01")
        result = self.lab.rollback_policy(1)
        self.assertEqual((result["version"], result["rolled_back_from"]), (3, 1))
        self.assertEqual(self.lab.snapshot()["policy_versions"], [1, 2, 3])
        with self.assertRaises(RuntimeError):
            self.lab.start("R01")
        self.lab.approve("R01")
        job = self.lab.start("R01")
        with self.assertRaises(RuntimeError):
            self.lab.rollback_policy(2)
        report = self.lab.execute(job)
        self.assertEqual(report["status"], "PASS")
        self.assertEqual(report["policy"]["rolled_back_from"], 1)
        with self.assertRaises(ValueError):
            self.lab.rollback_policy(99)

    def test_early_failure_preserves_error_evidence_and_recovers(self):
        def fail_once(topic, data):
            if not seen:
                seen.append(topic)
                raise ValueError("fixture")

        seen = []
        self.lab.bus.subscribe("approved", fail_once)
        result = self.run_r01()
        self.assertEqual(result["status"], "ERROR")
        self.assertTrue(verify(result))
        self.assertEqual(self.run_r01()["status"], "PASS")

    def test_dashboard_rollback_route(self):
        import v21_dashboard
        self.lab.update_policy("M01", "5")
        handler = Mock(path="/api/v22/policy/rollback/1")
        with patch.object(v21_dashboard, "LAB", self.lab):
            v21_dashboard.post(handler)
        handler.send_data.assert_called_once()
        self.assertEqual(handler.send_data.call_args.args[0]["rolled_back_from"], 1)

