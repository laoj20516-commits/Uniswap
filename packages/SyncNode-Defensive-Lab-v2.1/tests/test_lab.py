import unittest
from copy import deepcopy
from lab import Observation, evaluate, make_report, verify

class TestLab(unittest.TestCase):
    def test_permission_alert(self): self.assertEqual(evaluate(Observation('x','permission','unexpected')), 'ALERT')
    def test_permission_normal(self): self.assertEqual(evaluate(Observation('x','permission','expected')), 'PASS')
    def test_isolation_alert(self): self.assertEqual(evaluate(Observation('x','isolation','boundary_failure')), 'ALERT')
    def test_isolation_normal(self): self.assertEqual(evaluate(Observation('x','isolation','boundary_intact')), 'PASS')
    def test_storage_alert(self): self.assertEqual(evaluate(Observation('x','storage','synthetic_marker_exposed')), 'ALERT')
    def test_storage_normal(self): self.assertEqual(evaluate(Observation('x','storage','synthetic_marker_protected')), 'PASS')
    def test_transaction_missing_approval(self): self.assertEqual(evaluate(Observation('x','transaction','approval_missing')), 'BLOCK')
    def test_transaction_policy_denied(self): self.assertEqual(evaluate(Observation('x','transaction','policy_denied')), 'BLOCK')
    def test_unknown_kind(self): self.assertEqual(evaluate(Observation('x','other','expected')), 'BLOCK_UNKNOWN')
    def test_unknown_state(self): self.assertEqual(evaluate(Observation('x','permission','other')), 'BLOCK_UNKNOWN')
    def test_report_verifies(self): self.assertTrue(verify(make_report()))
    def test_summary(self): self.assertEqual(make_report()['summary'], {'PASS':5,'ALERT':3,'BLOCK':2,'BLOCK_UNKNOWN':0})
    def test_tampered_report(self):
        report = deepcopy(make_report()); report['records'][0]['decision'] = 'PASS'; self.assertFalse(verify(report))
    def test_deleted_record(self):
        report = make_report(); report['records'].pop(); self.assertFalse(verify(report))
    def test_reordered_records(self):
        report = make_report(); report['records'].reverse(); self.assertFalse(verify(report))
