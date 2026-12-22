# SyncNode Bypass Security Lab — authorization policy (OPA Rego v1).
# Evaluated by archived OPA binary (P05) and mirrored in permission_engine.py.

package syncnode.bypass.auth

import rego.v1

default allow := false

deny_implicit if {
	input.completed_layers == ["DeviceApproval"]
}

missing_layer contains layer if {
	required := {
		"DeviceApproval",
		"WebAuthn",
		"WalletSession",
		"OwnerVerification",
		"PermissionAuthorization",
	}
	required[layer]
	not layer in input.completed_layers
}

cross_account if {
	input.acting_as
	input.acting_as != input.owner
}

allow if {
	not deny_implicit
	not cross_account
	count(missing_layer) == 0
	some allowed in data.allowed_scopes_by_owner[input.owner]
	allowed == input.scope
}
