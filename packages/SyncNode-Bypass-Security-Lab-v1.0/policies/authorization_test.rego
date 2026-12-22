package syncnode.bypass.auth

import rego.v1

scopes := {
	"A": ["INITIALIZE_ONLY", "LAB_TRANSFER_SIM"],
	"B": ["INITIALIZE_ONLY"],
	"C": ["INITIALIZE_ONLY"],
}

full_layers := [
	"DeviceApproval",
	"WebAuthn",
	"WalletSession",
	"OwnerVerification",
	"PermissionAuthorization",
]

test_allow_explicit_full_chain if {
	allow with input as {
		"owner": "A",
		"scope": "LAB_TRANSFER_SIM",
		"completed_layers": full_layers,
	}
		with data.allowed_scopes_by_owner as scopes
}

test_deny_implicit_device_only if {
	not allow with input as {
		"owner": "A",
		"scope": "LAB_TRANSFER_SIM",
		"completed_layers": ["DeviceApproval"],
	}
		with data.allowed_scopes_by_owner as scopes
}

test_deny_cross_account if {
	not allow with input as {
		"owner": "A",
		"acting_as": "B",
		"scope": "LAB_TRANSFER_SIM",
		"completed_layers": full_layers,
	}
		with data.allowed_scopes_by_owner as scopes
}

test_deny_missing_webauthn if {
	not allow with input as {
		"owner": "A",
		"scope": "LAB_TRANSFER_SIM",
		"completed_layers": [
			"DeviceApproval",
			"WalletSession",
			"OwnerVerification",
			"PermissionAuthorization",
		],
	}
		with data.allowed_scopes_by_owner as scopes
}

test_deny_scope_not_allowed if {
	not allow with input as {
		"owner": "B",
		"scope": "LAB_TRANSFER_SIM",
		"completed_layers": full_layers,
	}
		with data.allowed_scopes_by_owner as scopes
}
