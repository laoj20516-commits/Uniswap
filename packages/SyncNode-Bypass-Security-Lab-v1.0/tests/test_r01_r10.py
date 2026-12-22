import tempfile
import unittest

from src.permission_engine import DEFAULT_POLICY, evaluate_request
from src.runtime_store import RuntimeStore
from src.signature_lab import mint_lab_keypair
from src.webauthn_lab import run_webauthn_suite
from src.workflow import ApprovalRequired, Workflow


class R01R10Tests(unittest.TestCase):
    def test_full_regression_zero_fp_fn(self):
        with tempfile.TemporaryDirectory() as tmp:
            store = RuntimeStore(tmp)
            wf = Workflow(store)
            token = wf.approve("ALL")
            report = wf.run(token)
            self.assertTrue(report["summary"]["pass"])
            self.assertEqual(report["summary"]["TP"], 10)
            self.assertEqual(report["summary"]["TN"], 10)
            self.assertEqual(report["summary"]["FP"], 0)
            self.assertEqual(report["summary"]["FN"], 0)
            self.assertEqual(report["summary"]["records"], 20)
            loaded = store.load_run(report["run_id"])
            self.assertEqual(loaded["final_sha256"], report["final_sha256"])
            store.close()

    def test_unauthorized_run_refused(self):
        with tempfile.TemporaryDirectory() as tmp:
            store = RuntimeStore(tmp)
            wf = Workflow(store)
            with self.assertRaises(ApprovalRequired):
                wf.run("not-an-approval")
            store.close()

    def test_approval_single_use(self):
        with tempfile.TemporaryDirectory() as tmp:
            store = RuntimeStore(tmp)
            wf = Workflow(store)
            token = wf.approve("R01")
            wf.run(token)
            with self.assertRaises(ApprovalRequired):
                wf.run(token)
            store.close()

    def test_permission_engine_isolation(self):
        layers = [
            "DeviceApproval",
            "WebAuthn",
            "WalletSession",
            "OwnerVerification",
            "PermissionAuthorization",
        ]
        ok = evaluate_request(
            DEFAULT_POLICY,
            {"owner": "A", "scope": "INITIALIZE_ONLY", "completed_layers": layers},
        )
        self.assertTrue(ok["allow"])
        cross = evaluate_request(
            DEFAULT_POLICY,
            {
                "owner": "A",
                "acting_as": "B",
                "scope": "INITIALIZE_ONLY",
                "completed_layers": layers,
            },
        )
        self.assertFalse(cross["allow"])
        self.assertEqual(cross["reason"], "CROSS_ACCOUNT_REFUSED")
        implicit = evaluate_request(
            DEFAULT_POLICY,
            {"owner": "A", "scope": "INITIALIZE_ONLY", "completed_layers": ["DeviceApproval"]},
        )
        self.assertFalse(implicit["allow"])
        self.assertEqual(implicit["reason"], "IMPLICIT_AUTHORIZATION_REFUSED")

    def test_lab_signature_roundtrip(self):
        keys = mint_lab_keypair("lab-signer-1")
        payload = {"owner": "A", "scope": "INITIALIZE_ONLY"}
        sig = keys.sign(payload)
        self.assertTrue(keys.verify(payload, sig))
        self.assertFalse(keys.verify({**payload, "owner": "B"}, sig))

    def test_webauthn_upstream_verification(self):
        result = run_webauthn_suite()
        self.assertTrue(result["ok"], result)
        by_name = {c["name"]: c for c in result["cases"]}
        self.assertTrue(by_name["valid_assertion"]["verified"])
        for name in (
            "wrong_challenge",
            "wrong_origin",
            "wrong_rp_id",
            "wrong_type",
            "user_verification_missing",
            "counter_replay",
            "tampered_signature",
            "signed_by_other_key",
        ):
            self.assertFalse(by_name[name]["verified"], name)


if __name__ == "__main__":
    unittest.main()
