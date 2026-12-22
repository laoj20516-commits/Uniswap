import unittest
from replay import report, verify, MODULES
class ReplayTests(unittest.TestCase):
    def test_count(self): self.assertEqual(len(report()['records']),14)
    def test_integrity(self): self.assertTrue(verify(report()))
    def test_tamper(self):
        r=report(); r['records'][0]['decision']='ALERT'; self.assertFalse(verify(r))

def make_test(module):
    def test(self):
        rows=[r for r in report()['records'] if r['module']==module]
        self.assertEqual([r['decision'] for r in rows],['PASS','ALERT'])
        self.assertTrue(all(r['synthetic'] for r in rows))
    return test
for module in MODULES: setattr(ReplayTests,'test_'+module,make_test(module))
