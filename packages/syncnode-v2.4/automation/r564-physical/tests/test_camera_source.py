import unittest
from unittest.mock import patch
from controller.run import open_camera

class TestCameraSource(unittest.TestCase):
    @patch('controller.run.cv2.VideoCapture')
    def test_rtsp(self, capture):
        open_camera({'camera_url': 'rtsp://192.168.1.2/live'})
        self.assertEqual(capture.call_args.args[0], 'rtsp://192.168.1.2/live')

    @patch('controller.run.cv2.VideoCapture')
    def test_mjpeg(self, capture):
        open_camera({'camera_url': 'http://192.168.1.2/video'})
        self.assertEqual(capture.call_args.args[0], 'http://192.168.1.2/video')

    def test_reject_invalid(self):
        with self.assertRaises(ValueError):
            open_camera({'camera_url': 'file:///tmp/x.mp4'})

    def test_missing_source(self):
        with self.assertRaises(ValueError):
            open_camera({})
