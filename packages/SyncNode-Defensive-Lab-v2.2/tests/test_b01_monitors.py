import sys, unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from b01_monitors import run_monitors, verify_report, MODULES
from workflow import B01Workflow

class MonitorIntegrationTests(unittest.TestCase):
    def test_a_scenario_has_all_ten_monitors(self):
        report = run_monitors("A")
        self.assertEqual(len(report["modules"]), 10)
        self.assertEqual({m["id"] for m in report["modules"]}, set(MODULES))
        self.assertTrue(report["no_user_interaction"])
        self.assertEqual(report["scope"], "SYNTHETIC_ONLY")
        self.assertEqual(report["modules"][8]["status"], "NOT_TESTED")
        self.assertTrue(verify_report(report))

    def test_b_scenario_blocks_input_and_keystore_fixture(self):
        report = run_monitors("B")
        by_id = {m["id"]:m for m in report["modules"]}
        self.assertEqual(by_id["M06"]["status"], "BLOCK")
        self.assertEqual(by_id["M07"]["status"], "BLOCK")
        self.assertTrue(any(e["type"]=="mock_input_marker" for e in report["events"]))

    def test_tampering_fails_verification(self):
        report = run_monitors("A")
        report["events"].append({"type":"tamper"})
        self.assertFalse(verify_report(report))

    def test_workflow_carries_correlated_monitor_evidence(self):
        workflow = B01Workflow()
        self.addCleanup(workflow.close)
        result = workflow.run("B", seed=7)
        self.assertEqual(len(result["monitor_report"]["modules"]), 10)
        self.assertEqual(result["monitor_report"]["scenario"], "B")
        self.assertIn("sha256", result["monitor_report"])

    def test_invalid_scenario_rejected(self):
        with self.assertRaises(ValueError):
            run_monitors("C")

if __name__ == "__main__":
    unittest.main()
