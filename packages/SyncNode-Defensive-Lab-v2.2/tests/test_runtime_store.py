import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from rbp import Lab
from verify_evidence import verify_file

ROOT = Path(__file__).resolve().parents[1]
CRASH_WORKER = """
import os
import sys
from rbp import Lab

lab = Lab(sys.argv[1], persistent=True)
checkpoint = sys.argv[2]
lab.update_policy("M01", "5")
lab.approve("R01")
job = lab.start("R01")
if checkpoint == "queued":
    os._exit(71)
if checkpoint == "observed":
    lab.bus.subscribe("observed", lambda topic, data: os._exit(72))
elif checkpoint == "undetected":
    original = lab.store.append_event
    def stop_after_observation(run, attempt, row):
        original(run, attempt, row)
        if row["topic"] == "observed":
            os._exit(74)
    lab.store.append_event = stop_after_observation
elif checkpoint == "report":
    import rbp
    rbp.atomic_json = lambda *args: os._exit(75)
elif checkpoint == "commit":
    lab.store.finish = lambda *args: os._exit(73)
lab.execute(job)
"""


class RuntimeStoreTests(unittest.TestCase):
    def directory(self):
        directory = TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        return Path(directory.name)

    def open_lab(self, path):
        lab = Lab(path, persistent=True)
        self.addCleanup(lab.close)
        return lab

    def test_policy_history_survives_restart_with_single_writer(self):
        directory = self.directory()
        first = Lab(directory, persistent=True)
        try:
            first.update_policy("M01", "5")
            first.approve("R01")
            with self.assertRaisesRegex(RuntimeError, "already has a writer"):
                Lab(directory, persistent=True)
        finally:
            first.close()
        second = self.open_lab(directory)
        self.assertEqual(second.policy["rules"]["M01"]["threshold"], 5)
        self.assertIsNone(second.snapshot()["approval"])
        rolled_back = second.rollback_policy(1)
        self.assertEqual(rolled_back["version"], 3)
        self.assertEqual(rolled_back["rules"]["M01"]["threshold"], 3)

    def test_failed_policy_and_queue_writes_do_not_change_live_state(self):
        lab = self.open_lab(self.directory())
        approval = lab.approve("R01")
        with patch.object(lab.store, "save_policy", side_effect=OSError("fixture")):
            with self.assertRaises(OSError):
                lab.update_policy("M01", "5")
        self.assertEqual(lab.snapshot()["approval"], approval)
        self.assertEqual(lab.policy["version"], 1)
        with patch.object(lab.store, "reserve", side_effect=OSError("fixture")):
            with self.assertRaises(OSError):
                lab.start("R01")
        self.assertEqual(lab.snapshot()["approval"], approval)
        self.assertIsNone(lab.snapshot()["active"])

    def test_hard_exit_recovery_preserves_id_policy_and_exactly_one_report(self):
        for stage, code in (("queued", 71), ("observed", 72), ("commit", 73), ("undetected", 74), ("report", 75)):
            with self.subTest(stage=stage):
                directory = self.directory()
                result = subprocess.run([sys.executable, "-B", "-c", CRASH_WORKER, str(directory), stage],
                                        cwd=ROOT, capture_output=True, timeout=20)
                self.assertEqual(result.returncode, code, result.stderr)
                restarted = Lab(directory, persistent=True)
                try:
                    run = restarted.snapshot()["active"]["run_id"]
                    file = directory / (run + ".json")
                    if stage == "commit":
                        original = file.read_bytes()
                    else:
                        self.assertFalse(file.exists())

                    attempts_before = restarted.journal_attempts(run)
                    received = []
                    restarted.bus.subscribe("observed", lambda topic, data: received.append(data["sample"]))
                    if stage != "queued":
                        attempt = attempts_before[-1]
                        journal = restarted.store.events(run, attempt["attempt"])
                    report = restarted.recover()
                    attempts_after = restarted.journal_attempts(run)
                    self.assertEqual(attempts_after[-1]["status"], "FINALIZED")
                    if stage == "observed":
                        self.assertEqual(received, ["suspicious"])
                        self.assertEqual(report["events"][:len(journal)], journal)
                        self.assertEqual(attempts_after[0]["status"], "INTERRUPTED")
                    elif stage == "undetected":
                        self.assertEqual(received, ["control", "suspicious"])
                        self.assertEqual(attempts_after[0]["events"], 3)
                    elif stage in ("commit", "report"):
                        self.assertEqual(received, [])
                        self.assertEqual(report["events"], journal)
                        self.assertEqual(len(attempts_after), 1)
                    self.assertEqual(report["run_id"], run)
                    self.assertEqual(report["policy"]["version"], 2)
                    self.assertEqual(report["counts"]["FN"], 1)
                    self.assertTrue(verify_file(file))
                    self.assertEqual(len(list(directory.glob("*.json"))), 1)
                    if stage == "commit":
                        self.assertEqual(file.read_bytes(), original)
                    self.assertIsNone(restarted.recover())
                finally:
                    restarted.close()
                final = self.open_lab(directory)
                self.assertIsNone(final.snapshot()["active"])
                self.assertEqual(final.snapshot()["last"]["run_id"], run)
                self.assertEqual(final.snapshot()["events"], report["events"])

    def test_recovery_refuses_modified_journal(self):
        directory = self.directory()
        result = subprocess.run([sys.executable, "-B", "-c", CRASH_WORKER, str(directory), "observed"],
                                cwd=ROOT, capture_output=True, timeout=20)
        self.assertEqual(result.returncode, 72, result.stderr)
        lab = self.open_lab(directory)
        run = lab.snapshot()["active"]["run_id"]
        rows = lab.store.events(run, 1)
        row = rows[0]
        row["data"]["time"] = "2000-01-01T00:00:00Z"
        with lab.store.db:
            lab.store.db.execute("UPDATE event_journal SET body = ? WHERE run_id = ? AND sequence = 1",
                                 (json.dumps(row), run))
        with self.assertRaisesRegex(ValueError, "invalid event journal chain"):
            lab.recover()
        self.assertEqual(lab.journal_attempts(run)[0]["status"], "RUNNING")
        self.assertFalse(list(directory.glob("*.json")))

    def test_unowned_job_does_not_execute(self):
        lab = self.open_lab(self.directory())
        lab.approve("R01")
        job = lab.start("R01")
        with self.assertRaisesRegex(RuntimeError, "matching queued experiment"):
            lab.execute(("0" * 32, job[1], job[2]))
        self.assertEqual(lab.recover()["run_id"], job[0])

