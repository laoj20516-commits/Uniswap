import tempfile
import unittest

from src.runtime_store import RuntimeStore
from src.workflow import Workflow


class RecoveryTests(unittest.TestCase):
    def test_sqlite_persists_across_reopen(self):
        with tempfile.TemporaryDirectory() as tmp:
            store = RuntimeStore(tmp)
            wf = Workflow(store)
            token = wf.approve("R05")
            report = wf.run(token)
            run_id = report["run_id"]
            store.close()
            store2 = RuntimeStore(tmp)
            loaded = store2.load_run(run_id)
            self.assertIsNotNone(loaded)
            self.assertEqual(loaded["summary"]["pass"], True)
            events = store2.events(run_id)
            self.assertEqual(len(events), 2)
            store2.close()


if __name__ == "__main__":
    unittest.main()
