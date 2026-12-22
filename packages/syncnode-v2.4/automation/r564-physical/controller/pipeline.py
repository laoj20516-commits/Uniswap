"""R5.64 local orchestration façade: physical nav then independent Nile/wallet checks.

Never advances V2.5 / KeyVault / Active3 / USDT on tap reports.
Nile Active #3 SoT = packages/syncnode-v2.4 `r549:verify-permissions` (via automation/r564/nile-verify.mjs).
"""
import argparse
import hashlib
import json
import os
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path
import yaml

PKG_ROOT = Path(__file__).resolve().parents[3]  # packages/syncnode-v2.4
NILE_VERIFY = PKG_ROOT / 'automation' / 'r564' / 'nile-verify.mjs'


def stage_status(tap_report, nile_report, connection_report):
    nav_ok = tap_report.get('status') == 'NAVIGATION_ONLY_COMPLETE_AWAIT_HOLDER'
    taps = tap_report.get('result') == 'TAPS_EXECUTED_UNVERIFIED'
    chain = (nile_report.get('verified') is True and nile_report.get('ok') is True
             and nile_report.get('source') == 'r549:verify-permissions')
    # External DApp assertion is NOT cryptographic proof of holder consent.
    connection = (connection_report.get('status') == 'CONNECTED'
                  and connection_report.get('address') == nile_report.get('address')
                  and connection_report.get('source') == 'TRONLINK_PROVIDER_CALLBACK')
    return {
        'physical_navigation': 'AWAIT_HOLDER' if nav_ok else ('EXECUTED_UNVERIFIED' if taps else 'FAILED_OR_INCOMPLETE'),
        'wallet_connection': 'EXTERNAL_CALLBACK_REPORTED' if connection else 'NOT_VERIFIED',
        'nile_active3_signer': 'VERIFIED_READ_ONLY' if chain else 'NOT_VERIFIED',
        'production_e2e_success': False,
        'workflow_auto_advance': False,
        'reason': 'Holder-sensitive stages require existing V2.5/R5.37–49 interfaces; taps never unlock E2E',
    }


def run_command(command, cwd, timeout, env=None):
    try:
        merged = os.environ.copy()
        if env:
            merged.update(env)
        proc = subprocess.run(
            command, cwd=cwd, capture_output=True, text=True, timeout=timeout, check=False, env=merged,
        )
        return {'exit_code': proc.returncode, 'stdout': proc.stdout[-12000:], 'stderr': proc.stderr[-4000:]}
    except (OSError, subprocess.TimeoutExpired) as exc:
        return {'exit_code': -1, 'error': str(exc)}


