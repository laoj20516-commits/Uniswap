from contextlib import closing
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from event_queue import Queue
from gateway import Ledger


class DurableQueueTests(unittest.TestCase):
    def test_expired_lease_recovered_and_evidence_acknowledged_once(self):
        with TemporaryDirectory() as directory:
            ledger = Ledger(Path(directory) / "events.db")
            clock = [100.0]
            queue = Queue(ledger, lambda *_: {"M05": "PASS"}, lambda: clock[0])
            event = "a" * 32
            self.assertEqual(queue.submit(event, "rc2_wallet", {"network": "tron:0xcd8690dc", "stage": "connected"}), "pending")
            with closing(ledger.connect()) as db:
                db.execute("UPDATE event_queue SET state='running',lease='expired',ready=120,attempts=1")
            self.assertFalse(queue.process_one())
            clock[0] = 121
            resumed = Queue(ledger, lambda *_: {"M05": "PASS"}, lambda: clock[0])
            self.assertTrue(resumed.process_one())
            self.assertEqual(resumed.submit(event, "rc2_wallet", {"network": "tron:0xcd8690dc", "stage": "connected"}), "done")
            self.assertFalse(resumed.process_one())
            self.assertEqual(resumed.counts(), {"done": 1})
            self.assertEqual([row["event_id"] for row in ledger.snapshot()["events"]], [event])
            with self.assertRaises(ValueError):
                resumed.submit(event, "rc2_wallet", {"network": "tron:0xcd8690dc", "stage": "disconnected"})

    def test_worker_failure_retries_without_writing_partial_evidence(self):
        with TemporaryDirectory() as directory:
            ledger = Ledger(Path(directory) / "queue.db")
            clock = [10]
            seen = []
            def evaluate(*_):
                seen.append(True)
                if len(seen) == 1:
                    raise RuntimeError("worker unavailable")
                return {"M05": "PASS"}
            queue = Queue(ledger, evaluate, lambda: clock[0])
            queue.submit("b" * 32, "rc2_wallet", {"network": "tron:0xcd8690dc", "stage": "connected"})
            self.assertTrue(queue.process_one())
            self.assertEqual(queue.counts(), {"pending": 1})
            self.assertEqual(ledger.snapshot()["events"], [])
            clock[0] = 11
            self.assertTrue(queue.process_one())
            self.assertEqual(queue.counts(), {"done": 1})

