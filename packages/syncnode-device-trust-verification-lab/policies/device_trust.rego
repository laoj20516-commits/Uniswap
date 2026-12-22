# Device Trust Verification Lab — U04 OPA policy (Rego v1).
# Independent DENY/ALLOW on experimental evidence only.
# Does not replace authn/signing; does not flip R5.59.1 DEVICE_TRUST_VERIFIED.

package syncnode.device_trust.authz

import rego.v1

default allow := false

# --- DENY reasons (collectable) ---

deny contains "STATUS_CONTRADICTION" if {
	input.contradictions
	count(input.contradictions) > 0
}

deny contains "STATUS_FORMAL_SPLIT_CLAIM" if {
	input.DEVICE_TRUST_STATUS == "TRUST_VERIFIED"
	input.DEVICE_TRUST_VERIFIED == true
	input.trustSummary == true
	count(input.contradictions) > 0
}

deny contains "DEVICE_IDENTITY_UNVERIFIED" if {
	input.device_identity_verified != true
}

deny contains "CREDENTIAL_INVALID" if {
	input.credential_valid != true
}

deny contains "CREDENTIAL_REVOKED_OR_EXPIRED" if {
	input.credential_revoked == true
}

deny contains "CREDENTIAL_REVOKED_OR_EXPIRED" if {
	input.credential_expired == true
}

deny contains "CROSS_ACCOUNT_ACCESS" if {
	input.acting_account
	input.owner_account
	input.acting_account != input.owner_account
}

deny contains "KEY_INTEGRITY_FAILED" if {
	input.key_integrity_ok != true
}

deny contains "MISSING_DEVICE_APPROVAL" if {
	input.device_approval != true
}

deny contains "MISSING_OWNER_AUTHORIZATION" if {
	input.owner_authorization != true
}

deny contains "MISSING_EVIDENCE" if {
	input.evidence_present != true
}

deny contains "LAB_ONLY_VIOLATION" if {
	input.lab_only != true
}

deny contains "FORMAL_WITHOUT_TRUST_STATUS" if {
	input.DEVICE_TRUST_VERIFIED == true
	input.DEVICE_TRUST_STATUS != "TRUST_VERIFIED"
}

deny contains "SUMMARY_CLAIMS_FORMAL_VERIFIED" if {
	input.DEVICE_TRUST_VERIFIED != true
	is_string(input.summaryZh)
	contains(lower(input.summaryZh), "device_trust_verified=true")
}

deny contains "STATUS_INCONSISTENT" if {
	input.DEVICE_TRUST_STATUS == "INCONSISTENT"
}

deny contains "DEPOSIT_WITHOUT_DEVICE_READY" if {
	input.depositReady == true
	input.DEPOSIT_DEVICE_READY != true
}

allow if {
	count(deny) == 0
	input.DEVICE_TRUST_STATUS == "TRUST_VERIFIED"
	input.DEVICE_TRUST_VERIFIED == true
	input.device_identity_verified == true
	input.credential_valid == true
	input.credential_revoked != true
	input.credential_expired != true
	input.key_integrity_ok == true
	input.device_approval == true
	input.owner_authorization == true
	input.evidence_present == true
	input.lab_only == true
	not cross_account
}

cross_account if {
	input.acting_account
	input.owner_account
	input.acting_account != input.owner_account
}