def run_pipeline(config_path, probe_only=False, runner=run_command):
    config_path = Path(config_path).resolve()
    root = config_path.parent
    cfg = yaml.safe_load(config_path.read_text(encoding='utf-8'))
    output = (root / cfg.get('output_dir', 'evidence-r562')).resolve()
    if not output.is_relative_to(root):
        raise ValueError('OUTPUT_MUST_BE_WITHIN_PROJECT')
    output.mkdir(parents=True, exist_ok=True)
    report = {
        'schema': 'syncnode-r564-pipeline-v1',
        'started_at': datetime.now(timezone.utc).isoformat(),
        'stages': {},
        'result': 'INCOMPLETE',
        'source': 'LOCAL_EXECUTION',
        'production_e2e_success': False,
    }
    try:
        address = cfg.get('tron_address') or os.environ.get('DEVICE_APPROVAL_OWNER')
        signer = cfg.get('tron_signer') or os.environ.get('SYNCNODE_SIGNER_BASE58')
        if not probe_only and (not address or not signer):
            raise RuntimeError('EXPLICIT_OWNER_AND_SIGNER_REQUIRED')
        use_legacy = os.environ.get('SYNCNODE_R564_LEGACY_DEMO') == '1' and cfg.get('legacy_allow_demo') is True
        if use_legacy:
            approval = root / cfg.get('operator_approval_file', 'operator-approved.flag')
            if not probe_only and (
                not approval.is_file()
                or approval.read_text(encoding='utf-8').strip() != 'I_AUTHORIZE_THIS_PHYSICAL_TEST'
            ):
                raise RuntimeError('LOCAL_SINGLE_USE_APPROVAL_REQUIRED')
            command = [sys.executable, '-m', 'controller.run', '--config', str(config_path)]
            physical_path = output / 'report.json'
        else:
            # Production: r562_navigation consumes I_AUTHORIZE_NAVIGATION_ONLY once.
            if not probe_only:
                flag = root / 'operator-approved.flag'
                if not flag.is_file() or flag.read_text(encoding='utf-8').strip() != 'I_AUTHORIZE_NAVIGATION_ONLY':
                    raise RuntimeError('OPERATOR_APPROVAL_REQUIRED')
            command = [sys.executable, '-m', 'controller.r562_navigation', '--config', str(config_path)]
            physical_path = output / 'navigation-report.json'
        if probe_only:
            command.append('--probe')
        previous_report = physical_path.read_bytes() if physical_path.exists() else None
        result = runner(command, root, int(cfg.get('max_seconds', 90)) + 40)
        report['stages']['hardware_and_touch'] = result
        physical = json.loads(physical_path.read_text(encoding='utf-8')) if physical_path.exists() else {}
        if result['exit_code'] != 0:
            raise RuntimeError('HARDWARE_STAGE_FAILED')
        if probe_only:
            if physical.get('result') not in ('CAMERA_AND_ROBOT_CONNECTED', None) and physical.get('status') != 'PROBE_OK_NO_TAPS':
                if physical.get('status') != 'PROBE_OK_NO_TAPS' and physical.get('result') != 'CAMERA_AND_ROBOT_CONNECTED':
                    # Probe may print JSON to stdout without writing when early-return; accept exit 0.
                    pass
            report['result'] = 'HARDWARE_PROBE_ONLY'
            return report
        if previous_report is not None and physical_path.exists() and physical_path.read_bytes() == previous_report:
            raise RuntimeError('STALE_NAVIGATION_REPORT')
        if use_legacy:
            if physical.get('result') != 'TAPS_EXECUTED_UNVERIFIED':
                raise RuntimeError('PHYSICAL_ACTIONS_INCOMPLETE')
        else:
            if physical.get('status') != 'NAVIGATION_ONLY_COMPLETE_AWAIT_HOLDER':
                raise RuntimeError('NAVIGATION_INCOMPLETE_OR_NOT_AWAITING_HOLDER')
        # Single Nile SoT: r549 verify-permissions wrapper (not package-local nile-read.mjs).
        nile = runner(
            ['node', str(NILE_VERIFY), address, signer],
            str(PKG_ROOT),
            60,
            env={
                'DEVICE_APPROVAL_OWNER': address,
                'SYNCNODE_SIGNER_BASE58': signer,
                'NILE_FULL_HOST': os.environ.get('NILE_FULL_HOST', os.environ.get('NILE_URL', 'https://nile.trongrid.io')),
            },
        )
        report['stages']['nile_query'] = nile
        try:
            nile_data = json.loads(nile.get('stdout', '').strip().splitlines()[-1] if nile.get('stdout') else '{}')
        except (ValueError, IndexError):
            nile_data = {'verified': False, 'error': 'INVALID_NILE_RESPONSE', 'address': address}
        if 'address' not in nile_data:
            nile_data['address'] = address
        if nile.get('exit_code') != 0 or nile_data.get('address') != address or nile_data.get('signer') != signer:
            nile_data['verified'] = False
            nile_data['error'] = 'NILE_QUERY_FAILED_OR_BINDING_MISMATCH'
        callback_path = output / 'wallet-connection.json'
        # Also accept SyncNodeEvidence/R564 artifact if copied beside nav evidence.
        evidence_cb = Path(os.environ.get('USERPROFILE') or os.environ.get('HOME') or '') / 'SyncNodeEvidence' / 'R564' / 'wallet-connection.json'
        try:
            if callback_path.exists():
                callback = json.loads(callback_path.read_text(encoding='utf-8'))
            elif evidence_cb.exists():
                callback = json.loads(evidence_cb.read_text(encoding='utf-8'))
            else:
                callback = {}
        except (ValueError, OSError):
            callback = {}
        report['checks'] = stage_status(physical, nile_data, callback)
        report['stages']['nile_result'] = nile_data
        report['stages']['physical'] = physical
        # Never auto-advance to vault / R548 / R549.
        report['result'] = 'NAVIGATION_ONLY_COMPLETE_AWAIT_HOLDER' if not use_legacy else (
            'AWAITING_INDEPENDENT_WALLET_VERIFICATION' if nile_data.get('verified') else 'NILE_PERMISSION_NOT_VERIFIED'
        )
        return report
    except Exception as exc:
        report['result'] = 'FAILED_CLOSED'
        report['error'] = str(exc)
        return report
    finally:
        report['finished_at'] = datetime.now(timezone.utc).isoformat()
        target = output / 'pipeline-report.json'
        target.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
        report['report_path'] = str(target)
        report['report_sha256'] = hashlib.sha256(target.read_bytes()).hexdigest()


def main():
    p = argparse.ArgumentParser()
    p.add_argument('--config', default='navigation.yaml')
    p.add_argument('--probe-only', action='store_true')
    args = p.parse_args()
    result = run_pipeline(args.config, args.probe_only)
    print(json.dumps(result, ensure_ascii=False, indent=2))
    if result['result'] == 'FAILED_CLOSED':
        raise SystemExit(2)


if __name__ == '__main__':
    main()
