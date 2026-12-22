#!/usr/bin/env python3
"""Run lab acceptance: unit tests, R01–R10, auth isolation, evidence digests."""
from __future__ import annotations

import json
import os
import platform
import subprocess
import sys
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from src.digest import file_sha256, sha256
from src.permission_engine import DEFAULT_POLICY, evaluate_request
from src.runtime_store import RuntimeStore
from src.signature_lab import mint_lab_keypair
from src.unified_auth import AuthContext, UnifiedAuthorizationLab
from src.webauthn_lab import node_binary, run_webauthn_suite
from src.workflow import Workflow


def run_unittest() -> dict:
    loader = unittest.TestLoader()
    suite = loader.discover(str(ROOT / "tests"), pattern="test_*.py", top_level_dir=str(ROOT))
    runner = unittest.TextTestRunner(verbosity=2)
    result = runner.run(suite)
    skipped = len(getattr(result, "skipped", []) or [])
    return {
        "testsRun": result.testsRun,
        "failures": len(result.failures),
        "errors": len(result.errors),
        "skipped": skipped,
        "passed": result.testsRun - len(result.failures) - len(result.errors) - skipped,
        "ok": result.wasSuccessful() and skipped == 0,
    }


def run_r01_r10(evidence_dir: Path) -> dict:
    store = RuntimeStore(evidence_dir / "runtime")
    wf = Workflow(store)
    token = wf.approve("ALL")
    report = wf.run(token)
    path = evidence_dir / "regression.json"
    path.write_text(json.dumps(report, indent=2), encoding="utf-8")
    store.close()
    return {"path": str(path), "summary": report["summary"], "sha256": file_sha256(path)}


def auth_scenarios() -> dict:
    lab = UnifiedAuthorizationLab()
    # A: explicit path
    ctx = AuthContext()
    lab.authenticate_device(ctx, "device-1")
    lab.complete_webauthn(ctx, True)
    ctx, _ = lab.open_session(ctx, "A")
    lab.verify_owner(ctx, "A", lab.ownership_proof_for("A"))
    lab.grant_permission(ctx, owner="A", scope="INITIALIZE_ONLY", explicit_approve=True)
    a_ok = lab.execute(ctx, owner="A", action="INITIALIZE_ONLY", scope="INITIALIZE_ONLY")
    # B: implicit device-only
    b_err = lab.try_implicit_device_to_execute("device-1", "B", "INITIALIZE_ONLY", "INITIALIZE_ONLY")
    policy = evaluate_request(
        DEFAULT_POLICY,
        {
            "owner": "C",
            "acting_as": "A",
            "scope": "INITIALIZE_ONLY",
            "completed_layers": [
                "DeviceApproval",
                "WebAuthn",
                "WalletSession",
                "OwnerVerification",
                "PermissionAuthorization",
            ],
        },
    )
    return {
        "A_explicit": {"pass": a_ok["status"] == "EXECUTED_SYNTHETIC"},
        "B_implicit_refused": {"pass": b_err.code == "PERMISSION_REQUIRED", "code": b_err.code},
        "C_cross_account_policy": {"pass": policy["allow"] is False, "reason": policy["reason"]},
    }


def jose_check() -> dict:
    node = node_binary()
    if node is None:
        return {"ok": False, "error": "NODE_NOT_FOUND"}
    if not (ROOT / "web" / "node_modules" / "jose").exists():
        return {"ok": False, "error": "JOSE_NOT_INSTALLED"}
    proc = subprocess.run(
        [node, "verify-jose.mjs"], cwd=str(ROOT / "web"), capture_output=True,
        encoding="utf-8", errors="replace", check=False,
    )
    if proc.returncode != 0:
        return {"ok": False, "error": (proc.stderr or "")[:400], "node": node}
    return {**json.loads(proc.stdout), "node": node}


def main() -> int:
    evidence = Path(os.environ.get("BYPASS_LAB_EVIDENCE_DIR") or (ROOT / "evidence"))
    evidence.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    run_dir = evidence / stamp
    run_dir.mkdir(parents=True, exist_ok=True)

    unit = run_unittest()
    regression = run_r01_r10(run_dir)
    auth = auth_scenarios()
    webauthn = run_webauthn_suite()
    jose = jose_check()
    keys = mint_lab_keypair()
    sig_payload = {"lab": True, "ts": stamp}
    signature = keys.sign(sig_payload)

    env = {
        "os": platform.system(),
        "platform": platform.platform(),
        "python": sys.version.split()[0],
        "cwd": str(ROOT),
    }

    gates = {
        "F03_webauthn": webauthn.get("ok") is True,
        "F04_signature": keys.verify(sig_payload, signature)
        and not keys.verify({"lab": False}, signature)
        and jose.get("ok") is True,
        "F05_policy_isolation": auth["C_cross_account_policy"]["pass"] and auth["B_implicit_refused"]["pass"],
        "F06_r01_r10": regression["summary"]["pass"] is True,
        "F07_sqlite": Path(regression["path"]).is_file(),
        "F09_tests": unit["ok"] is True,
        "F11_json_sha256": bool(regression["sha256"]),
    }

    report = {
        "project": "SyncNode Bypass Security Lab",
        "version": "1.0",
        "baseline": "BYPASS-V1",
        "status": "IMPLEMENTATION_IN_PROGRESS",
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "environment": env,
        "unitTests": unit,
        "regression": regression,
        "authScenarios": auth,
        "webauthn": webauthn,
        "jose": jose,
        "gates": gates,
        "scope": "SYNTHETIC_ONLY",
        "productionClaims": {
            "PRODUCTION_E2E_SUCCESS": False,
            "BROADCAST_ENABLED": False,
            "REAL_DEVICE_VERIFIED": False,
            "iOS_NOT_TESTED": True,
        },
    }
    payload = json.dumps(report, indent=2)
    (run_dir / "TEST-REPORT.json").write_text(payload, encoding="utf-8")
    # Host checkouts are writable; read-only Docker roots keep the report under evidence only.
    try:
        (ROOT / "TEST-REPORT.json").write_text(payload, encoding="utf-8")
    except OSError:
        pass

    print(json.dumps({"unit": unit, "gates": gates, "regression": regression["summary"], "evidence": str(run_dir)}, indent=2))
    return 0 if unit["ok"] and all(gates.values()) else 1


if __name__ == "__main__":
    raise SystemExit(main())
