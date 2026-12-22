import unittest
from unittest.mock import patch
from acceptance import report, check, digest
from run_docker_acceptance import report_pass, execution_pass

class FinalGateTests(unittest.TestCase):
    def good(self):
        ids=['NON_ROOT','NO_EFFECTIVE_CAPS','NO_NEW_PRIVILEGES','ROOT_READ_ONLY']
        with patch('acceptance.runtime_checks', return_value=[check(i,True,True,'RUNTIME_HARDENING') for i in ids]+[check('NO_NON_LOOPBACK_INTERFACES',['lo'],['lo'],'RUNTIME_HARDENING')]), patch('acceptance.own_marker_checks', return_value=[check(i,True,True,'LOCAL_OS') for i in ('LOCAL_MARKER_READ','LOCAL_MARKER_DENIED')]):
            return report(True)
    def seal(self,r):
        r.pop('report_sha256',None); r['report_sha256']=digest(r); return r
    def payload(self):
        return {'runtime':self.good(),'tests':{'run':55,'failures':0,'errors':0,'skipped':0,'unexpected_successes':0,'expected_failures':0,'successful':True}}
    def test_good_fixture(self): self.assertTrue(execution_pass(self.payload()))
    def test_fake_expected(self):
        r=self.good(); r['checks'][0].update(observed='FAKE',expected='FAKE'); self.assertFalse(report_pass(self.seal(r)))
    def test_wrong_summary(self):
        r=self.good(); r['summary']['PASS']=17; self.assertFalse(report_pass(self.seal(r)))
    def test_forged_runtime_expectation(self):
        r=self.good(); c=next(c for c in r['checks'] if c['id']=='ROOT_READ_ONLY'); c.update(observed=False,expected=False); self.assertFalse(report_pass(self.seal(r)))
    def test_too_few_tests(self):
        p=self.payload(); p['tests']['run']=54; self.assertFalse(execution_pass(p))
    def test_skipped_test(self):
        p=self.payload(); p['tests']['skipped']=1; self.assertFalse(execution_pass(p))
    def test_missing_test_report(self): self.assertFalse(execution_pass({'runtime':self.good()}))
    def test_tampering(self):
        p=self.payload(); p['runtime']['time_utc']='changed'; self.assertFalse(execution_pass(p))
