import unittest,tempfile,shutil
from pathlib import Path
from mock_wallet import MockWallet
from privacy import contains,redact,MARKERS
from integrity import verify_assets,ASSETS
class V09(unittest.TestCase):
    def test_persistence(self):
        with tempfile.TemporaryDirectory() as d:
            p=str(Path(d)/'wallet.db'); w=MockWallet(p); self.assertTrue(w.transfer(10,True)); w.close(); w=MockWallet(p); self.assertEqual(w.balance,990); w.close()
    def test_limit(self):
        w=MockWallet()
        for _ in range(10): self.assertTrue(w.transfer(10,True))
        self.assertFalse(w.transfer(1,True)); w.close()
    def test_markers(self):
        for m in MARKERS:
            self.assertTrue(contains({m:[m]})); self.assertFalse(contains(redact({m:[m]})))
    def test_integrity(self):
        base=Path(__file__).resolve().parents[1]
        verify_assets(base)
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)
            for n in (*ASSETS,'release-integrity.json'): shutil.copy(base/n,p/n)
            (p/'app.js').write_text('changed')
            with self.assertRaises(ValueError): verify_assets(p)
