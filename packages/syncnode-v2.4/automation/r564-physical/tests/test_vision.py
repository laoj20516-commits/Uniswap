import unittest
import numpy as np
import cv2
from controller.vision import locate, image_to_servo

class TestVision(unittest.TestCase):
    def test_calibration(self):
        src = [[0,0],[100,0],[0,100],[100,100]]
        dst = [[10,20],[110,20],[10,120],[110,120]]
        x,y = image_to_servo((50,50), src, dst)
        self.assertAlmostEqual(x,60,places=3)
        self.assertAlmostEqual(y,70,places=3)

    def test_template(self):
        rng = np.random.default_rng(42)
        img = rng.integers(0,256,(250,250,3),dtype=np.uint8)
        tpl = img[80:120,60:140].copy()
        x,y,score = locate(img,tpl,0.99)
        self.assertEqual((x,y),(100,100))
        self.assertGreater(score,0.99)

    def test_missing(self):
        self.assertIsNone(locate(None,None,0.9))

if __name__ == '__main__': unittest.main()
