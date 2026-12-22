"""Offline defensive regression: fictional observations only, no device access."""
import json
from pathlib import Path
from detection import fixtures, evaluate
from lab import digest
from privacy import redact

MODULE_IDS = {name: f'B01-E{i:02}' for i,name in enumerate(fixtures(),1)}

def report():
    rows=[]
    for scenario in ('A','B'):
        for name,pair in fixtures().items():
            if scenario=='A' and name=='input_privacy': continue
            for label,observation,expected in zip(('control','negative'),pair,('PASS','ALERT')):
                actual=evaluate(name,observation)
                rows.append({'scenario':scenario,'module':MODULE_IDS[name], 'control':label,
                             'observation':redact(observation),'expected':expected,'decision':actual,
                             'status':'PASS' if actual==expected else 'FAIL'})
    body={'baseline':'B01','baseline_state':'PROVISIONAL','scope':'SYNTHETIC_ONLY',
          'records':rows,'levels':{'L1':'NOT TESTED','L2':'PASS' if all(r['status']=='PASS' for r in rows) else 'FAIL',
          'L3':'NOT TESTED','L4':'NOT TESTED','L5':'NOT TESTED','FINAL':'PENDING'}}
    return {**body,'sha256':digest(body)}

def verify(value):
    return value==report()

if __name__=='__main__':
    result=report(); out=Path('evidence/b01'); out.mkdir(parents=True,exist_ok=True)
    (out/'report.json').write_text(json.dumps(result,indent=2),encoding='utf-8')
    print(json.dumps(result,indent=2))
    raise SystemExit(result['levels']['L2']!='PASS')
