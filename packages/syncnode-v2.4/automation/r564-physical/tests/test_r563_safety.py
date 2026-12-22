import copy, unittest
from controller.r563_safety import validate_config, within_polygon

CFG={'confidence':.94,'stable_frames':5,'step_timeout':25,'cooldown_seconds':2,
'calibration':{'image_points':[[100,100],[900,100],[100,1700],[900,1700]],
               'servo_points':[[30,40],[140,40],[30,140],[140,140]]},
'navigation_steps':[{'name':'open_app_menu','template':'templates/menu.png','after_template':'templates/menu_opened.png'}]}

class SafetyTests(unittest.TestCase):
 def test_valid(self): self.assertEqual(len(validate_config(copy.deepcopy(CFG))),1)
 def test_sensitive_name(self):
  for name in ['export_keys','approve_wallet','send_transaction','grant_access']:
   c=copy.deepcopy(CFG);c['navigation_steps'][0]['name']=name
   with self.subTest(name=name),self.assertRaises(ValueError):validate_config(c)
 def test_sensitive_template(self):
  c=copy.deepcopy(CFG);c['navigation_steps'][0]['template']='templates/password.png'
  with self.assertRaises(ValueError):validate_config(c)
 def test_confidence(self):
  c=copy.deepcopy(CFG);c['confidence']=.7
  with self.assertRaises(ValueError):validate_config(c)
 def test_duplicate(self):
  c=copy.deepcopy(CFG);c['navigation_steps']*=2
  with self.assertRaises(ValueError):validate_config(c)
 def test_outside_polygon(self):
  poly=[[100,100],[900,100],[900,1700],[100,1700]]
  self.assertTrue(within_polygon((500,500),poly))
  self.assertFalse(within_polygon((50,500),poly))
 def test_identical_templates(self):
  c=copy.deepcopy(CFG);c['navigation_steps'][0]['after_template']=c['navigation_steps'][0]['template']
  with self.assertRaises(ValueError):validate_config(c)

if __name__=='__main__':unittest.main()
