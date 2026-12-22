import tempfile
import unittest
from pathlib import Path
from controller.remote_server import State

class RemoteStopTests(unittest.TestCase):
    def test_stop_without_job(self):
        with tempfile.TemporaryDirectory() as d:
            config = Path(d) / 'config.yaml'
            config.write_text('x: 1')
            state = State(config, 'x'*32)
            ok, reason = state.stop()
            self.assertFalse(ok)
            self.assertEqual(reason, 'NO_RUNNING_JOB')

if __name__ == '__main__':
    unittest.main()
