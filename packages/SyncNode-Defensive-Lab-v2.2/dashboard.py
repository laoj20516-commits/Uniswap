"""Loopback controller, optionally published at one HTTPS origin. Fixed jobs, no arbitrary commands or wallet inputs."""
import json, secrets, threading, subprocess, sys, hmac
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from replay import report, MODULES
from b01 import report as b01_report
from lab import make_report
from mock_wallet import MockWallet
from scheduler import Scheduler
from integrity import verify_assets
from privacy import redact
from workflow import B01Workflow
from audit import AuditLog
from report import make_pdf
from b01_monitors import run_monitors
import v21_dashboard
import os
from public_access import AccessPolicy, parse_public_origin
ACCESS=AccessPolicy(parse_public_origin(os.environ.get('SYNCNODE_LAB_PUBLIC_ORIGIN')))
WORKFLOW=B01Workflow() if __name__ != "__mp_main__" else None
AUDIT=AuditLog(str(Path(__file__).resolve().parent / 'evidence/b01/audit.jsonl'))
B01_LAST=None
SCHED=Scheduler()
BASE=Path(__file__).resolve().parent
WALLET=MockWallet(str(BASE/'demo-ledger.sqlite')) if __name__ != '__mp_main__' else None
TOKEN=secrets.token_urlsafe(32)
LOCK=threading.Lock()
STATE={'status':'IDLE','result':None,'audit':[],'wallet':WALLET.snapshot() if WALLET else None,'replay':None}
def finish_replay(cancel):
    with LOCK:
        if not cancel.is_set():
            STATE['replay']=report()
            STATE['audit'].append({'event':'scheduled synthetic replay','report':STATE['replay']})
            STATE['status']='PASS'

def run():
    try:
        p=subprocess.run([sys.executable,'run_docker_acceptance.py'],cwd=BASE,capture_output=True,text=True)
        result=json.loads(p.stdout)
        with LOCK: STATE.update(status='PASS' if p.returncode==0 and result.get('status')=='PASS' else 'FAIL',result=result)
    except Exception:
        with LOCK: STATE.update(status='FAIL',result={'reason':'runner failed'})
