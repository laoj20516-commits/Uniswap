package syncnode.device_trust.authz

import rego.v1

full_ok := {
	"DEVICE_TRUST_STATUS": "TRUST_VERIFIED",
	"DEVICE_TRUST_VERIFIED": true,
	"trustSummary": true,
	"contradictions": [],
	"device_identity_verified": true,
	"credential_valid": true,
	"credential_revoked": false,
	"credential_expired": false,
	"acting_account": "A",
	"owner_account": "A",
	"key_integrity_ok": true,
	"device_approval": true,
	"owner_authorization": true,
	"evidence_present": true,
	"lab_only": true,
}

test_allow_all_conditions if {
	allow with input as full_ok
}

test_deny_contradictions if {
	not allow with input as object.union(full_ok, {"contradictions": ["x"]})
	"STATUS_CONTRADICTION" in deny with input as object.union(full_ok, {"contradictions": ["x"]})
}

test_deny_device_identity_unverified if {
	not allow with input as object.union(full_ok, {"device_identity_verified": false})
	"DEVICE_IDENTITY_UNVERIFIED" in deny with input as object.union(full_ok, {"device_identity_verified": false})
}

test_deny_credential_invalid if {
	not allow with input as object.union(full_ok, {"credential_valid": false})
	"CREDENTIAL_INVALID" in deny with input as object.union(full_ok, {"credential_valid": false})
}

test_deny_credential_revoked if {
	not allow with input as object.union(full_ok, {"credential_revoked": true})
	"CREDENTIAL_REVOKED_OR_EXPIRED" in deny with input as object.union(full_ok, {"credential_revoked": true})
}

test_deny_credential_expired if {
	not allow with input as object.union(full_ok, {"credential_expired": true})
	"CREDENTIAL_REVOKED_OR_EXPIRED" in deny with input as object.union(full_ok, {"credential_expired": true})
}

test_deny_cross_account if {
	not allow with input as object.union(full_ok, {"acting_account": "B"})
	"CROSS_ACCOUNT_ACCESS" in deny with input as object.union(full_ok, {"acting_account": "B"})
}

test_deny_key_integrity if {
	not allow with input as object.union(full_ok, {"key_integrity_ok": false})
	"KEY_INTEGRITY_FAILED" in deny with input as object.union(full_ok, {"key_integrity_ok": false})
}

test_deny_missing_device_approval if {
	not allow with input as object.union(full_ok, {"device_approval": false})
	"MISSING_DEVICE_APPROVAL" in deny with input as object.union(full_ok, {"device_approval": false})
}

test_deny_missing_owner_authorization if {
	not allow with input as object.union(full_ok, {"owner_authorization": false})
	"MISSING_OWNER_AUTHORIZATION" in deny with input as object.union(full_ok, {"owner_authorization": false})
}

test_deny_missing_evidence if {
	not allow with input as object.union(full_ok, {"evidence_present": false})
	"MISSING_EVIDENCE" in deny with input as object.union(full_ok, {"evidence_present": false})
}

test_deny_summary_claims_formal_verified if {
	bad := object.union(full_ok, {
		"DEVICE_TRUST_VERIFIED": false,
		"summaryZh": "DEVICE_TRUST_STATUS=TRUST_VERIFIED · DEVICE_TRUST_VERIFIED=true",
	})
	not allow with input as bad
	"SUMMARY_CLAIMS_FORMAL_VERIFIED" in deny with input as bad
}

test_deny_status_inconsistent if {
	not allow with input as object.union(full_ok, {"DEVICE_TRUST_STATUS": "INCONSISTENT"})
	"STATUS_INCONSISTENT" in deny with input as object.union(full_ok, {"DEVICE_TRUST_STATUS": "INCONSISTENT"})
}

test_deny_deposit_without_device_ready if {
	bad := object.union(full_ok, {"depositReady": true, "DEPOSIT_DEVICE_READY": false})
	not allow with input as bad
	"DEPOSIT_WITHOUT_DEVICE_READY" in deny with input as bad
}
