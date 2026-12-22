import unittest
from workflow import B01Workflow
from mock_keystore import MockKeystore
from mock_wallet import MockWallet
from audit import AuditLog
from tempfile import TemporaryDirectory
from pathlib import Path

class V10Tests(unittest.TestCase):
 def test_a_and_b_workflows(self):
  w=B01Workflow()
  self.addCleanup(w.close)
  for scenario in ('A','B'):
   r=w.run(scenario,seed=7)
   self.assertEqual(r['summary']['failed'],0)
   self.assertTrue(r['keystore_locked_access_denied'])
   self.assertEqual(r['assets']['ledger_count'],2)
 def test_keystore_denies_locked_and_allows_metadata_when_unlocked(self):
  k=MockKeystore()
  with self.assertRaises(PermissionError): k.read_metadata('x')
  self.assertTrue(k.unlock('LAB-ONLY-UNLOCK'))
  k.put_canary('x'); self.assertEqual(len(k.read_metadata('x')['digest']),64)
  k.lock()
  with self.assertRaises(PermissionError): k.read_metadata('x')
 def test_wallet_asset_allowlist_and_lock(self):
  w=MockWallet()
  self.addCleanup(w.close)
  self.assertFalse(w.transfer_asset('BTC',1,approved=True))
  self.assertTrue(w.transfer_asset('TRX',1,approved=True))
  w.set_locked(); self.assertFalse(w.transfer_asset('USDT-TRC20',1,approved=True))
 def test_audit_hash_chain(self):
  with TemporaryDirectory() as d:
   a=AuditLog(str(Path(d)/'a.jsonl')); a.append('one',{'x':1}); a.append('two',{'x':2}); self.assertTrue(a.verify())
   with open(a.path,'a') as f:f.write('{}\n')
   self.assertFalse(a.verify())
if __name__=='__main__': unittest.main()
