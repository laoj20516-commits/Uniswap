# Removing the two-signature 7702 / ERC-4337 path

The retired flow was code-less EOA → authorization to Simple7702Account → signed
UserOperation. New raw-7702 onboarding uses Bounded7702Delegate exclusively, through
`POST /api/onboarding/delegate-plan` and internal `delegate-bootstrap`.

## Client and configuration migration

- `approval-plan` returns only `ERC4337_PAYMASTER`, `RELAYER` or `EIP2612_PERMIT`.
  `supports7702` is optional and ignored for compatibility with older JSON clients.
  It never enables a UserOperation or automatically selects a delegate policy. When no
  sponsored path exists, the `422 NO_SPONSORED_PATH` body carries `rawEip7702Path`
  (`/api/onboarding/delegate-plan`, or `null` when the delegate path is not configured).
  A client whose signer can produce raw 7702 authorizations follows that path.
- Raw-7702 clients must display the delegate-plan disclosure, sign the returned
  chain-specific policy authorization and submit it through the trusted backend.
  Do not reinterpret a cached `EIP7702` plan as a new delegate plan.
- Removed TypeScript fields: `eip7702Delegate`, `ownerDelegatedTo7702Delegate`,
  `eip7702Ready`, `delegated7702`, `ApprovalSigners.eip7702` and the sponsored
  UserOperation `authorization` argument. `prepareSponsored7702Authorization` is removed.
  Designator helpers remain for the one-signature flow and code detection.
- Remove `EIP7702_DELEGATE_ADDRESS` from environment configuration; it is not read. The
  API and the worker log a warning at startup while it is still set (`src/retiredSettings.ts`).
  Keep bundler and paymaster configuration when ordinary smart accounts still use it.
- Cached legacy plans fail explicitly. The ERC-4337 sender rejects accounts with
  automatic 7702 authorization; the paymaster proxy refuses `eip7702Auth` and
  `authorization` fields before forwarding. No permissive signing shim is retained.

## Existing accounts and safety

No contract, storage, database or allowance migration is performed. Existing Permit2
allowances and worker pulls remain valid subject to the same on-chain limits.
Previously delegated legacy accounts are not automatically migrated or cleared. They keep
two revocation routes that do not depend on the removed client:

- `POST /api/permit2/lockdown-calldata` (owner-signed `RequestLockdownCalldata`, verified
  on-chain) returns the kill switch, `Permit2.lockdown` and `approve(spender, 0)` calldata. The
  owner sends it from their own wallet, paying gas themselves, delegated or not.
- The same response's `accountRevocation.calls` is a sponsored UserOperation from the existing
  delegated account. The paymaster proxy does not restrict the EntryPoint (v0.8 included) and
  only refuses operations that carry a new authorization (`tests/paymasterProxy.test.ts`).
  Building that UserOperation is up to the owner's wallet: the removed Simple7702 adapter is
  not shipped.

**No silent replacement.** For an owner delegated to another contract, `delegate-plan` returns
`replacesDelegation` (the current delegate) and a `disclosure.replacementWarning`.
`delegate-bootstrap` refuses with `409` unless the caller passes
`replaceDelegation` equal to that exact address. The owner must have been shown the
replacement, and an acknowledgement goes stale if the delegation changed in between.
Nothing is deployed or broadcast before that check. Replacing a delegation does not revoke
approvals already granted from the address; the warning says so.

Operators with active legacy accounts should point their owners to the revocation routes
before rollout.

Ordinary ERC-4337 account batches, EIP-2612 direct, Permit2 signatures/transfers,
account revocation builders and the future `wallet_sendCalls` design remain.
The browser-wallet client and pre-signing disclosure UI are still integration gaps,
not supplied by this removal. Delegated EOAs remain excluded from EIP-2612.

The Bounded7702Delegate contract, CREATE2 policy binding, bootstrap-once restriction,
nonce/chain/deadline checks, activation confirmation, frozen lifetime budget and both
revocation paths are unchanged. The cleanup adds no owner-paid fallback.

## Validation

Run `npm run typecheck`, `npm test` and `forge test`. Testnet acceptance is split:
`e2e:sepolia:aa` covers ERC-4337 only; `e2e:sepolia:delegate` retains the one-authorization
signature tally. EIP-2612 direct and Permit2 tests remain in their existing suites.
Historical transaction records are preserved in `SEPOLIA_HISTORY.md`; they do not
constitute a fresh run of this version.
