"""Account-isolated permission policy (OPA-compatible shape; in-process evaluator).

Full OPA binary integration is recorded in UPSTREAM-MANIFEST; this engine enforces
the same fail-closed rules for lab acceptance when the binary is unavailable.
"""
from __future__ import annotations

from typing import Any


DEFAULT_POLICY = {
    "version": 1,
    "deny_implicit_device_authorization": True,
    "require_layers": [
        "DeviceApproval",
        "WebAuthn",
        "WalletSession",
        "OwnerVerification",
        "PermissionAuthorization",
    ],
    "allowed_scopes_by_owner": {
        "A": ["INITIALIZE_ONLY", "LAB_TRANSFER_SIM"],
        "B": ["INITIALIZE_ONLY"],
        "C": ["INITIALIZE_ONLY"],
    },
}


def evaluate_request(policy: dict[str, Any], request: dict[str, Any]) -> dict[str, Any]:
    """Return allow/deny with reason. Never raises on malformed input — denies."""
    if not isinstance(policy, dict) or not isinstance(request, dict):
        return {"allow": False, "reason": "MALFORMED_INPUT"}
    owner = request.get("owner")
    scope = request.get("scope")
    layers = request.get("completed_layers") or []
    if not isinstance(layers, list):
        return {"allow": False, "reason": "MALFORMED_LAYERS"}
    if policy.get("deny_implicit_device_authorization") and layers == ["DeviceApproval"]:
        return {"allow": False, "reason": "IMPLICIT_AUTHORIZATION_REFUSED"}
    required = policy.get("require_layers") or []
    for layer in required:
        if layer not in layers:
            return {"allow": False, "reason": f"MISSING_LAYER:{layer}"}
    allowed = (policy.get("allowed_scopes_by_owner") or {}).get(owner)
    if allowed is None:
        return {"allow": False, "reason": "UNKNOWN_OWNER"}
    if scope not in allowed:
        return {"allow": False, "reason": "SCOPE_NOT_ALLOWED_FOR_OWNER"}
    other = request.get("acting_as")
    if other is not None and other != owner:
        return {"allow": False, "reason": "CROSS_ACCOUNT_REFUSED"}
    return {"allow": True, "reason": "OK"}
