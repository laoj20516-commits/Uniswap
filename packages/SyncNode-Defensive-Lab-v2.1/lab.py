"""Offline defensive event evaluator. Only synthetic, fixed-schema observations."""
import hashlib
import json
from dataclasses import dataclass, asdict

@dataclass(frozen=True)
class Observation:
    id: str
    kind: str
    observed: str

# No device, wallet, secret, address, transaction, or external data input.
FIXTURES = (
    Observation('P01', 'permission', 'unexpected'),
    Observation('P02', 'permission', 'expected'),
    Observation('I01', 'isolation', 'boundary_failure'),
    Observation('I02', 'isolation', 'boundary_intact'),
    Observation('S01', 'storage', 'synthetic_marker_exposed'),
    Observation('S02', 'storage', 'synthetic_marker_protected'),
    Observation('T01', 'transaction', 'approval_missing'),
    Observation('T02', 'transaction', 'approval_recorded'),
    Observation('T03', 'transaction', 'policy_denied'),
    Observation('T04', 'transaction', 'policy_allowed'),
)
RULES = {
    'permission': {'unexpected': 'ALERT', 'expected': 'PASS'},
    'isolation': {'boundary_failure': 'ALERT', 'boundary_intact': 'PASS'},
    'storage': {'synthetic_marker_exposed': 'ALERT', 'synthetic_marker_protected': 'PASS'},
    'transaction': {'approval_missing': 'BLOCK', 'approval_recorded': 'PASS', 'policy_denied': 'BLOCK', 'policy_allowed': 'PASS'},
}

def evaluate(event):
    return RULES.get(event.kind, {}).get(event.observed, 'BLOCK_UNKNOWN')

def digest(record):
    return hashlib.sha256(json.dumps(record, sort_keys=True, separators=(',', ':')).encode()).hexdigest()

def make_report():
    records = []
    previous = '0' * 64
    for event in FIXTURES:
        record = {**asdict(event), 'decision': evaluate(event), 'previous_sha256': previous}
        record['sha256'] = digest(record)
        previous = record['sha256']
        records.append(record)
    return {'schema': 1, 'scope': 'SYNTHETIC_OBSERVATIONS_ONLY', 'records': records, 'final_sha256': previous, 'summary': {k: sum(r['decision'] == k for r in records) for k in ('PASS','ALERT','BLOCK','BLOCK_UNKNOWN')}}

def verify(report):
    try:
        # Enforce fixed fixture count and ordering; reject changes to observations or decisions.
        return report == make_report()
    except (TypeError, ValueError):
        return False

if __name__ == '__main__':
    print(json.dumps(make_report(), indent=2))
