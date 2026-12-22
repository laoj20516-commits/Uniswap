import unittest
from unittest.mock import patch, MagicMock
from tempfile import TemporaryDirectory
from pathlib import Path
from controller.hardware_probe import probe

class TestProbe(unittest.TestCase):
    def test_no_camera_no_robot_is_not_ready(self):
        cam = MagicMock()
        cam.isOpened.return_value = False
        with TemporaryDirectory() as tmp, patch('controller.hardware_probe.open_camera', return_value=cam), patch('controller.robot.Robot', side_effect=OSError('no serial device')):
            report = probe({'camera_url':'rtsp://127.0.0.1/live','serial_port':'COM999'}, Path(tmp))
            self.assertFalse(report['ready'])
            self.assertFalse(report['camera'])
            self.assertFalse(report['robot'])
            self.assertTrue((Path(tmp)/'hardware-probe.json').exists())

if __name__ == '__main__': unittest.main()
