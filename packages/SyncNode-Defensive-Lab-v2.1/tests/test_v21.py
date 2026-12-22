import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from experiments import EXPERIMENTS
from rbp import EventBus, Lab, verify


class IntegratedLabTests(unittest.TestCase):
    def setUp(self):
        directory = TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.lab = Lab(directory.name)

    def run_lab(self, selection="ALL"):
        self.lab.approve(selection)
        return self.lab.execute(self.lab.start(selection))

    def test_complete_paired_regression(self):
        report = self.run_lab()
        self.assertEqual(report["counts"], {"TP": 10, "TN": 10, "FP": 0, "FN": 0})
        self.assertEqual(report["status"], "PASS")
        self.assertEqual(report["physical_ios"], "NOT_TESTED")
        self.assertEqual(self.lab.evidence(report["run_id"]), report)

    def test_each_experiment_runs_independently(self):
        for case, (module, _) in EXPERIMENTS.items():
            with self.subTest(case=case):
                result = self.run_lab(case)
                decisions = [r["data"] for r in result["events"] if r["topic"] == "detected"]
                self.assertEqual({d["module"] for d in decisions}, {module})
                self.assertEqual(result["counts"], {"TP": 1, "TN": 1, "FP": 0, "FN": 0})

    def test_approval_consumption_and_version_binding(self):
        with self.assertRaises(RuntimeError):
            self.lab.start("R01")
        self.lab.approve("R01")
        with self.assertRaises(RuntimeError):
            self.lab.start("R02")
        self.lab.update_policy("M01", "5")
        with self.assertRaises(RuntimeError):
            self.lab.start("R01")
        self.run_lab("R01")
        with self.assertRaises(RuntimeError):
            self.lab.start("R01")

    def test_dynamic_policy_moves_measured_recall(self):
        self.lab.update_policy("M01", "5")
        result = self.run_lab("R01")
        self.assertEqual(result["counts"]["FN"], 1)
        self.assertEqual(result["status"], "FAIL")
        self.lab.update_policy("M01", "default")
        self.assertEqual(self.run_lab("R01")["status"], "PASS")

    def test_false_positive_is_measured(self):
        with patch("rbp.evaluate", return_value="ALERT"):
            result = self.run_lab("R01")
        self.assertEqual(result["counts"], {"TP": 1, "TN": 0, "FP": 1, "FN": 0})
        self.assertEqual(result["status"], "FAIL")

    def test_evidence_tamper(self):
        result = self.run_lab("R01")
        file = Path(self.lab.directory) / (result["run_id"] + ".json")
        result["events"][2]["data"]["event"]["elapsed_seconds"] = 99
        self.assertFalse(verify(result))
        file.write_text(json.dumps(result), encoding="utf-8")
        with self.assertRaises(ValueError):
            self.lab.evidence(result["run_id"])

    def test_subscriber_error_propagates_as_evidence(self):
        def fail(topic, data):
            raise ValueError("fixture")
        self.lab.bus.subscribe("observed", fail)
        result = self.run_lab("R01")
        self.assertEqual(result["status"], "ERROR")
        self.assertTrue(any(row["topic"] == "delivery_error" for row in result["events"]))

    def test_independent_delivery(self):
        bus = EventBus()
        got = []
        def modify(topic, data):
            data["value"] = False
            raise ValueError("fixture")
        bus.subscribe("fixture", modify)
        bus.subscribe("fixture", lambda topic, data: got.append(data["value"]))
        self.assertEqual(bus.publish("fixture", {"value": True}), ["ValueError"])
        self.assertEqual(got, [True])

