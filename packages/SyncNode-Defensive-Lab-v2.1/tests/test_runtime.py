import unittest
from unittest.mock import patch
from types import SimpleNamespace
import acceptance as a

class RuntimeTests(unittest.TestCase):
    def test_exact_gate(self):
        self.assertTrue(a.strict_pass([{'id':i,'status':'PASS'} for i in a.EXPECTED_IDS]))
    def test_duplicate(self):
        rows=[{'id':i,'status':'PASS'} for i in a.EXPECTED_IDS]
        self.assertFalse(a.strict_pass(rows+[rows[0]]))
    def test_missing(self):
        self.assertFalse(a.strict_pass([]))
    def test_skip(self):
        rows=[{'id':i,'status':'PASS'} for i in a.EXPECTED_IDS]
        rows[0]['status']='SKIP'; self.assertFalse(a.strict_pass(rows))
    def test_probe_error(self):
        def broken(): raise OSError('unavailable')
        self.assertEqual(a.probe('x', broken, True)['status'],'FAIL')
    @patch('acceptance.socket.if_nameindex', return_value=[(1,'lo')])
    def test_loopback(self,m): self.assertEqual(a.interface_names(),['lo'])
    @patch('acceptance.socket.if_nameindex', return_value=[(1,'lo'),(2,'eth0')])
    def test_extra_interface(self,m): self.assertNotEqual(a.interface_names(),['lo'])
    @patch('acceptance.socket.if_nameindex', return_value=[])
    def test_empty_inventory(self,m): self.assertRaises(ValueError,a.interface_names)
    @patch('acceptance.platform.system',return_value='Linux')
    @patch('acceptance.os.geteuid',return_value=65534,create=True)
    @patch('acceptance.proc_status',return_value={'CapEff':'0','NoNewPrivs':'1'})
    @patch('acceptance.os.statvfs',return_value=SimpleNamespace(f_flag=1),create=True)
    @patch('acceptance.os.ST_RDONLY',1,create=True)
    @patch('acceptance.interface_names',return_value=['lo'])
    def test_hardened_fixture(self,*m):
        self.assertTrue(all(r['status']=='PASS' for r in a.runtime_checks()))
    @patch('acceptance.platform.system',return_value='Linux')
    @patch('acceptance.proc_status',return_value={})
    def test_missing_proc_fields(self,*m):
        rows={r['id']:r for r in a.runtime_checks()}
        self.assertEqual(rows['NO_NEW_PRIVILEGES']['status'],'FAIL')
        self.assertEqual(rows['NO_EFFECTIVE_CAPS']['status'],'FAIL')
