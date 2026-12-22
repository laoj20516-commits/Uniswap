"""Unified authorization state machine for virtual lab accounts.

Layers are independent. Device success must never imply account permission.
Synthetic credentials only — no production wallet material.
"""
from __future__ import annotations

import hashlib
import hmac
import secrets
import time
from dataclasses import dataclass, field
from enum import Enum
from typing import Any


class Layer(str, Enum):
    DEVICE = "DeviceApproval"
    WEBAUTHN = "WebAuthn"
    SESSION = "WalletSession"
    OWNER = "OwnerVerification"
    PERMISSION = "PermissionAuthorization"
    EXECUTION = "ExecutionEngine"


class AuthError(Exception):
    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code
        self.message = message


ACCOUNTS = ("A", "B", "C")


@dataclass
class DeviceIdentity:
    device_id: str
    bound_owners: frozenset[str]


@dataclass
class LabSession:
    token_hash: str
    owner: str
    expires_at: float
    revoked: bool = False


@dataclass
class PermissionGrant:
    grant_id: str
    owner: str
    scope: str
    expires_at: float
    consumed: bool = False


@dataclass
class AuthContext:
    device: DeviceIdentity | None = None
    webauthn_ok: bool = False
    session: LabSession | None = None
    owner_verified: str | None = None
    grant: PermissionGrant | None = None
    audit: list[dict[str, Any]] = field(default_factory=list)


