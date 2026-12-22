"""Authorized, inventory-only field agent. No network listener or device commands."""
import argparse
import json
import os
import time
from datetime import datetime, timezone
from pathlib import Path

from .device_discovery import discover_devices

CONSENT = 'I_AUTHORIZE_FIELD_INVENTORY_ONLY'


def collect(state):
    state = Path(state)
    approval = json.loads((state / 'approval.json').read_text(encoding='utf-8-sig'))
    if approval.get('scope') != CONSENT:
        raise ValueError('FIELD_AGENT_APPROVAL_REQUIRED')
    report = {
        'schema': 'r564-field-agent-v1', 'pid': os.getpid(),
        'time': datetime.now(timezone.utc).isoformat(),
        'scope': 'LOCAL_DEVICE_INVENTORY_ONLY',
        'device_discovery': discover_devices(),
        'remote_connected': False, 'taps_executed': False,
        'production_e2e_success': False,
    }
    target = state / 'status.json'
    temporary = state / f'status-{os.getpid()}.tmp'
    temporary.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
    os.replace(temporary, target)
    return report


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--state', required=True)
    parser.add_argument('--once', action='store_true')
    args = parser.parse_args()
    state = Path(args.state).resolve()
    # An exclusive lock prevents startup and manual launch from running concurrently.
    import msvcrt
    with (state / 'agent.lock').open('a+b') as lock:
        lock.write(b'0')
        lock.flush()
        lock.seek(0)
        try:
            msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1)
        except OSError:
            raise SystemExit('FIELD_AGENT_ALREADY_RUNNING')
        while not (state / 'stop.flag').exists():
            collect(state)
            if args.once:
                break
            for _ in range(30):
                if (state / 'stop.flag').exists():
                    return
                time.sleep(1)


if __name__ == '__main__':
    main()
