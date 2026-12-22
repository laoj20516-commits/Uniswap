import unittest
from detection import *
from mock_wallet import MockWallet
from scheduler import Scheduler
from threading import Event
class V08(unittest.TestCase):
    def test_rules(self):
        for module,(good,bad) in fixtures().items():
            self.assertEqual(evaluate(module,good),'PASS'); self.assertEqual(evaluate(module,bad),'ALERT')
    def test_unknown(self): self.assertEqual(evaluate('unknown',{}),'BLOCK')
    def test_missing(self): self.assertEqual(evaluate('permission',{}),'BLOCK')
    def test_csp(self): self.assertFalse(csp_valid(POLICY+"; script-src *"))
    def test_sri(self): self.assertNotEqual(sri(b'a'),sri(b'b'))
    def test_redaction(self): self.assertEqual(redact({'x':[MARKER]}),{'x':['[REDACTED]']})
    def test_wallet(self):
        w=MockWallet(); self.addCleanup(w.close); self.assertFalse(w.transfer(10)); self.assertTrue(w.transfer(10,True)); self.assertTrue(w.transfer(10,True)); self.assertEqual(w.balance,980)
    def test_wallet_invalid(self):
        w=MockWallet(); self.addCleanup(w.close); self.assertFalse(w.transfer(-1,True))
    def test_cancel(self):
        s=Scheduler(); e=Event(); s.start(lambda _:e.set(),.1); s.stop(); s.thread.join(1); self.assertFalse(e.is_set())
    def test_schedule(self):
        s=Scheduler(); e=Event(); s.start(lambda _:e.set(),.01); self.assertTrue(e.wait(1)); s.thread.join(1)
