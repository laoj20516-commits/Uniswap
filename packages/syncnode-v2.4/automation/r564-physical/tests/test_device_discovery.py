import unittest
from types import SimpleNamespace
from unittest.mock import patch

from controller.device_discovery import discover_devices


class DiscoveryTests(unittest.TestCase):
    def test_metadata_routes_to_existing_adapters_without_claiming_model_or_readiness(self):
        port = SimpleNamespace(device='COM4', vid=0x1A86, pid=0x7523,
                               manufacturer='USB Serial', product=None, description='USB bridge')
        with patch('controller.device_discovery.list_ports.comports', return_value=[port]), \
                patch('controller.device_discovery.windows_cameras', return_value=([
                    {'FriendlyName': 'UVC Camera', 'Status': 'OK'}], None)):
            report = discover_devices()
        self.assertEqual(report['controllers'][0]['vid'], '1A86')
        self.assertFalse(report['controllers'][0]['model_verified'])
        self.assertIsNone(report['actuator_model'])
        self.assertIsNone(report['cameras'][0]['camera_index'])
        self.assertFalse(report['ready_for_execution'])
        self.assertFalse(report['remote_phone_site_discovered'])

    def test_no_devices_is_not_execution_ready(self):
        with patch('controller.device_discovery.list_ports.comports', return_value=[]), \
                patch('controller.device_discovery.windows_cameras', return_value=([], None)):
            report = discover_devices()
        self.assertEqual(report['controllers'], [])
        self.assertFalse(report['auto_configured'])
        self.assertFalse(report['serial_opened'])
        self.assertFalse(report['taps_executed'])

    def test_failures_redacted_and_reported(self):
        with patch('controller.device_discovery.list_ports.comports', side_effect=OSError('secret')), \
                patch('controller.device_discovery.windows_cameras', side_effect=OSError('secret')):
            report = discover_devices()
        self.assertEqual(len(report['errors']), 2)
        self.assertNotIn('secret', str(report))
