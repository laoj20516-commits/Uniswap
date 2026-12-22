import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from controller.pipeline import run_pipeline, NILE_VERIFY, stage_status
from controller.remote_server import State


class PipelineIntegrationTests(unittest.TestCase):
    def test_nile_script_resolves_to_existing_production_entry(self):
        self.assertTrue(NILE_VERIFY.is_file(), str(NILE_VERIFY))
        self.assertEqual(NILE_VERIFY.parent.name, 'r564')

    def test_missing_owner_stops_before_any_hardware_or_network(self):
        with tempfile.TemporaryDirectory() as directory, patch.dict(os.environ, {}, clear=True):
            config = Path(directory) / 'navigation.yaml'
            config.write_text('output_dir: evidence\n', encoding='utf-8')
            def runner(*args, **kwargs):
                self.fail('No actions allowed without explicit identity')
            result = run_pipeline(config, runner=runner)
            self.assertEqual(result['error'], 'EXPLICIT_OWNER_AND_SIGNER_REQUIRED')

    def test_wrong_account_or_failed_process_cannot_verify_nile(self):
        for wrong_owner, exit_code in [('OTHER', 0), ('OWNER', 1)]:
            with self.subTest(wrong_owner=wrong_owner, exit_code=exit_code), tempfile.TemporaryDirectory() as directory:
                root = Path(directory)
                config = root / 'navigation.yaml'
                config.write_text('output_dir: evidence\ntron_address: OWNER\ntron_signer: SIGNER\n', encoding='utf-8')
                (root / 'operator-approved.flag').write_text('I_AUTHORIZE_NAVIGATION_ONLY')
                def runner(command, cwd, timeout, **kwargs):
                    if command[1] == '-m':
                        (root / 'evidence' / 'navigation-report.json').write_text(json.dumps({'status': 'NAVIGATION_ONLY_COMPLETE_AWAIT_HOLDER'}))
                        return {'exit_code': 0}
                    return {'exit_code': exit_code, 'stdout': json.dumps({'verified': True, 'ok': True, 'source': 'r549:verify-permissions', 'address': wrong_owner, 'signer': 'SIGNER'})}
                result = run_pipeline(config, runner=runner)
                self.assertEqual(result['checks']['nile_active3_signer'], 'NOT_VERIFIED')
                self.assertFalse(result['checks']['production_e2e_success'])

    def test_truthy_string_is_not_readonly_verification(self):
        result = stage_status({}, {'verified': 'false', 'ok': True, 'source': 'r549:verify-permissions'}, {})
        self.assertEqual(result['nile_active3_signer'], 'NOT_VERIFIED')

    def test_stale_navigation_report_cannot_satisfy_new_run(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / 'evidence').mkdir()
            (root / 'evidence' / 'navigation-report.json').write_text(json.dumps({'status': 'NAVIGATION_ONLY_COMPLETE_AWAIT_HOLDER'}))
            config = root / 'navigation.yaml'
            config.write_text('output_dir: evidence\ntron_address: OWNER\ntron_signer: SIGNER\n')
            (root / 'operator-approved.flag').write_text('I_AUTHORIZE_NAVIGATION_ONLY')
            result = run_pipeline(config, runner=lambda *args, **kwargs: {'exit_code': 0})
            self.assertEqual(result['error'], 'STALE_NAVIGATION_REPORT')

    def test_remote_navigation_uses_production_entry(self):
        with tempfile.TemporaryDirectory() as directory, patch.dict(os.environ, {}, clear=True):
            config = Path(directory) / 'navigation.yaml'
            config.write_text('output_dir: evidence\n')
            with patch('controller.remote_server.subprocess.Popen') as popen:
                state = State(config, 'x' * 40)
                self.assertTrue(state.start(probe=False)[0])
                self.assertEqual(popen.call_args.args[0][2], 'controller.r562_navigation')
