import copy
import json
import tempfile
import subprocess
import sys
import unittest
from pathlib import Path
from unittest.mock import patch, MagicMock
import cv2
import numpy as np
from controller.site_tools import (
    validate_site, validate_calibration, valid_address, template, capture, write_new, inventory, arm_operator_flag,
)
from controller.robot import Robot
from controller.r563_safety import OPERATOR_FLAG_PROVIDER_UI, OPERATOR_FLAG_WC_SESSION

OWNER = 'TURkt1DrJpL97drta3wPYdRLUjkHXXmUtg'
SIGNER = 'TR1AvmM1APDtN5TA4FegpbUp657QUVWVwi'


class SiteToolsTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.root = Path(self.directory.name)
        self.image = np.random.default_rng(123).integers(0, 256, (200, 200, 3), dtype=np.uint8)
        cv2.imwrite(str(self.root / 'frame.png'), self.image)
        template(self.root, 'frame.png', 'menu', [0, 0, 30, 30])
        template(self.root, 'frame.png', 'menu_opened', [40, 40, 30, 30])
        self.cfg = {'camera_url': 'rtsp://192.168.20.10/live', 'serial_port': 'COM9',
                    'tron_address': OWNER, 'tron_signer': SIGNER,
                    'calibration': {'image_size': [200, 200],
                                    'image_points': [[0, 0], [190, 0], [0, 190], [190, 190]],
                                    'servo_points': [[20, 20], [150, 20], [20, 150], [150, 150]]},
                    'navigation_steps': [{'name': 'menu', 'template': 'templates/menu.png', 'after_template': 'templates/menu_opened.png'}]}

    def test_real_shape_config_validates_without_opening_hardware(self):
        with patch('serial.Serial', side_effect=AssertionError('No hardware open')):
            self.assertTrue(validate_site(self.root, self.cfg, ['COM9'])['ok'])

    def test_unknown_port_or_missing_owner_rejected(self):
        with self.assertRaisesRegex(ValueError, 'SERIAL_PORT_NOT_PRESENT'):
            validate_site(self.root, self.cfg, [])
        self.cfg['tron_address'] = ''
        with self.assertRaisesRegex(ValueError, 'EXPLICIT_VALID_OWNER'):
            validate_site(self.root, self.cfg, ['COM9'])

    def test_address_checksum_and_distinct_signer(self):
        self.assertTrue(valid_address(OWNER))
        self.assertFalse(valid_address(OWNER[:-1] + '1'))
        self.cfg['tron_signer'] = OWNER
        with self.assertRaisesRegex(ValueError, 'OWNER_MUST_DIFFER'):
            validate_site(self.root, self.cfg, ['COM9'])

    def test_missing_or_outside_template_rejected(self):
        self.cfg['navigation_steps'][0]['template'] = '../outside.png'
        with self.assertRaisesRegex(ValueError, 'TEMPLATE_NOT_FOUND_OR_OUTSIDE_ROOT'):
            validate_site(self.root, self.cfg, ['COM9'])

    def test_degenerate_servo_mapping_and_outside_image_rejected(self):
        cal = copy.deepcopy(self.cfg['calibration'])
        cal['servo_points'] = [[90, 90]] * 4
        with self.assertRaisesRegex(ValueError, 'DEGENERATE_SERVO'):
            validate_calibration(cal)
        cal = copy.deepcopy(self.cfg['calibration'])
        cal['image_points'][3] = [220, 220]
        with self.assertRaises(ValueError):
            validate_calibration(cal)

    def test_template_crop_is_exact_and_never_overwrites(self):
        actual = cv2.imread(str(self.root / 'templates' / 'menu.png'))
        np.testing.assert_array_equal(actual, self.image[:30, :30])
        with self.assertRaises(FileExistsError):
            template(self.root, 'frame.png', 'menu', [0, 0, 30, 30])

    def test_invalid_and_uninformative_roi_rejected(self):
        for roi in [[0, 0, 10, 10], [-1, 0, 30, 30], [190, 190, 30, 30]]:
            with self.assertRaises(ValueError):
                template(self.root, 'frame.png', 'bad', roi)
        cv2.imwrite(str(self.root / 'blank.png'), np.zeros_like(self.image))
        with self.assertRaisesRegex(ValueError, 'LOW_INFORMATION'):
            template(self.root, 'blank.png', 'blank', [0, 0, 30, 30])

    def test_config_write_exclusive_and_path_boundaries(self):
        write_new(self.root, 'navigation.yaml', 'first')
        with self.assertRaises(FileExistsError):
            write_new(self.root, 'navigation.yaml', 'second')
        with self.assertRaisesRegex(ValueError, 'PATH_OUTSIDE'):
            write_new(self.root, '../outside.yaml', 'bad')

    def test_camera_capture_releases_device_and_preserves_pixels(self):
        camera = MagicMock()
        camera.isOpened.return_value = True
        camera.read.return_value = (True, self.image)
        with patch('controller.site_tools.open_camera', return_value=camera):
            out = capture(self.root, 'rtsp://camera.local/live', 'frames/new.png')
        self.assertFalse(out['taps_executed'])
        np.testing.assert_array_equal(cv2.imread(out['frame']), self.image)
        camera.release.assert_called_once()

    def test_camera_failure_releases_device(self):
        camera = MagicMock()
        camera.read.return_value = (False, None)
        with patch('controller.site_tools.open_camera', return_value=camera):
            with self.assertRaisesRegex(RuntimeError, 'CAMERA_NO_FRAME'):
                capture(self.root, 'http://camera.local/live', 'frames/new.png')
        camera.release.assert_called_once()

    def test_inventory_never_opens_serial(self):
        discovery = {
            'scope': 'HOST_RUNNING_THIS_COMMAND_ONLY',
            'remote_phone_site_discovered': False,
            'controllers': [], 'cameras': [], 'errors': [],
            'actuator_model': None, 'serial_opened': False, 'taps_executed': False,
            'auto_configured': False, 'ready_for_execution': False,
        }
        with patch('controller.site_tools.ports', return_value=[]), \
                patch('controller.site_tools.discover_devices', return_value=discovery), \
                patch('serial.Serial', side_effect=AssertionError('No open')):
            out = inventory(self.root)
        self.assertFalse(out['serial_opened'])
        self.assertEqual(out['serial_ports'], [])
        self.assertIn('device_discovery', out)
        self.assertFalse(out['device_discovery']['ready_for_execution'])
        self.assertFalse(out['device_discovery']['remote_phone_site_discovered'])
        self.assertFalse(out['auto_advance'])

    def test_usb_camera_uses_explicit_index_and_reads_real_source_interface(self):
        camera = MagicMock()
        camera.read.return_value = (True, self.image)
        with patch('controller.site_tools.open_camera', return_value=camera) as opened:
            result = capture(self.root, None, 'frames/usb.png', camera_index=0)
        opened.assert_called_once_with({'camera_index': 0})
        self.assertEqual(result['image_size'], [200, 200])
        self.cfg['camera_url'] = None
        self.cfg['camera_index'] = 0
        self.assertTrue(validate_site(self.root, self.cfg, ['COM9'])['ok'])

    def test_camera_source_ambiguity_and_invalid_index_rejected(self):
        with self.assertRaisesRegex(ValueError, 'SELECT_ONE_CAMERA_SOURCE'):
            capture(self.root, self.cfg['camera_url'], 'frames/usb.png', camera_index=0)
        for value in [-1, True]:
            with self.assertRaisesRegex(ValueError, 'INVALID_CAMERA_INDEX'):
                capture(self.root, None, 'frames/usb.png', camera_index=value)

    def test_cli_draft_is_not_an_executable_configuration(self):
        initialized = subprocess.run([sys.executable, '-m', 'controller.site_tools', 'init', '--root', str(self.root)],
                                     capture_output=True, text=True, timeout=20)
        self.assertEqual(initialized.returncode, 0, initialized.stderr)
        self.assertFalse(json.loads(initialized.stdout)['navigation_config_created'])
        configured = subprocess.run([sys.executable, '-m', 'controller.site_tools', 'configure', '--root', str(self.root)],
                                    capture_output=True, text=True, timeout=20)
        self.assertEqual(configured.returncode, 2)
        self.assertFalse((self.root / 'navigation.yaml').exists())

    def test_boolean_calibration_coordinates_are_rejected(self):
        cal = copy.deepcopy(self.cfg['calibration'])
        cal['image_points'][0][0] = False
        with self.assertRaises(ValueError):
            validate_calibration(cal)

    def test_robot_probe_only_sends_ping_and_rejects_old_firmware(self):
        for answer, valid in [(b'SYNCNODE_TOUCH_V2_NO_BOOT_MOTION\n', True), (b'OK\n', False)]:
            link = MagicMock()
            link.readline.return_value = answer
            with patch('controller.robot.serial.Serial', return_value=link), patch('controller.robot.time.sleep'):
                if valid:
                    robot = Robot('COM9')
                    robot.close()
                else:
                    with self.assertRaisesRegex(RuntimeError, 'ROBOT_FIRMWARE_V2_REQUIRED'):
                        Robot('COM9')
                link.write.assert_called_once_with(b'PING\n')
                link.close.assert_called_once()

    def test_provider_ui_site_validates_allowlisted_steps_only(self):
        template(self.root, 'frame.png', 'deeplink_continue', [0, 0, 30, 30])
        template(self.root, 'frame.png', 'deeplink_continued', [40, 40, 30, 30])
        template(self.root, 'frame.png', 'provider_share_continue', [80, 80, 30, 30])
        template(self.root, 'frame.png', 'provider_share_continued', [120, 120, 30, 30])
        cfg = {
            'track': 'provider_ui_taps',
            'camera_url': 'rtsp://192.168.20.10/live',
            'serial_port': 'COM9',
            'tron_address': OWNER,
            'tron_signer': SIGNER,
            'calibration': self.cfg['calibration'],
            'output_dir': 'evidence-r564-provider-ui',
            'navigation_steps': [
                {'name': 'system_deeplink_continue',
                 'template': 'templates/deeplink_continue.png',
                 'after_template': 'templates/deeplink_continued.png'},
                {'name': 'provider_share_address_continue',
                 'template': 'templates/provider_share_continue.png',
                 'after_template': 'templates/provider_share_continued.png'},
            ],
        }
        out = validate_site(self.root, cfg, ['COM9'])
        self.assertEqual(out['track'], 'provider_ui_taps')
        self.assertFalse(out['production_e2e_success'])
        cfg['navigation_steps'][0]['name'] = 'menu'
        with self.assertRaisesRegex(ValueError, 'PROVIDER_UI_STEP_NOT_ALLOWLISTED'):
            validate_site(self.root, cfg, ['COM9'])

    def test_arm_provider_ui_flag_is_exclusive(self):
        written = arm_operator_flag(self.root, 'provider_ui')
        self.assertEqual((self.root / 'operator-approved.flag').read_text(encoding='utf-8').strip(), OPERATOR_FLAG_PROVIDER_UI)
        self.assertFalse(written['auto_advance'])
        with self.assertRaises(FileExistsError):
            arm_operator_flag(self.root, 'provider_ui')

    def test_provider_ui_init_cli_draft(self):
        initialized = subprocess.run(
            [sys.executable, '-m', 'controller.site_tools', 'init', '--track', 'provider_ui', '--root', str(self.root)],
            capture_output=True, text=True, timeout=20,
        )
        self.assertEqual(initialized.returncode, 0, initialized.stderr)
        body = json.loads(initialized.stdout)
        self.assertFalse(body['ready'])
        self.assertTrue((self.root / 'provider-ui-site-input.json').is_file())

    def test_wc_session_site_validates_allowlisted_steps_only(self):
        template(self.root, 'frame.png', 'wc_domain_continue', [0, 0, 30, 30])
        template(self.root, 'frame.png', 'wc_domain_continued', [40, 40, 30, 30])
        template(self.root, 'frame.png', 'wc_pair_continue', [80, 80, 30, 30])
        template(self.root, 'frame.png', 'wc_pair_continued', [120, 120, 30, 30])
        template(self.root, 'frame.png', 'wc_login_message_continue', [160, 10, 30, 30])
        template(self.root, 'frame.png', 'wc_login_message_continued', [10, 160, 30, 30])
        cfg = {
            'track': 'wc_session_taps',
            'camera_url': 'rtsp://192.168.20.10/live',
            'serial_port': 'COM9',
            'tron_address': OWNER,
            'tron_signer': SIGNER,
            'calibration': self.cfg['calibration'],
            'output_dir': 'evidence-r564-wc-session',
            'navigation_steps': [
                {'name': 'wc_domain_continue',
                 'template': 'templates/wc_domain_continue.png',
                 'after_template': 'templates/wc_domain_continued.png'},
                {'name': 'wc_pair_continue',
                 'template': 'templates/wc_pair_continue.png',
                 'after_template': 'templates/wc_pair_continued.png'},
                {'name': 'wc_login_message_continue',
                 'template': 'templates/wc_login_message_continue.png',
                 'after_template': 'templates/wc_login_message_continued.png'},
            ],
        }
        out = validate_site(self.root, cfg, ['COM9'])
        self.assertEqual(out['track'], 'wc_session_taps')
        self.assertFalse(out['production_e2e_success'])
        cfg['navigation_steps'][0]['name'] = 'menu'
        with self.assertRaisesRegex(ValueError, 'WC_SESSION_STEP_NOT_ALLOWLISTED'):
            validate_site(self.root, cfg, ['COM9'])

    def test_arm_wc_session_flag_is_exclusive(self):
        written = arm_operator_flag(self.root, 'wc_session')
        self.assertEqual(
            (self.root / 'operator-approved.flag').read_text(encoding='utf-8').strip(),
            OPERATOR_FLAG_WC_SESSION,
        )
        self.assertFalse(written['auto_advance'])
        with self.assertRaises(FileExistsError):
            arm_operator_flag(self.root, 'wc_session')

    def test_wc_session_init_cli_draft(self):
        initialized = subprocess.run(
            [sys.executable, '-m', 'controller.site_tools', 'init', '--track', 'wc_session', '--root', str(self.root)],
            capture_output=True, text=True, timeout=20,
        )
        self.assertEqual(initialized.returncode, 0, initialized.stderr)
        body = json.loads(initialized.stdout)
        self.assertFalse(body['ready'])
        self.assertTrue((self.root / 'wc-session-site-input.json').is_file())
