"""Offline acceptance: synthetic rules + observations of our own process.
No device access, network requests, real credentials, or transaction operations.
"""
import argparse
import json
import os
import platform
import socket
import tempfile
from pathlib import Path
from datetime import datetime, timezone
from lab import FIXTURES, evaluate, make_report, verify, digest

EXPECTED = {
    'P01':'ALERT','P02':'PASS','I01':'ALERT','I02':'PASS',
    'S01':'ALERT','S02':'PASS','T01':'BLOCK','T02':'PASS',
    'T03':'BLOCK','T04':'PASS',
}

def check(name, observed, expected, scope):
    return {'id': name, 'scope': scope, 'observed': observed, 'expected': expected,
            'status': 'PASS' if observed == expected else 'FAIL'}

def rule_checks():
    return [check(e.id, evaluate(e), EXPECTED[e.id], 'SYNTHETIC_RULE') for e in FIXTURES]

def own_marker_checks():
    """Check OS read restrictions on a newly created, non-secret marker only."""
    if os.name != 'posix' or os.geteuid() == 0:
        return [{'id': 'LOCAL_MARKER', 'scope': 'LOCAL_OS', 'status': 'SKIP',
                 'reason': 'Requires an unprivileged POSIX process; use Docker on Windows.'}]
    with tempfile.TemporaryDirectory(prefix='syncnode-marker-') as directory:
        marker = Path(directory) / 'public-test-marker.txt'
        marker.write_text('NON_SECRET_TEST_MARKER', encoding='utf-8')
        marker.chmod(0o600)
        allowed = marker.read_text(encoding='utf-8') == 'NON_SECRET_TEST_MARKER'
        marker.chmod(0)
        try:
            try:
                marker.read_text(encoding='utf-8')
                denied = False
            except PermissionError:
                denied = True
        finally:
            marker.chmod(0o600)
        return [check('LOCAL_MARKER_READ', allowed, True, 'LOCAL_OS'),
                check('LOCAL_MARKER_DENIED', denied, True, 'LOCAL_OS')]

RUNTIME_IDS = frozenset(('NON_ROOT','NO_EFFECTIVE_CAPS','NO_NEW_PRIVILEGES',
                         'ROOT_READ_ONLY','NO_NON_LOOPBACK_INTERFACES'))

def probe(name, fn, expected):
    try:
        return check(name, fn(), expected, 'RUNTIME_HARDENING')
    except (OSError, ValueError, KeyError, AttributeError) as exc:
        return {'id':name, 'scope':'RUNTIME_HARDENING', 'status':'FAIL',
                'reason':type(exc).__name__, 'expected':expected}

def proc_status():
    return dict((k, v.strip()) for k, v in (line.split(':', 1)
        for line in Path('/proc/self/status').read_text().splitlines() if ':' in line))

def interface_names():
    # Query only the local kernel interface inventory; no packets or remote requests.
    names = sorted(name for _, name in socket.if_nameindex())
    if not names or 'lo' not in names:
        raise ValueError('missing loopback interface inventory')
    return names

def runtime_checks():
    if platform.system() != 'Linux':
        return [{'id':name,'scope':'RUNTIME_HARDENING','status':'SKIP',
                 'reason':'Linux runtime required.'} for name in sorted(RUNTIME_IDS)]
    return [
        probe('NON_ROOT', lambda: os.geteuid() != 0, True),
        probe('NO_EFFECTIVE_CAPS', lambda: int(proc_status()['CapEff'],16) == 0, True),
        probe('NO_NEW_PRIVILEGES', lambda: proc_status()['NoNewPrivs'] == '1', True),
        probe('ROOT_READ_ONLY', lambda: bool(os.statvfs('/').f_flag & os.ST_RDONLY), True),
        probe('NO_NON_LOOPBACK_INTERFACES', interface_names, ['lo']),
    ]

EXPECTED_IDS = frozenset(EXPECTED) | RUNTIME_IDS | {'AUDIT_CONSISTENCY','LOCAL_MARKER_READ','LOCAL_MARKER_DENIED'}

def strict_pass(checks):
    ids = [c.get('id') for c in checks]
    return (len(ids) == len(EXPECTED_IDS) and set(ids) == EXPECTED_IDS
            and all(c.get('status') == 'PASS' for c in checks))

def report(strict=False):
    rules = rule_checks()
    audit = make_report()
    rules.append(check('AUDIT_CONSISTENCY', verify(audit), True, 'SYNTHETIC_RULE'))
    local = own_marker_checks()
    runtime = runtime_checks()
    checks = rules + local + runtime
    required = checks if strict else rules + [c for c in local if c['status'] != 'SKIP']
    result = {'version':'0.5', 'scope':'DEFENSIVE_OFFLINE_ONLY',
              'time_utc':datetime.now(timezone.utc).isoformat(),
              'python':platform.python_version(), 'platform':platform.system(),
              'mode':'STRICT_RUNTIME' if strict else 'LOCAL',
              'checks':checks, 'synthetic_audit':audit,
              'summary':{state:sum(c['status']==state for c in checks) for state in ('PASS','FAIL','SKIP')},
              'acceptance':'PASS' if (strict_pass(checks) if strict else all(c['status']=='PASS' for c in required)) else 'FAIL',
              'limitations':['Synthetic rules are not real attacks or transactions.',
                             'Local marker is not iOS sandbox verification.',
                             'Runtime controls do not prove Docker identity or complete isolation.',
                             'SHA-256 is a consistency checksum, not signed evidence.']}
    result['report_sha256'] = digest(result)
    return result

def verify_checksum(result):
    if not isinstance(result,dict): return False
    body = dict(result); claimed = body.pop('report_sha256',None)
    try: return claimed == digest(body)
    except (TypeError, ValueError): return False

if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--strict-runtime', action='store_true')
    args = parser.parse_args()
    output = report(args.strict_runtime)
    print(json.dumps(output, indent=2))
    raise SystemExit(0 if output['acceptance']=='PASS' else 1)