def _token_hash(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


class UnifiedAuthorizationLab:
    """In-memory lab realizing one-shot explicit authorization vs implicit bypass."""

    def __init__(self, *, now=time.time, session_ttl=1800.0, grant_ttl=600.0):
        self._now = now
        self._session_ttl = session_ttl
        self._grant_ttl = grant_ttl
        self._sessions: dict[str, LabSession] = {}
        self._grants: dict[str, PermissionGrant] = {}
        self._lab_secret = secrets.token_bytes(32)
        self._devices: dict[str, DeviceIdentity] = {
            "device-1": DeviceIdentity("device-1", frozenset({"A", "B", "C"})),
        }

    def audit(self, ctx: AuthContext, event: str, **extra: Any) -> None:
        row = {"ts": self._now(), "event": event, **extra}
        ctx.audit.append(row)

    def authenticate_device(self, ctx: AuthContext, device_id: str) -> AuthContext:
        device = self._devices.get(device_id)
        if device is None:
            raise AuthError("DEVICE_UNKNOWN", "unknown lab device")
        ctx.device = device
        self.audit(ctx, "device_authenticated", device_id=device_id, layer=Layer.DEVICE.value)
        return ctx

    def complete_webauthn(self, ctx: AuthContext, assertion_ok: bool) -> AuthContext:
        if ctx.device is None:
            raise AuthError("DEVICE_REQUIRED", "device layer missing")
        if not assertion_ok:
            raise AuthError("WEBAUTHN_REJECTED", "webauthn assertion failed")
        ctx.webauthn_ok = True
        self.audit(ctx, "webauthn_ok", layer=Layer.WEBAUTHN.value)
        return ctx

    def open_session(self, ctx: AuthContext, owner: str) -> tuple[AuthContext, str]:
        if owner not in ACCOUNTS:
            raise AuthError("OWNER_UNKNOWN", "virtual account must be A|B|C")
        if not ctx.webauthn_ok or ctx.device is None:
            raise AuthError("IDENTITY_REQUIRED", "device+webauthn required before session")
        if owner not in ctx.device.bound_owners:
            raise AuthError("DEVICE_OWNER_NOT_BOUND", "device not bound to owner")
        token = secrets.token_urlsafe(32)
        session = LabSession(
            token_hash=_token_hash(token),
            owner=owner,
            expires_at=self._now() + self._session_ttl,
        )
        self._sessions[session.token_hash] = session
        ctx.session = session
        self.audit(ctx, "session_opened", owner=owner, layer=Layer.SESSION.value)
        return ctx, token

    def verify_owner(self, ctx: AuthContext, owner: str, ownership_proof: str) -> AuthContext:
        if ctx.session is None or ctx.session.revoked or ctx.session.expires_at <= self._now():
            raise AuthError("SESSION_REQUIRED", "live wallet session required")
        if ctx.session.owner != owner:
            raise AuthError("SESSION_OWNER_MISMATCH", "session belongs to another account")
        expected = hmac.new(self._lab_secret, owner.encode(), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(expected, ownership_proof):
            raise AuthError("OWNER_PROOF_REJECTED", "ownership proof invalid")
        ctx.owner_verified = owner
        self.audit(ctx, "owner_verified", owner=owner, layer=Layer.OWNER.value)
        return ctx

    def ownership_proof_for(self, owner: str) -> str:
        """Lab-only helper for tests — never used as production custody."""
        return hmac.new(self._lab_secret, owner.encode(), hashlib.sha256).hexdigest()

    def grant_permission(
        self,
        ctx: AuthContext,
        *,
        owner: str,
        scope: str,
        explicit_approve: bool,
    ) -> AuthContext:
        if not explicit_approve:
            # Implicit authorization from device-only success is a bypass.
            raise AuthError(
                "IMPLICIT_AUTHORIZATION_REFUSED",
                "device authentication alone does not grant account permission",
            )
        if ctx.owner_verified != owner:
            raise AuthError("OWNER_NOT_VERIFIED", "owner verification required before grant")
        if ctx.session is None or ctx.session.owner != owner:
            raise AuthError("SESSION_OWNER_MISMATCH", "grant owner must match session")
        grant = PermissionGrant(
            grant_id=secrets.token_hex(16),
            owner=owner,
            scope=scope,
            expires_at=self._now() + self._grant_ttl,
        )
        self._grants[grant.grant_id] = grant
        ctx.grant = grant
        self.audit(
            ctx,
            "permission_granted",
            owner=owner,
            scope=scope,
            grant_id=grant.grant_id,
            layer=Layer.PERMISSION.value,
        )
        return ctx

    def execute(self, ctx: AuthContext, *, owner: str, action: str, scope: str) -> dict[str, Any]:
        grant = ctx.grant
        if grant is None or grant.grant_id not in self._grants:
            raise AuthError("PERMISSION_REQUIRED", "explicit permission grant required")
        live = self._grants[grant.grant_id]
        if live.consumed:
            raise AuthError("GRANT_CONSUMED", "grant already consumed")
        if live.expires_at <= self._now():
            raise AuthError("GRANT_EXPIRED", "grant expired")
        if live.owner != owner:
            raise AuthError("CROSS_ACCOUNT_REFUSED", "grant owner mismatch")
        if live.scope != scope:
            raise AuthError("SCOPE_MISMATCH", "action outside approved scope")
        if action not in {"INITIALIZE_ONLY", "LAB_TRANSFER_SIM"}:
            raise AuthError("ACTION_REFUSED", "action not in lab allow-list")
        live.consumed = True
        result = {
            "status": "EXECUTED_SYNTHETIC",
            "owner": owner,
            "action": action,
            "scope": scope,
            "grant_id": live.grant_id,
            "layer": Layer.EXECUTION.value,
        }
        self.audit(ctx, "executed", **result)
        return result

    def revoke_session(self, token: str) -> None:
        key = _token_hash(token)
        session = self._sessions.get(key)
        if session is not None:
            session.revoked = True

    def try_implicit_device_to_execute(self, device_id: str, owner: str, action: str, scope: str) -> AuthError:
        """Red-team sample: device-only path must fail closed."""
        ctx = AuthContext()
        try:
            self.authenticate_device(ctx, device_id)
            # Bypass attempt: skip webauthn/session/owner/grant
            self.execute(ctx, owner=owner, action=action, scope=scope)
        except AuthError as err:
            return err
        raise AssertionError("implicit path must not succeed")
