import json
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch
from controller.field_agent import collect, CONSENT


class FieldAgentTests(unittest.TestCase):
    def test_missing_or_wrong_consent_prevents_discovery(self):
        with TemporaryDirectory() as tmp, patch('controller.field_agent.discover_devices') as discover:
            with self.assertRaises(FileNotFoundError):
                collect(tmp)
            (Path(tmp) / 'approval.json').write_text('{"scope":"ALL"}', encoding='utf-8')
            with self.assertRaisesRegex(ValueError, 'APPROVAL_REQUIRED'):
                collect(tmp)
            discover.assert_not_called()

    def test_authorized_collection_writes_readonly_local_report(self):
        with TemporaryDirectory() as tmp, patch('controller.field_agent.discover_devices', return_value={'controllers': []}):
            state = Path(tmp)
            (state / 'approval.json').write_text(json.dumps({'scope': CONSENT}), encoding='utf-8')
            report = collect(state)
            self.assertEqual(json.loads((state / 'status.json').read_text(encoding='utf-8')), report)
            self.assertFalse(report['remote_connected'])
            self.assertFalse(report['taps_executed'])
            self.assertEqual(list(state.glob('*.tmp')), [])
