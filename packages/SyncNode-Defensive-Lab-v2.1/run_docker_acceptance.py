"""Offline lab acceptance. Never launches a runtime container before checking its policy."""
import json
import subprocess
import shutil
import sys
import uuid
from datetime import datetime, timezone
from pathlib import Path
from acceptance import verify_checksum, strict_pass, EXPECTED
from lab import verify
from rbp import verify as verify_rbp
BASE = Path(__file__).resolve().parent

def report_pass(r):
    expected = {**EXPECTED, **dict.fromkeys(('AUDIT_CONSISTENCY','LOCAL_MARKER_READ',
        'LOCAL_MARKER_DENIED','NON_ROOT','NO_EFFECTIVE_CAPS','NO_NEW_PRIVILEGES','ROOT_READ_ONLY'),True),
        'NO_NON_LOOPBACK_INTERFACES':['lo']}
    try:
        return (isinstance(r,dict) and r.get('version')=='0.5'
                and r.get('scope')=='DEFENSIVE_OFFLINE_ONLY'
                and r.get('mode')=='STRICT_RUNTIME' and r.get('acceptance')=='PASS'
                and verify_checksum(r) and verify(r.get('synthetic_audit'))
                and isinstance(r.get('checks'),list) and strict_pass(r['checks'])
                and r.get('summary')=={'PASS':len(expected),'FAIL':0,'SKIP':0}
                and all(type(c.get('observed')) is type(expected[c['id']])
                        and c['observed']==c.get('expected')==expected[c['id']]
                        for c in r['checks']))
    except (TypeError,KeyError,AttributeError,ValueError):
        return False

def execution_pass(payload):
    if not isinstance(payload,dict): return False
    t=payload.get('tests')
    return (isinstance(t,dict) and type(t.get('run')) is int and t['run']>=55
            and all(type(t.get(k)) is int and t[k]==0 for k in
                    ('failures','errors','skipped','unexpected_successes','expected_failures'))
            and t.get('successful') is True and report_pass(payload.get('runtime')))

def host_checks(obj):
    """Inspect only our own newly created container; missing fields fail closed."""
    h=obj.get('HostConfig') or {}; c=obj.get('Config') or {}
    return {
        'readonly_root': h.get('ReadonlyRootfs') is True,
        'network_none': h.get('NetworkMode') == 'none',
        'non_root_user': c.get('User') == '65534:65534',
        'no_privileged': h.get('Privileged') is False,
        'drop_all_caps': 'ALL' in (h.get('CapDrop') or []) and not h.get('CapAdd'),
        'no_new_privileges': any(v in ('no-new-privileges','no-new-privileges:true','no-new-privileges=true') for v in (h.get('SecurityOpt') or [])),
        'no_host_mounts': 'Mounts' in obj and isinstance(obj['Mounts'],list) and all(m.get('Type')=='tmpfs' and m.get('Destination')=='/tmp' for m in obj['Mounts']) and not h.get('Binds'),
        'no_devices': not h.get('Devices') and not h.get('DeviceRequests'),
        'no_published_ports': not h.get('PortBindings') and h.get('PublishAllPorts') is False,
        'no_host_namespaces': all(h.get(k) in ('','private',None) for k in ('PidMode','IpcMode','UTSMode')),
    }

def main():
    run_id=uuid.uuid4().hex
    evidence=BASE/'evidence'/'docker'/run_id
    evidence.mkdir(parents=True,exist_ok=False)
    state={'status':'FAIL','run_id':run_id,'time_utc':datetime.now(timezone.utc).isoformat(),'stages':[]}
    compose=['docker','compose','-p','syncnode-lab-'+run_id,'-f',str(BASE/'compose.yaml')]
    created=False
    def stage(name,args):
        result=subprocess.run(args,cwd=BASE,capture_output=True,timeout=900)
        (evidence/f'{name}.stdout.txt').write_bytes(result.stdout)
        (evidence/f'{name}.stderr.txt').write_bytes(result.stderr)
        state['stages'].append({'name':name,'exit_code':result.returncode})
        if result.returncode: raise RuntimeError(f'{name} exited {result.returncode}')
        return result.stdout
    try:
        if not shutil.which('docker'): raise RuntimeError('Docker CLI not found')
        stage('version',['docker','version','--format','{{.Server.Version}}'])
        stage('config',compose+['config'])
        stage('build',compose+['build'])
        created=True
        stage('create',compose+['create','--no-build','lab'])
        ids=stage('id',compose+['ps','--all','--quiet','lab']).decode().split()
        if len(ids)!=1: raise RuntimeError('Expected exactly one new lab container')
        cid=ids[0]
        # Only retain the specific container's inspect evidence; project has no secrets.
        objects=json.loads(stage('inspect_before',['docker','container','inspect',cid]))
        if len(objects)!=1: raise RuntimeError('Invalid inspect response')
        obj=objects[0]; checks=host_checks(obj)
        state['host_checks']=checks
        if not all(checks.values()): raise RuntimeError('Container policy failed before execution')
        raw=stage('runtime',['docker','container','start','--attach',cid])
        after=json.loads(stage('inspect_after',['docker','container','inspect',cid]))[0]
        if not all(host_checks(after).values()) or after.get('State',{}).get('ExitCode')!=0 or after.get('State',{}).get('Status')!='exited':
            raise RuntimeError('Final container policy or exit state invalid')
        payload=json.loads(raw)
        if not execution_pass(payload): raise RuntimeError('Strict report or unit tests invalid or failed')
        rbp = payload.get('rbp')
        if (not verify_rbp(rbp) or rbp.get('status') != 'PASS' or rbp.get('selection') != 'ALL'
                or rbp.get('counts') != {'TP': 10, 'TN': 10, 'FP': 0, 'FN': 0}):
            raise RuntimeError('v2.1 synthetic regression evidence invalid or failed')
        state['rbp_counts'] = rbp['counts']
        state['tests']=payload['tests']
        state['runtime_summary']=payload['runtime']['summary']
        state['host_checks_after']=host_checks(after)
        state['status']='PASS'
    except (OSError,ValueError,RuntimeError,TypeError,AttributeError,KeyError,IndexError,subprocess.SubprocessError) as exc:
        state['reason']=str(exc)
    finally:
        if created:
            try: stage('cleanup',compose+['down','--remove-orphans'])
            except (OSError,RuntimeError,subprocess.SubprocessError) as exc:
                state['status']='FAIL'; state['cleanup_error']=str(exc)
        (evidence/'verdict.json').write_text(json.dumps(state,indent=2),encoding='utf-8')
        (BASE/'evidence'/'latest-docker-verdict.json').write_text(json.dumps(state,indent=2),encoding='utf-8')
        print(json.dumps(state,indent=2))
    return 0 if state['status']=='PASS' else 1

if __name__=='__main__': sys.exit(main())