class Handler(BaseHTTPRequestHandler):
    def send_data(self,data,code=200,html=False):
        b=data.encode() if html else json.dumps(redact(data),ensure_ascii=False).encode()
        self.send_response(code); self.send_header('Content-Type','text/html; charset=utf-8' if html else 'application/json; charset=utf-8'); self.send_header('Cache-Control','no-store'); self.send_header('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"); self.send_header('Content-Length',str(len(b))); self.end_headers(); self.wfile.write(b)
    def authorized(self):
        return ACCESS.host_allowed(self.headers.get('Host')) and hmac.compare_digest(self.headers.get('X-Lab-Token','').encode(),TOKEN.encode())
    def do_GET(self):
        if self.path=='/api/download/pdf' and ACCESS.host_allowed(self.headers.get('Host')) and self.authorized():
            pdf=BASE/'evidence/b01/acceptance.pdf'
            if not pdf.exists(): return self.send_data({'error':'generate PDF first'},404)
            data=pdf.read_bytes(); self.send_response(200); self.send_header('Content-Type','application/pdf'); self.send_header('Content-Disposition','attachment; filename=SyncNode-B01-v1.0.pdf'); self.send_header('Content-Length',str(len(data))); self.end_headers(); self.wfile.write(data); return
        if self.path in ('/app.js','/app.css') and ACCESS.host_allowed(self.headers.get('Host')):
            b=(BASE/self.path[1:]).read_bytes(); self.send_response(200); self.send_header('Content-Type','text/javascript' if self.path.endswith('.js') else 'text/css'); self.send_header('Content-Length',str(len(b))); self.end_headers(); self.wfile.write(b); return
        if self.path=='/' and ACCESS.host_allowed(self.headers.get('Host')):
            return self.send_data((BASE/'dashboard.html').read_text(encoding='utf-8').replace('__TOKEN__',TOKEN).replace('__SRI__',verify_assets(BASE)['app.js']),html=True)
        if not self.authorized(): return self.send_data({'error':'denied'},403)
        if self.path in ('/api/v21/status', '/api/v22/status') or self.path.startswith(('/api/v21/evidence/', '/api/v22/evidence/', '/api/v22/journal/')):
            return v21_dashboard.get(self)
        with LOCK:
            routes={'/api/b01':b01_report(),'/api/b01/monitors':(B01_LAST or {}).get('monitor_report') or {'status':'NOT_RUN','scope':'SYNTHETIC_ONLY'},'/api/b01/status':{'baseline':'B01','version':'1.0','scenarios':['A','B'],'defense_rules':7,'monitor_modules':10,'last_run':B01_LAST},'/api/status':STATE,'/api/modules':MODULES,'/api/lab/results':STATE['replay'] or {'records':[]},'/api/security/isolation':STATE['result'],'/api/audit':STATE['audit'],'/api/evidence':make_report(),'/api/report':{'replay':STATE['replay'],'docker':STATE['result'],'b01':B01_LAST}}
            return self.send_data(routes.get(self.path,{'error':'not found'}),200 if self.path in routes else 404)
    def do_POST(self):
        if not self.authorized() or not ACCESS.origin_allowed(self.headers.get('Origin')): return self.send_data({'error':'denied'},403)
        if self.headers.get('Transfer-Encoding') or self.headers.get('Content-Length','0')!='0': return self.send_data({'error':'no input accepted'},400)
        if self.path.startswith(('/api/v21/', '/api/v22/')):
            with LOCK:
                if self.path in ('/api/v21/shutdown', '/api/v22/shutdown') and STATE['status'] == 'RUNNING':
                    return self.send_data({'error':'Docker acceptance running'},409)
                return v21_dashboard.post(self)
        with LOCK:
            if self.path=='/api/lab/start':
                if STATE['status'] in ('RUNNING','REPLAY_RUNNING'): return self.send_data({'error':'busy'},409)
                STATE.update(status='RUNNING',result=None); threading.Thread(target=run,daemon=True).start()
            elif self.path=='/api/lab/replay':
                if STATE['status']=='RUNNING' or not SCHED.start(finish_replay): return self.send_data({'error':'busy'},409)
                STATE['status']='REPLAY_RUNNING'
                STATE['replay']=None
            elif self.path in ('/api/b01/run/A','/api/b01/run/B'):
                global B01_LAST
                scenario=self.path.rsplit('/',1)[-1]
                B01_LAST=WORKFLOW.run(scenario)
                STATE['status']='B01_COMPLETE'
                AUDIT.append('b01_scenario_completed',{'scenario':scenario,'sha256':B01_LAST['sha256']})
                STATE['audit'].append({'event':'B01 scenario completed','scenario':scenario})
            elif self.path=='/api/b01/pdf':
                if not B01_LAST: return self.send_data({'error':'run a scenario first'},409)
                try: make_pdf(B01_LAST)
                except RuntimeError as exc: return self.send_data({'error':str(exc)},503)
            elif self.path=='/api/wallet/demo':
                if not WALLET.transfer(10,approved=True): return self.send_data({'error':'demo limit'},409)
                STATE['wallet']=WALLET.snapshot(); STATE['audit'].append({'event':'simulated transfer','units':10})
            elif self.path=='/api/lab/stop':
                if STATE['status']=='RUNNING': return self.send_data({'error':'Docker acceptance must finish cleanup; replay cancellation only'},409)
                SCHED.stop(); STATE['status']='CANCELLED'; STATE['audit'].append({'event':'replay cancelled'})
            else: return self.send_data({'error':'not found'},404)
            return self.send_data(STATE)
if __name__=='__main__':
    verify_assets(BASE)
    with ThreadingHTTPServer(("127.0.0.1", 8765), Handler) as server:
        runtime = v21_dashboard.open_runtime()
        try:
            print("http://127.0.0.1:8765", flush=True)
            server.serve_forever()
        finally:
            server.server_close()
            runtime.close()
            WORKFLOW.close()
            WALLET.close()
