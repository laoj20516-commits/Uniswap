import unittest
from unittest.mock import patch
from copy import deepcopy
from acceptance import check, rule_checks, report, verify_checksum

class AcceptanceTests(unittest.TestCase):
    def test_all_fixed_rules(self): self.assertEqual(len(rule_checks()), 10); self.assertTrue(all(x['status']=='PASS' for x in rule_checks()))
    def test_mismatch_fails(self): self.assertEqual(check('x',False,True,'test')['status'],'FAIL')
    def test_match_passes(self): self.assertEqual(check('x',True,True,'test')['status'],'PASS')
    @patch('acceptance.runtime_checks', return_value=[{'status':'FAIL'}])
    @patch('acceptance.own_marker_checks', return_value=[{'status':'PASS'}])
    def test_local_does_not_claim_runtime_pass(self,a,b):
        r=report(); self.assertEqual(r['acceptance'],'PASS'); self.assertEqual(r['summary']['FAIL'],1)
    @patch('acceptance.runtime_checks', return_value=[{'status':'FAIL'}])
    @patch('acceptance.own_marker_checks', return_value=[{'status':'PASS'}])
    def test_strict_runtime_fails(self,a,b): self.assertEqual(report(True)['acceptance'],'FAIL')
    @patch('acceptance.runtime_checks', return_value=[{'status':'SKIP'}])
    @patch('acceptance.own_marker_checks', return_value=[{'status':'PASS'}])
    def test_strict_skip_fails(self,a,b): self.assertEqual(report(True)['acceptance'],'FAIL')
    @patch('acceptance.runtime_checks', return_value=[{'status':'PASS'}])
    @patch('acceptance.own_marker_checks', return_value=[{'status':'SKIP'}])
    def test_strict_local_skip_fails(self,a,b): self.assertEqual(report(True)['acceptance'],'FAIL')
    @patch('acceptance.runtime_checks', return_value=[{'status':'PASS'}])
    @patch('acceptance.own_marker_checks', return_value=[{'status':'PASS'}])
    def test_strict_incomplete_passes_rejected(self,a,b): self.assertEqual(report(True)['acceptance'],'FAIL')
    @patch('acceptance.own_marker_checks', return_value=[{'status':'FAIL'}])
    def test_local_failure_is_fatal(self,a): self.assertEqual(report()['acceptance'],'FAIL')
    def test_checksum(self): self.assertTrue(verify_checksum(report()))
    def test_checksum_mutation(self):
        r=deepcopy(report()); r['acceptance']='TAMPERED'; self.assertFalse(verify_checksum(r))
    def test_checksum_non_object(self): self.assertFalse(verify_checksum([]))
