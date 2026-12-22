"""White-team gated R01–R10 regression with purple scoring."""
from __future__ import annotations

import secrets
import time
from typing import Any

from .digest import sha256
from .experiments import EXPERIMENTS, observation
from .monitors import detect
from .runtime_store import RuntimeStore


class ApprovalRequired(Exception):
    pass


class Workflow:
    def __init__(self, store: RuntimeStore, *, now=time.time):
        self.store = store
        self._now = now
        self._approvals: dict[str, dict[str, Any]] = {}

    def approve(self, scope: str, approver: str = "white-lab") -> str:
        if scope != "ALL" and scope not in EXPERIMENTS:
            raise ValueError(f"unknown scope {scope}")
        token = secrets.token_hex(16)
        self._approvals[token] = {
            "scope": scope,
            "approver": approver,
            "created_at": self._now(),
            "consumed": False,
        }
        return token

    def run(self, approval_token: str) -> dict[str, Any]:
        approval = self._approvals.get(approval_token)
        if approval is None or approval["consumed"]:
            raise ApprovalRequired("valid unused white-team approval required")
        approval["consumed"] = True
        scope = approval["scope"]
        cases = list(EXPERIMENTS) if scope == "ALL" else [scope]
        run_id = secrets.token_hex(16)
        previous = "0" * 64
        records = []
        tp = tn = fp = fn = 0
        seq = 0
        for case in cases:
            for suspicious in (False, True):
                obs = observation(case, suspicious, run_id)
                decision = detect(obs["module"], obs)
                expected_alert = suspicious
                is_alert = decision in {"ALERT", "BLOCK"}
                if expected_alert and is_alert:
                    tp += 1
                    label = "TP"
                elif not expected_alert and not is_alert:
                    tn += 1
                    label = "TN"
                elif not expected_alert and is_alert:
                    fp += 1
                    label = "FP"
                else:
                    fn += 1
                    label = "FN"
                record = {
                    "case": case,
                    "module": obs["module"],
                    "suspicious": suspicious,
                    "decision": decision,
                    "score": label,
                    "previous_sha256": previous,
                }
                record["sha256"] = sha256(record)
                previous = record["sha256"]
                records.append(record)
                seq += 1
                self.store.append_event(run_id, seq, record)
        report = {
            "schema": "bypass-lab-r01-r10-v1",
            "run_id": run_id,
            "scope": scope,
            "approval": {"approver": approval["approver"], "scope": scope},
            "summary": {
                "cases": len(cases),
                "records": len(records),
                "TP": tp,
                "TN": tn,
                "FP": fp,
                "FN": fn,
                "pass": fp == 0 and fn == 0 and tp == len(cases) and tn == len(cases),
            },
            "records": records,
            "final_sha256": previous,
        }
        self.store.save_run(run_id, report)
        return report
