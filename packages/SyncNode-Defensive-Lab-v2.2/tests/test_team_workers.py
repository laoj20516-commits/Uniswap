import json
import os
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest

from rbp import Lab
from team_workers import TeamWorkers

ROOT = Path(__file__).resolve().parents[1]


class TeamWorkerTests(unittest.TestCase):
    def test_pipeline_spawns_distinct_workers_and_closes_them(self):
        with TemporaryDirectory() as folder:
            lab = Lab(folder, persistent=True, isolated=True)
            try:
                lab.approve("ALL")
                report = lab.execute(lab.start("ALL"))
                pids = lab.snapshot()["team_pids"]
                self.assertEqual(set(pids), {"red", "blue", "purple", "white"})
                self.assertEqual(len(set(pids.values())), 4)
                self.assertNotIn(os.getpid(), pids.values())
                self.assertEqual(report["counts"], {"TP": 10, "TN": 10, "FP": 0, "FN": 0})
                processes = [entry[0] for entry in lab.workers._workers.values()]
            finally:
                lab.close()
            self.assertEqual(lab.workers.pids(), {})
            self.assertTrue(all(process._closed for process in processes))

    def test_cross_team_operations_rejected_by_remote_worker(self):
        workers = TeamWorkers()
        self.addCleanup(workers.close)
        for role, forbidden in (("red", "authorize"), ("blue", "generate"),
                                ("purple", "detect"), ("white", "generate")):
            with self.subTest(role=role):
                with self.assertRaisesRegex(ValueError, f"{role} rejected {forbidden}"):
                    workers.call(role, forbidden)
        self.assertEqual(len(workers.pids()), 4)
        self.assertEqual(workers.call("purple", "classify", "control", "PASS"), "TN")

    def test_dead_worker_replaced_and_next_request_completes(self):
        workers = TeamWorkers()
        self.addCleanup(workers.close)
        original = workers.call("red", "generate", "R01", "control", "a" * 32)
        process, _ = workers._workers["red"]
        pid = process.pid
        process.terminate()
        process.join(5)
        self.assertFalse(process.is_alive())
        self.assertEqual(workers.call("red", "generate", "R01", "control", "a" * 32), original)
        self.assertNotEqual(workers.pids()["red"], pid)

    def test_database_reader_and_competing_writer_in_distinct_processes(self):
        reader = """
import json, sqlite3, sys
from pathlib import Path
uri = (Path(sys.argv[1]) / 'runtime.sqlite').as_uri() + '?mode=ro'
db = sqlite3.connect(uri, uri=True)
try:
    print(json.dumps([row[0] for row in db.execute('SELECT version FROM policy ORDER BY version')]), flush=True)
    try:
        db.execute('DELETE FROM policy')
    except sqlite3.OperationalError:
        print('read only', flush=True)
    else:
        raise RuntimeError('read-only database accepted write')
finally:
    db.close()
"""
        writer = """
import sys
from rbp import Lab
try:
    lab = Lab(sys.argv[1], persistent=True)
except RuntimeError as error:
    print(error)
    raise SystemExit(73)
else:
    lab.close()
"""
        with TemporaryDirectory() as folder:
            lab = Lab(folder, persistent=True)
            try:
                lab.update_policy("M01", "5")
                def run(code):
                    return subprocess.run([sys.executable, "-B", "-c", code, folder], cwd=ROOT,
                                          capture_output=True, text=True, timeout=15)
                read = run(reader)
                self.assertEqual(read.returncode, 0, read.stderr)
                self.assertEqual(json.loads(read.stdout.splitlines()[0]), [1, 2])
                self.assertIn("read only", read.stdout)
                write = run(writer)
                self.assertEqual(write.returncode, 73, write.stderr)
                self.assertIn("already has a writer", write.stdout)
                self.assertEqual(lab.rollback_policy(1)["version"], 3)
            finally:
                lab.close()

