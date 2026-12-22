"""Independent lab signing keys (stdlib). Never production wallet keys."""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
from dataclasses import dataclass


@dataclass(frozen=True)
class LabKeyPair:
    key_id: str
    secret: bytes

    def sign(self, payload: dict) -> str:
        body = json.dumps(payload, sort_keys=True, separators=(",", ":")).encode()
        mac = hmac.new(self.secret, body, hashlib.sha256).digest()
        return base64.urlsafe_b64encode(mac).decode().rstrip("=")

    def verify(self, payload: dict, signature: str) -> bool:
        expected = self.sign(payload)
        # pad for compare
        def pad(value: str) -> bytes:
            rem = len(value) % 4
            if rem:
                value += "=" * (4 - rem)
            return base64.urlsafe_b64decode(value.encode())

        try:
            return hmac.compare_digest(pad(expected), pad(signature))
        except Exception:
            return False


def mint_lab_keypair(key_id: str = "lab-signer-1") -> LabKeyPair:
    # Deterministic lab-only material derived from key_id (not a wallet seed).
    secret = hashlib.sha256(f"SYNTHETIC-LAB-ONLY:{key_id}".encode()).digest()
    return LabKeyPair(key_id=key_id, secret=secret)
