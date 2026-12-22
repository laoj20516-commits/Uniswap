import tempfile
import unittest

from src.unified_auth import AuthContext, AuthError, UnifiedAuthorizationLab


class UnifiedAuthTests(unittest.TestCase):
    def setUp(self):
        self.lab = UnifiedAuthorizationLab()

    def _full_path(self, owner="A", scope="INITIALIZE_ONLY"):
        ctx = AuthContext()
        self.lab.authenticate_device(ctx, "device-1")
        self.lab.complete_webauthn(ctx, True)
        ctx, token = self.lab.open_session(ctx, owner)
        proof = self.lab.ownership_proof_for(owner)
        self.lab.verify_owner(ctx, owner, proof)
        self.lab.grant_permission(ctx, owner=owner, scope=scope, explicit_approve=True)
        return ctx, token

    def test_explicit_one_shot_authorization_executes(self):
        ctx, _ = self._full_path()
        result = self.lab.execute(ctx, owner="A", action="INITIALIZE_ONLY", scope="INITIALIZE_ONLY")
        self.assertEqual(result["status"], "EXECUTED_SYNTHETIC")

    def test_implicit_device_only_refused(self):
        err = self.lab.try_implicit_device_to_execute(
            "device-1", "A", "INITIALIZE_ONLY", "INITIALIZE_ONLY"
        )
        self.assertEqual(err.code, "PERMISSION_REQUIRED")

    def test_grant_without_explicit_approve_refused(self):
        ctx = AuthContext()
        self.lab.authenticate_device(ctx, "device-1")
        self.lab.complete_webauthn(ctx, True)
        ctx, _ = self.lab.open_session(ctx, "A")
        self.lab.verify_owner(ctx, "A", self.lab.ownership_proof_for("A"))
        with self.assertRaises(AuthError) as caught:
            self.lab.grant_permission(ctx, owner="A", scope="INITIALIZE_ONLY", explicit_approve=False)
        self.assertEqual(caught.exception.code, "IMPLICIT_AUTHORIZATION_REFUSED")

    def test_cross_account_isolation(self):
        ctx_a, _ = self._full_path("A")
        with self.assertRaises(AuthError) as caught:
            self.lab.execute(ctx_a, owner="B", action="INITIALIZE_ONLY", scope="INITIALIZE_ONLY")
        self.assertEqual(caught.exception.code, "CROSS_ACCOUNT_REFUSED")

    def test_consumed_grant_replay_refused(self):
        ctx, _ = self._full_path()
        self.lab.execute(ctx, owner="A", action="INITIALIZE_ONLY", scope="INITIALIZE_ONLY")
        with self.assertRaises(AuthError) as caught:
            self.lab.execute(ctx, owner="A", action="INITIALIZE_ONLY", scope="INITIALIZE_ONLY")
        self.assertEqual(caught.exception.code, "GRANT_CONSUMED")

    def test_session_owner_mismatch(self):
        ctx = AuthContext()
        self.lab.authenticate_device(ctx, "device-1")
        self.lab.complete_webauthn(ctx, True)
        ctx, _ = self.lab.open_session(ctx, "A")
        with self.assertRaises(AuthError) as caught:
            self.lab.verify_owner(ctx, "B", self.lab.ownership_proof_for("B"))
        self.assertEqual(caught.exception.code, "SESSION_OWNER_MISMATCH")


if __name__ == "__main__":
    unittest.main()
