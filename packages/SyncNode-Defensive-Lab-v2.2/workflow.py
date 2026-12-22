"""End-to-end synthetic B01 workflow. No device, browser credential, or chain access."""
import secrets, time
from detection import fixtures, evaluate
from mock_keystore import MockKeystore
from mock_wallet import MockWallet
from lab import digest
from b01_monitors import run_monitors

MODULE_IDS={n:f'B01-E{i:02}' for i,n in enumerate(fixtures(),1)}
class B01Workflow:
 def __init__(self): self.keystore=MockKeystore(); self.wallets={'A':MockWallet(), 'B':MockWallet()}
 def close(self):
  for wallet in self.wallets.values(): wallet.close()
 def run(self, scenario='A', seed=None):
  if scenario not in ('A','B'): raise ValueError('scenario must be A or B')
  seed=seed if seed is not None else secrets.randbits(32)
  rows=[]
  for name,pair in fixtures().items():
   if scenario=='A' and name=='input_privacy': continue
   if scenario=='B' and name=='wallet_storage': continue
   for label,obs,expected in zip(('control','synthetic_threat'),pair,('PASS','ALERT')):
    rows.append({'module':MODULE_IDS[name],'rule':name,'scenario':scenario,'case':label,'decision':evaluate(name,obs),'expected':expected,'status':'PASS' if evaluate(name,obs)==expected else 'FAIL','synthetic':True})
  wallet=self.wallets[scenario]
  transfer=wallet.transfer(1,approved=True)
  wallet.transfer_asset('TRX',1000000,approved=True)
  wallet.transfer_asset('USDT-TRC20',250000,approved=True)
  ks_denied=False
  try: self.keystore.read_metadata('missing')
  except PermissionError: ks_denied=True
  self.keystore.unlock('LAB-ONLY-UNLOCK'); self.keystore.put_canary(); self.keystore.lock()
  monitor_report=run_monitors(scenario)
  body={'monitor_report':monitor_report,'baseline':'B01','version':'1.0','scenario':scenario,'seed':seed,'started_at':time.time(),'records':rows,'wallet':wallet.snapshot(),'assets':wallet.asset_snapshot(),'simulated_transfer':transfer,'keystore':self.keystore.snapshot(),'keystore_locked_access_denied':ks_denied,'scope':'SYNTHETIC_ONLY'}
  body['summary']={'total':len(rows),'passed':sum(x['status']=='PASS' for x in rows),'failed':sum(x['status']=='FAIL' for x in rows)}
  body['sha256']=digest(body); return body
