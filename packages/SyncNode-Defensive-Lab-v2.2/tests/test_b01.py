import unittest
from unittest.mock import patch
from b01 import report,verify
class B01Tests(unittest.TestCase):
    def test_coverage(self):
        r=report(); self.assertEqual(len(r['records']),26); self.assertEqual(len({x['module'] for x in r['records']}),7)
    def test_levels(self):
        r=report(); self.assertEqual(r['levels']['L2'],'PASS'); self.assertEqual(r['levels']['L5'],'NOT TESTED'); self.assertEqual(r['levels']['FINAL'],'PENDING')
    def test_fail(self):
        with patch('b01.evaluate',return_value='PASS'): self.assertEqual(report()['levels']['L2'],'FAIL')
    def test_tamper(self):
        r=report(); self.assertTrue(verify(r)); r['levels']['L5']='PASS'; self.assertFalse(verify(r))
