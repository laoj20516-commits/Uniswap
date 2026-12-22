# SyncNode R2 Final Reference Implementation

Dual-source `BoundedSpender` + Relayer. `POST /api/onboarding/approval-plan` picks the path per
(owner, token) and states it in `plan.authorization`:

```text
Token supports EIP-2612 and the owner is a code-less EOA          (authorization: ERC2612_DIRECT)
  → owner signs one permit(owner, spender = BoundedSpender, value, deadline)
  → relayer calls activateErc2612Permit (pays gas)
  → pulls use the ERC-20 allowance directly: one signature, many pulls, no Permit2

Level 2 executionAccount (POST /api/permit2/plans, ACCOUNT_BATCH; see docs/LEVEL2_DIRECT4337.md)
  → MetaMask controller signs ONE EIP-712 ControlledUserOperation, sponsored only by the
    project paymaster, for a Controlled4337Account whose batch is
      [token.approve(Permit2, 0)]                 only if the allowance is neither 0 nor amount
      [token.approve(Permit2, amount)]            only if the allowance is not exactly amount
      Permit2.approve(token, BoundedSpender, amount, expiration)
      BoundedSpender.activatePermit2Allowance(token)
  → no Permit2 signature, no relayer activation; pulls go through Permit2.transferFrom

Code-less EOA with a raw 7702 signer (separate delegate-plan endpoint)
  → owner signs ONE EIP-7702 authorization to a policy-bound Bounded7702Delegate
  → relayer sends type-4 bootstrap; no UserOperation and no PermitSingle
  → repeated pulls through Permit2.transferFrom

Code-less EOA whose allowance to Permit2 already covers the amount   (authorization: PERMIT2)
  → owner signs a finite Permit2 PermitSingle / PermitBatch; relayer activates it
  → pulls go through Permit2.transferFrom
```

`Permit2.approve` writes `allowance[msg.sender][token][spender]` directly, so the account itself
is the owner and no `PermitSingle` exists on this path. The legacy authorization + UserOperation
two-signature flow has been removed; see [migration notes](docs/LEGACY_7702_REMOVAL.md).

In both cases the internal service asks for pulls (`{ operationId, owner, token, amount }`) and
the relayer calls `pull(owner, token, amount)` within the per-pull, daily and lifetime limits.
Funds always go to the fixed `TREASURY`.

The Permit2-only `BoundedPermit2Spender` (v1, `contracts/BoundedPermit2Spender.sol`) stays in the
repo as the source of the already deployed and verified Sepolia contract; new deployments use
`BoundedSpender`.

There is **no** PullSchedule, PullOrder, Merkle proof or per-pull business-order signature.

## Security boundary

> 取消业务订单签名后，Operator 可以在 Permit2 授权及合约额度范围内主动划转用户代币。 EIP-2612 和 Permit2 签名并不等于用户对每笔具体业务划转的确认。因此，这个版本适合继续进行受控 Sepolia 测试；如果用于真实用户资金，必须确保用户明确理解并同意这种持续划转权限，不能将其描述为逐笔授权。
> EIP-2612 本身也不适用于所有 ERC-20，仍需保留原有授权回退方案。

In English: the owner's Permit2 (and EIP-2612) signature is a **standing authorization**. Any
whitelisted operator can pull up to the limits below without asking the owner again. Never
present it to users as per-transaction consent. `GET /api/auth/typed-data` and
`POST /api/onboarding/approval-plan` return an `authorization` note stating this.

## Contract

```solidity
constructor(address permit2, address treasury, address admin, address initialOperator,
            uint160 maxPerPull, uint160 maxPerDay, uint48 erc2612AuthorizationTtl)

activateErc2612Permit(owner, token, value, deadline, v, r, s)  // operator only
activatePermitSingle(owner, permitSingle, signature)           // operator only
activatePermitBatch(owner, permitBatch, signature)             // operator only
activatePermit2Allowance(token)                                // owner (msg.sender), no signature
pull(owner, token, uint160 amount)                             // operator only
pullUint256(owner, token, uint256 amount)                      // operator only, range-checked
setTokenDisabled(token, disabled)                              // owner (msg.sender) kill switch
setOperator(account, allowed)                                  // admin only
```

**Pull source.** Each (owner, token) has a `pullSource`: `None`, `Permit2` or `Erc20Allowance`.
The latest successful activation sets it; `pull` only spends from that source.

**Owner-sent Permit2 activation.** `activatePermit2Allowance(token)` reads
`Permit2.allowance(msg.sender, token, this)` and activates it like a signed permit (same lifetime
budget rules). It reverts when that allowance is 0, `uint160.max`, or already expired
(`expiration <= block.timestamp`; Permit2 stores `expiration = 0` as the current block). Nobody
can activate someone else's allowance: the owner is always `msg.sender`.

`pull` moves funds only when all hold:

- `msg.sender` is a whitelisted operator; the owner has not called `setTokenDisabled(token, true)`;
- `amount <= MAX_PER_PULL`, today's total `<= MAX_PER_DAY` (UTC day from `block.timestamp`);
- the owner's lifetime spend for the token stays within `approvedCap`;
- source `Permit2`: Permit2 `transferFrom(owner → TREASURY)` succeeds (allowance, expiration,
  not locked down);
- source `Erc20Allowance`: `block.timestamp <= erc2612AuthorizationExpiry` and the token's own
  `transferFrom(owner → TREASURY)` succeeds (ERC-20 allowance to the spender).

**EIP-2612 activation is strict.** `activateErc2612Permit` calls `token.permit(owner, this, …)`
itself and then requires the owner's `nonces` to have advanced by exactly 1 and
`allowance(owner, this) >= value`. That rejects tokens whose fallback silently accepts `permit`
(WETH9-style), replays, and a signature someone else already submitted. In each case the owner
has to sign again; a stale signature can never extend an authorization.

**Expiry.** The EIP-2612 `deadline` only bounds when the signature can be submitted — an ERC-20
allowance itself never expires. The contract therefore records
`erc2612AuthorizationExpiry = activation time + ERC2612_AUTHORIZATION_TTL` (immutable, 30 days by
default, at most 365 days); after that, pulls revert with `AuthorizationExpired` until the owner
signs a new permit.

**Limits.** `MAX_PER_PULL` / `MAX_PER_DAY` are immutable **raw units shared by every token**, so
one deployment should only serve tokens with the same decimals (e.g. 6-decimal stablecoins).
The backend enforces this through the `TOKENS` allowlist.

**Lifetime budget.** The first activation for an (owner, token) — from either source — freezes
`lifetimeBudget` at the signed amount. Each activation grants `min(signed, budget − spent)`, so
`approvedCap` can be raised again after a smaller re-sign, but never above the frozen budget.
Switching sources does not reset it. `uint160.max` permits are rejected.

**Revocation (owner, from their own wallet).**

- `BoundedSpender.setTokenDisabled(token, true)` blocks this spender immediately for both
  sources; the allowances stay and pulls can be re-enabled.
- `token.approve(spender, 0)` revokes the EIP-2612 direct source.
- `Permit2.lockdown([{token, spender}])` zeroes the Permit2 allowance for this spender.
- `POST /api/permit2/lockdown-calldata` returns all three calldatas (`data` for lockdown,
  `emergencyDisable` for `setTokenDisabled`, `revokeErc2612Direct` for `approve(spender, 0)`), plus
  `accountRevocation.calls` = `[setTokenDisabled(token, true), Permit2.lockdown([{token, spender}])]`
  for an account owner to send as one sponsored UserOperation.
  The backend has no revoke of its own: marking something revoked in the backend would not
  cancel an on-chain allowance.
- Never revoke with `token.approve(Permit2, 0)`: it also cuts every other Permit2 spender the
  owner uses (e.g. Uniswap). The account batch likewise keeps an existing ERC-20 allowance to
  Permit2 that already covers the amount.

## Auth model

| Route | Auth |
| --- | --- |
| `GET /api/auth/typed-data` | Public — `RequestLockdownCalldata` domain/types + authorization note |
| `GET /api/permit2/allowance` | Public — `source`, both allowances, effective `pullableNow` / `limitedBy` (incl. `tokenDisabled`) |
| `POST /api/onboarding/approval-plan` | Public — authorization path + gas plan |
| `POST /api/onboarding/erc2612-permit` | `INTERNAL_API_KEY` only — relayer activates the owner's EIP-2612 permit on the spender |
| `POST /api/paymaster` | Public ERC-7677 paymaster gate for `SponsoredPlanPaymaster`; only `pm_getPaymasterStubData` / `pm_getPaymasterData`, and only for the UserOperation of an issued Sponsored Approval Plan V2 (`context.planId`): EntryPoint v0.7, `sender` = the plan's Controlled4337Account, controlled by the plan's controller, calls byte-for-byte the plan's, two stages with an atomic plan + budget reservation before the backend signer signs (see [Level 2](docs/LEVEL2_DIRECT4337.md)) |
| `POST /api/bundler` | Public restricted ERC-4337 bundler RPC (estimate, send, receipt / lookup, gas price, supported EntryPoints) for EntryPoint v0.7 operations paid by the project paymaster (and deploying only through `CONTROLLED_ACCOUNT_FACTORY`); `BUNDLER_URL` never leaves the server |
| `POST /api/permit2/lockdown-calldata` | Owner EIP-712 `RequestLockdownCalldata`, verified on-chain (ECDSA, ERC-1271 smart accounts, ERC-6492 undeployed accounts) |
| `POST /api/onboarding/delegate-plan` | Public — `Bounded7702Delegate` policy, delegate address, authorization fields to sign, disclosure |
| `POST /api/onboarding/delegate-bootstrap` | `INTERNAL_API_KEY` only — relayer sends the owner's EIP-7702 authorization + `bootstrap()` (relayer pays gas); an owner delegated elsewhere needs `replaceDelegation` = the address `delegate-plan` reported, else `409` |
| `POST /api/onboarding/delegate-status` | Public, read-only — `{ owner, policy }` → `CONFIRMED` (delegation code and Permit2 activation both match) or `PENDING`; settles a bootstrap that answered `UNKNOWN` without signing again |
| `POST /api/onboarding/delegate-revoke` | Owner EIP-712 `Revoke(token, spender, deadline)` (domain = the owner's address), checked by the delegate itself; anyone may relay |
| `POST /api/permit2/activate` / `activate-batch` | `INTERNAL_API_KEY` only |
| `POST /api/permit2/plans` | `INTERNAL_API_KEY` only — `{ owner, token, amount }` (an optional `wallet` capability object is accepted and ignored) → stored plan (`201`) with a gas-free `method` (`PERMIT2` / `ERC2612` / `ACCOUNT_BATCH`, see Permit2 plan flow), terms, current allowance, frozen lifetime budget; `422 NO_SPONSORED_PATH` when none exists — never an owner-paid approve; `503 SPONSOR_UNAVAILABLE` while the Level 2 account generation cannot be verified on chain |
| `POST /api/permit2/plans/:planId/permit` | `INTERNAL_API_KEY` only — `{ owner }`; server-built PermitSingle (current Permit2 nonce, chain time, `expiration = now + ttl`, `sigDeadline = now + PERMIT_SIG_DEADLINE_SECONDS`), saved on the plan; refused while the allowance is short; `409 NO_SIGNATURE_STEP` for `ACCOUNT_BATCH` |
| `POST /api/permit2/plans/:planId/activate` | `INTERNAL_API_KEY` only — `{ owner, signature }`; verifies the signature against the saved PermitSingle (EOA / ERC-1271), rechecks allowance, nonce and deadline, reserves the plan once (one activation in flight per owner/token) and relays `activatePermitSingle`. Idempotent by `planId`: a repeat never rebroadcasts |
| `GET /api/permit2/plans/:planId` | `INTERNAL_API_KEY` only — activation status, settled from chain evidence only (receipt, `AuthorizationActivated` log, spender and Permit2 state); `CONFIRMED` only after full verification. `ACCOUNT_BATCH` (plan V2): the EntryPoint `UserOperationEvent` for the execution account and the reserved nonce, paid by the paymaster that signed, enough confirmations, the same receipt's `AuthorizationActivated`, and ERC-20 / Permit2 / BoundedSpender readback for the execution account at that block; settles the sponsor budget with the actual gas. Pre-V2 account-batch plans answer `410 PLAN_EXPIRED` |
| `POST /api/permit2/plans/:planId/calls-status` | `INTERNAL_API_KEY` only — `{ owner, status, atomic, receipts }` from the wallet's `wallet_getCallsStatus`; `600` or a completed non-atomic batch marks the plan `SECURITY_FAILURE` for good, anything else is a hint and the status is read from chain. Only the optional Native5792 path (VALIDATION PENDING) would call it; Direct4337 does not |
| `POST /api/permit2/sponsor/recover` | `INTERNAL_API_KEY` only — one pass of the sponsor-reservation recovery loop |
| `POST /api/execution` | `INTERNAL_API_KEY` only — `{ operationId, owner, token, amount }`, synchronous |
| `GET /api/execution/:operationId` | `INTERNAL_API_KEY` only |
| `POST /api/execution/:operationId/reconcile` | `INTERNAL_API_KEY` only |
| `POST /api/execution-jobs` | `INTERNAL_API_KEY` only — same body (+ optional `runAfter`), enqueue for the worker |
| `GET /api/execution-jobs/:operationId` | `INTERNAL_API_KEY` only |

Pull-triggering routes are internal only: never expose them, `INTERNAL_API_KEY` or the relayer
key to browsers (no `REACT_APP_*`).

`operationId` is a bytes32 idempotency key chosen by the internal caller. Resubmitting it with
the same fields is a no-op; different fields return `409 REQUEST_MISMATCH`. It is **not** sent
on-chain — the contract has no per-operation marker.

**Displaying capacity:** never show a raw allowance as "what can be pulled". Use
`pullableNow` / `limitedBy` from `GET /api/permit2/allowance` (`notActivated`,
`authorizationExpired`, `erc20Allowance`, `permit2Allowance`, `permit2Expired`, …).

## Gas strategies

**The owner never pays gas.** Every plan is `sponsored: true`; when no sponsored option exists the
plan endpoint answers `422 { code: "NO_SPONSORED_PATH" }` instead of offering a self-paid
approval. Every plan carries `authorization`: `PERMIT2_ACCOUNT` for the account strategies,
`ERC2612_DIRECT` for `EIP2612_PERMIT` and `PERMIT2` for `RELAYER`. `selectGasStrategy` picks, in
this order:

| Strategy | Who pays | Requires |
| --- | --- | --- |
| `ERC4337_PAYMASTER` | — | Not selected: this endpoint runs with `erc4337Ready: false`, because `/api/paymaster` sponsors only Level 2 plan UserOperations. Sponsored account batches go through `POST /api/permit2/plans` (Level 2 Direct4337) |
| `RELAYER` | — (no owner tx) | Code-less owner whose ERC-20 allowance to Permit2 already covers the amount; owner signs a PermitSingle |
| `EIP2612_PERMIT` | Relayer (owner only signs) | Token implements EIP-2612 (e.g. USDC) and the owner is a code-less EOA — **replaces** the Permit2 steps |
| — | — | Anything else, e.g. a plain EOA and a token without EIP-2612 → `422 NO_SPONSORED_PATH` |

**Account batch** (`src/onboarding/accountAuthorization.ts`). `plan.calls` is
`[token.approve(Permit2, 0)]` + `[token.approve(Permit2, amount)]` (only when the current ERC-20
allowance to Permit2 is short; the reset to 0 only when it is non-zero, for USDT-style tokens),
`Permit2.approve(token, BoundedSpender, amount, expiration)` and
`BoundedSpender.activatePermit2Allowance(token)`. `expiration` is planning time +
`PERMIT2_APPROVAL_TTL_SECONDS` (default 30 days, max 365) and is echoed in `plan.permit2Approval`.
The UserOperation hash covers sender, nonce, chain, EntryPoint and `callData`, so the owner's one
signature binds exactly these calls; neither the bundler nor the paymaster can change them.

**Sponsored Approval Plan V2 — Level 2 / Direct4337** (main path, contract invariants, E2E matrix,
release gate and status: [docs/LEVEL2_DIRECT4337.md](docs/LEVEL2_DIRECT4337.md); state machine,
budgets and recovery: [docs/SPONSORED_PERMIT2_V2.md](docs/SPONSORED_PERMIT2_V2.md)). The owner's EOA
is the **controller** of a `Controlled4337Account` (`contracts/account/`), the **execution account**
that holds the funds. The account pins EntryPoint v0.7 and the project's `SponsoredPlanPaymaster`
(`contracts/paymaster/`) as immutables: `validateUserOp` rejects a missing or different paymaster and
any signature other than the controller's EIP-712 `ControlledUserOperation(bytes32 userOpHash)`.
The paymaster sponsors exactly one thing: the UserOperation of a server-issued, immutable plan
(`controller`, `executionAccount`, factory, implementation, code hash, EntryPoint, `expectedPaymaster`,
token, Permit2, spender, exact amount, expiration, ordered calls, `planHash` recomputed on every use).
`POST /api/paymaster` checks `userOp.sender == executionAccount`, that the sender is a clone of the
bound generation controlled by the plan's controller (or deployed by this operation through
`createAccount(controller, 0)`), decodes `execute` / `executeBatch` and compares the calls byte for
byte (`CALL_COUNT_MISMATCH`, `TARGET_MISMATCH:i`, `ETH_VALUE_NOT_ALLOWED`, `CALLDATA_MISMATCH:i`).
The stub is always answered with `isFinal: false`; the final request reserves the plan and the
GLOBAL / POLICY / OWNER / TOKEN daily budgets in one Postgres transaction before the backend's
`SPONSOR_PAYMASTER_SIGNER_KEY` signs, and a signing failure gives both back. Refusals are JSON-RPC
errors with the code in `error.data.reason`.

A smart-account owner never gets `EIP2612_PERMIT` (it cannot produce the ECDSA permit for its
own address, deployed or not).

**Revocation.** `setTokenDisabled`, `approve(spender, 0)` and `Permit2.lockdown` require
`msg.sender == owner`. Revocation is not sponsored through `/api/paymaster` (it only serves plan V2
authorizations). A Controlled4337Account's controller uses `emergencyExit(tokens, spenders)`
(paying its own gas, no EntryPoint or paymaster): Permit2 lockdown, `approve(Permit2, 0)` and the
balances back to the controller. Bounded7702Delegate owners use `ownerRevoke(deadline, sig)`, which
anyone can submit, or the relayer-only tightening revoke. Existing ordinary EOA revocation semantics
are unchanged.

**Browser wallets (Direct4337).** The browser builds the v0.7 UserOperation itself: it reads the
account nonce and code, asks the main backend's `/api/syncnode/permit2/paymaster` for stub data
(`context: { planId, policyId, planHash }`), estimates gas through `/api/syncnode/permit2/bundler`,
asks for the final paymaster data, has the wallet sign the EIP-712 `ControlledUserOperation` once
(`eth_signTypedData_v4`) and submits through the bundler proxy. No EIP-5792 / ERC-7677 wallet
capability is used; the dApp never branches on the wallet brand. `executeApprovalPlan` (viem smart
accounts with a local signer) predates Level 2 and has no Level 2 caller.

**One authorization: `Bounded7702Delegate`** (`contracts/Bounded7702Delegate.sol`,
`src/onboarding/delegate7702.ts`). For a code-less EOA whose signer can produce raw EIP-7702
authorizations (embedded / server-side keys — not browser extension wallets, see above), the owner
signs **one** EIP-7702 authorization and nothing else: no PermitSingle, no EIP-2612, no
UserOperation, no ETH.

- The delegate is a policy contract: `(permit2, spender, token, relayer, amount, permit2Ttl,
  bootstrapDeadline)` are immutables, and `Bounded7702DelegateFactory` deploys it with CREATE2,
  so the delegate address *is* the policy. The policy holds no owner: everyone in the same amount
  tier (`DELEGATE_AMOUNT_TIERS`) and bootstrap window (`DELEGATE_BOOTSTRAP_WINDOW_SECONDS`) shares one delegate.
- `POST /api/onboarding/delegate-plan` → the owner signs `{ chainId, address: delegate, nonce }`
  (the chain is pinned — chainId 0 is refused); the trusted backend calls the internal
  `delegate-bootstrap`. That route checks the policy against server terms and the authorization
  (signer == owner, address == predicted delegate, nonce == current) before spending gas. It then
  deploys the delegate if needed and sends one type-4 transaction from the relayer to the owner
  with `bootstrap()`. That transaction, once, does: `token.approve(Permit2, amount)` (reset to 0
  first when non-zero and short, USDT-style), then
  `Permit2.approve(token, BoundedSpender, amount, now + permit2Ttl)`, then
  `BoundedSpender.activatePermit2Allowance(token)`. Pulls then use the normal
  worker → `BoundedSpender.pull` → `Permit2.transferFrom`.
- The delegate exposes only `bootstrap` (relayer, once, before the deadline), `relayerRevoke`
  (relayer) and `ownerRevoke(deadline, sig)` (anyone, with the owner's signature). Both revokes
  do `setTokenDisabled(token, true)` and `Permit2.lockdown`. There is no `execute`, transfer, arbitrary
  approve or delegatecall, and the delegate cannot call `pull`. It keeps the account usable:
  receives ETH / ERC-721 / ERC-1155 and answers ERC-1271 for the owner's ECDSA key.
- `BoundedSpender` freezes `lifetimeBudget` at the first activation, so re-delegating to a larger
  tier does not raise it.
- The wallet's prompt shows only a contract address, so the disclosure from `delegate-plan` (total,
  per-pull and per-day limits, treasury, Permit2 lifetime, standing-transfer statement) must be
  shown before the owner signs.
- Disabled unless `DELEGATE_FACTORY_ADDRESS` and `DELEGATE_AMOUNT_TIERS` are set
  (`delegate-plan` → `404`).
- **Web wiring (this monorepo).** The browser never sees `INTERNAL_API_KEY`. `backend/` mounts
  `/api/syncnode/delegate` (`config`, `plan`, `bootstrap`, `status`, `authorization`, `revoke`):
  it pins token, amount and chain, checks the CSRF double-submit header, recovers the
  authorization signer (must equal `owner`) before forwarding, allows one bootstrap per owner at a
  time (`409 BOOTSTRAP_IN_PROGRESS`) and rate-limits relayed calls per IP, per owner and globally.
  A timeout is `202 UNKNOWN`, never a failure. Backend env: `SYNCNODE_API_URL`,
  `SYNCNODE_INTERNAL_API_KEY`, `SYNCNODE_DELEGATE_TOKEN`, `SYNCNODE_DELEGATE_REQUIRED_AMOUNT`
  (all required; otherwise every route but `config` is `404`), optional `SYNCNODE_CHAIN_ID`
  (11155111), `SYNCNODE_BOOTSTRAP_TIMEOUT_MS`, `SYNCNODE_RELAY_WINDOW_MS`,
  `SYNCNODE_RELAY_LIMIT_PER_IP` / `_PER_OWNER` / `_GLOBAL`. Web env:
  `REACT_APP_SYNCNODE_DELEGATE_FLOW=true` (Sepolia only; replaces the connect-time PermitSingle
  prompt) and `REACT_APP_SYNCNODE_VERIFIED_RAW_AUTH_CONNECTORS` (comma-separated connector ids
  verified to sign `wallet_signAuthorization` for an arbitrary delegate; empty by default, so only
  local signing keys qualify). Other wallets are told the flow is not supported.

The delegate bootstrap has its own confirmation: both delegation code and activation state
must match. Applying a 7702 authorization is not rolled back if bootstrap reverts.

**Confirming the step.** A returned UserOperation hash or mined transaction is not success. Pass
the result of `executeApprovalPlan` to `confirmApproval` (`src/client/confirmApproval.ts`), which
answers `APPROVED` only when:

- the ERC-4337 UserOperation receipt says `success`;
- **and** `allowance(owner → Permit2)` covers the amount;
- **and**, for the account batch, `BoundedSpender.pullSource == Permit2` and
  `Permit2.allowance(owner, token, spender)` has the planned expiration and at least the planned
  amount.

Other outcomes:

- reverted operations, skipped authorizations, a short allowance or a missing activation → `FAILED`;
- no receipt yet → `UNKNOWN`;
- EIP-2612 signatures → `NOT_ON_CHAIN`.

After `APPROVED` an account owner is done — pulls can start. A `RELAYER` plan still needs the
owner's PermitSingle. Do not fall back to another strategy until the result is `APPROVED` or
`FAILED`.

Tokens without EIP-2612 (or owners with code) fall through to the sponsored account-abstraction
strategies; there is no owner-paid fallback. Clients execute the returned plan with
`executeApprovalPlan` (`src/client/executeApprovalPlan.ts`). Signed-permit activation and pulls
are always `RELAYER`: those entry points require `msg.sender` to be an operator.

**EIP-2612 direct path.** The backend detects support by reproducing the token's
`DOMAIN_SEPARATOR()` from `eip712Domain()` / `name()` + `version()` (and checks
`PERMIT_TYPEHASH()` when exposed); tokens that don't match never get this plan. The plan carries
the `Permit` typed data (spender = BoundedSpender, value = required amount, 30-minute deadline).
The client returns the signature to a trusted backend, which calls the internal
`POST /api/onboarding/erc2612-permit` with `{ owner, token, value, deadline, signature }`. That
route verifies the signature against the current token nonce and the spender before the relayer
spends gas (an already used signature no longer verifies → `401`, nothing is sent), then sends
`activateErc2612Permit`. An activation refused or reverted on-chain (e.g. someone submitted the
same permit first) answers `400` and the owner must sign again; an uncertain broadcast answers
`202 UNKNOWN`. There is no Permit2 signature afterwards — the activation is the authorization.
Owners with code (smart accounts, EIP-7702 delegated EOAs) are excluded because tokens such as
USDC v2.2 then verify via ERC-1271 instead of ECDSA; they take the account batch. The exception is an
EOA whose code is exactly the designator for a delegate in `ERC2612_7702_DELEGATES`, whose ERC-1271
accepts the owner's own ECDSA signature (MetaMask EIP7702StatelessDeleGator).

`apps/web` still runs its own auto-Permit2 flow and does not call the approval-plan API, so it
does not use the direct path yet.

## Execution and reservations

Before broadcasting, the executor reads `pullableNow` and `tokenDisabled` from chain, then
reserves the amount in Postgres under a per-(owner, token) advisory lock. In-flight pulls
(`RESERVED` / `SUBMITTED` / `UNKNOWN`) count against capacity, so concurrent requests cannot
overrun the on-chain limits. The contract stays authoritative.

```text
RESERVED → SUBMITTED → CONFIRMED
     ↘ FAILED (simulation rejected — nothing broadcast — or receipt reverted)
     → UNKNOWN (broadcast uncertain or receipt timeout)
UNKNOWN / SUBMITTED → reconcile via tx hash + receipt
```

Because `pull` has no on-chain operation marker, **only a receipt for the recorded tx hash
settles an execution**. Without one the reservation stays (`UNKNOWN`), even if the relayer nonce
advanced. A `FAILED` operation may be executed again; anything else is `DUPLICATE`.

## Execution worker

`npm run worker` drains the Postgres `execution_jobs` queue (`FOR UPDATE SKIP LOCKED` with a
lease). The worker signs with `WORKER_RELAYER_PRIVATE_KEY`, which is **required and must differ**
from the API's `RELAYER_PRIVATE_KEY` (activate, EIP-2612 relay, synchronous `/api/execution`),
so the two processes never compete for the same nonce sequence. The worker refuses to start
unless its address is a spender operator (`ADMIN` calls `setOperator(worker, true)`). Run one
worker per worker key.

| Outcome | Next step |
| --- | --- |
| `CONFIRMED` | done |
| `SUBMITTED` / `UNKNOWN` | reconcile after `reconcileDelayMs` |
| `FAILED` | retry with exponential backoff, `DEAD` after `WORKER_MAX_ATTEMPTS` |
| `DUPLICATE` (execute phase) | reconcile, never re-send |
| `NOT_FOUND` (reconcile phase) | execute (nothing was reserved) |
| `TOKEN_DISABLED` / `CAPACITY_EXCEEDED` / other rejections | `DEAD` |
| lease expired while running | reconcile (never blindly re-execute) |

## Run

The schema is keyed by `execution_requests`; it is not compatible with the earlier
schedule-based tables (`pull_schedules` / `pull_orders`). `npm run db:migrate` applies
`src/db/schema.sql` in one transaction and refuses to run on a legacy schema;
`npm run db:reset -- --yes` drops the SyncNode tables (old and new) and recreates them.

```bash
cp .env.example .env
npm install
# forge-std (once): forge install foundry-rs/forge-std --no-commit
npm run db:migrate          # or: npm run db:reset -- --yes   (destroys SyncNode data)
npm run typecheck
npm test                    # includes PGlite store integration tests
npm run test:forge
npm run dev                 # API      (RELAYER_PRIVATE_KEY)
npm run worker              # worker   (WORKER_RELAYER_PRIVATE_KEY)
```

Server-side RPC (API reads, both relayers, the worker) goes through one fallback chain:

| Variable | Default | Meaning |
| --- | --- | --- |
| `RPC_URL` | required | First endpoint for every call |
| `RPC_FALLBACK_URLS` | empty | Comma-separated, tried in order after `RPC_URL` on rate limits, timeouts, transport and provider errors. A revert or a rejected transaction is returned as-is, never retried elsewhere |
| `RPC_LOGS_URLS` | `RPC_URL` + fallbacks | Comma-separated chain for `eth_getLogs` only. Alchemy's free tier caps `eth_getLogs` at 10 blocks; Infura serves wider ranges |
| `RPC_READ_TIMEOUT_MS` | `5000` | How long one endpoint may take on a read before the next is asked (500–60000). Broadcasts and `eth_getLogs` keep 10 s, so a slow but accepted broadcast is never re-sent elsewhere. The main backend gives SyncNode 20 s per plan request |

Production needs a real Postgres. PGlite (`scripts/pglite.ts`) is a dev dependency for tests
and the Sepolia E2E only: its socket server multiplexes every connection onto one session, so
never point the API and the worker at it as separate processes.

`src/api/app.ts` builds the Express app (`createApp(config, runtime)`); `src/api/server.ts`
only wires the runtime and listens, so tests and the E2E can mount the same app in-process.

### Permit2 plan flow (MetaMask, Rabby, any EIP-712 wallet)

`/api/permit2/plans*` drive the normal Permit2 authorization through the main backend
(`/api/syncnode/permit2/*`, which fixes token and amount and adds CSRF and rate limits). The owner
never pays gas; the plan picks the first gas-free method from chain state — never from the
wallet brand or its capabilities:

1. `PERMIT2` — the ERC-20 allowance to Permit2 already covers the amount: server-built
   PermitSingle → one `signTypedData` → relayed `activatePermitSingle` (relayer pays).
2. `ERC2612` — the token takes an EIP-2612 permit from this code-less owner: one signature,
   relayed to the spender.
3. `ACCOUNT_BATCH` (Level 2) — sponsorship is configured (`BUNDLER_URL`,
   `CONTROLLED_ACCOUNT_FACTORY`, `SPONSOR_PAYMASTER_ADDRESS`, `SPONSOR_PAYMASTER_SIGNER_KEY`,
   `SPONSOR_POLICY_ID`) and the account generation verifies on chain. The owner's EOA becomes the
   controller of its Controlled4337Account (`factory.getAddress(owner, 0)`, deployed by the first
   operation); allowances, balances and `plan.allowance` are that execution account's. The plan
   carries the V2 `accountBatch` (exact-allowance calls, see Sponsored Approval Plan V2) which the
   browser runs as one sponsored UserOperation (Direct4337, above). No permit signature step; the
   status is read from chain.
4. Otherwise `422 NO_SPONSORED_PATH`. There is no owner-paid approve and no fallback to
   `eth_sendTransaction`.

There is no separate `Permit2.permit` call. Plans live in `permit_plans`; restart the API after
`db:migrate` so the table (and its `ACCOUNT_BATCH` method check) exists.

The account drawer offers two owner-paid controls for this path (never the delegate revoke):

- **停止划转 / Stop transfers** — `BoundedSpender.setTokenDisabled(token, true)`. Every later
  `pull` for (owner, token) reverts. `activatePermitSingle` itself does not check the flag, so an
  older, still-unused PermitSingle can be relayed again and restore the Permit2 allowance, but the
  pulls stay refused (`test_stop*OldPermitSingleReactivationCannotResumePulls` against the real
  Sepolia Permit2 bytecode). SyncNode additionally refuses plans and activations while the token is
  disabled (`TOKEN_DISABLED`). Only the owner can lift it with `setTokenDisabled(token, false)`; the
  UI has no such button.
- **撤销 / Revoke** — `Permit2.lockdown([{ token, spender }])` zeroes the allowance but does not
  move the Permit2 nonce: a used signature stays dead (`InvalidNonce`), but one signed and never
  relayed can still re-activate until its `sigDeadline` (`PERMIT_SIG_DEADLINE_SECONDS`, 10 minutes)
  passes (`test_lockdownAlone*` / `test_lockdownThenUnusedSignature*`). SyncNode relays each plan's
  signature at most once, so this needs a second signed plan in flight; still, lockdown is not a
  stop on its own. Use it together with the stop.

| Variable | Default | Meaning |
| --- | --- | --- |
| `PERMIT_PLAN_TTL_SECONDS` | `1800` | How long a plan accepts a signature |
| `PERMIT_SIG_DEADLINE_SECONDS` | `600` | `sigDeadline` window of each server-built PermitSingle |
| `PERMIT_PLAN_CONFIRMATIONS` | `2` | Confirmations required for the activation (relayed or account batch) |
| `BUNDLER_URL` | empty | ERC-4337 v0.7 bundler (contains the provider key; server-side only, reached through `/api/bundler`) |
| `CONTROLLED_ACCOUNT_FACTORY` / `SPONSOR_PAYMASTER_ADDRESS` | empty | Level 2 account generation from `npm run deploy:level2`, verified on chain at first use |
| `SPONSOR_PAYMASTER_SIGNER_KEY` | empty | Key of the paymaster's `verifyingSigner`; never logged or sent to clients |
| `SPONSOR_POLICY_ID` | empty | Policy every Level 2 plan is issued under (part of the `planHash`). These four plus `BUNDLER_URL`, or none: anything partial = no `ACCOUNT_BATCH` |
| `SPONSOR_PAYMASTER_VALIDITY_SECONDS` / `SPONSOR_PAYMASTER_VERIFICATION_GAS` | `600` / `60000` | Final paymaster signature validity (≤ the reservation hold) and paymaster verification gas |
| `ERC2612_ENABLED` | `true` | `false` stops offering the token's EIP-2612 permit (plans and `/api/approval-plan`): a short allowance then gets `ACCOUNT_BATCH` or `NO_SPONSORED_PATH` |
| `ERC2612_7702_DELEGATES` | empty | Comma-separated EIP-7702 delegates whose accounts are still offered EIP-2612: the owner's code must be exactly the designator for one of them, and that delegate's ERC-1271 must accept the owner's own ECDSA signature. Empty = only code-less EOAs |
| `SPONSOR_BUDGET_GLOBAL_DAILY_WEI` / `_POLICY_` / `_OWNER_` / `_TOKEN_` | unlimited | Daily (UTC) sponsor budgets per scope; counted even when unset |
| `SPONSOR_MAX_OP_COST_WEI` | `10000000000000000` | Most one UserOperation may cost (gas limits × `maxFeePerGas`) |
| `SPONSOR_MAX_STUBS_PER_PLAN` | `8` | Stub requests served per plan |
| `SPONSOR_RATE_PER_MINUTE` | `30` | Gate requests per sender per minute |
| `SPONSOR_RESERVATION_HOLD_SECONDS` | `3600` | Open reservation without a landed UserOperation is released after this; must be ≥ the paymaster signature validity |
| `SPONSOR_RECOVERY_INTERVAL_SECONDS` | `60` | Reservation recovery loop interval |
| `SPONSOR_LOG_USEROP_SAMPLES` | `false` | Log sponsored UserOperation samples (diagnostics) |

Retired by Level 2 (ignored, reported at startup): `PAYMASTER_URL`, `PAYMASTER_POLICY_ID`,
`PAYMASTER_PROVIDER`, `PAYMASTER_7702_DELEGATES`, `PAYMASTER_4337_IMPLEMENTATIONS`,
`SPONSOR_EXPECTED_PAYMASTER`.

Web: `REACT_APP_SYNCNODE_DELEGATE_FLOW=true` plus `REACT_APP_SYNCNODE_CONNECT_FLOW=permit2` selects
this flow at wallet connect (any other value keeps the raw EIP-7702 delegate flow). The browser holds
no paymaster, bundler or RPC key.

## Sepolia deploy & E2E

See [docs/SEPOLIA_DEPLOY.md](docs/SEPOLIA_DEPLOY.md) for current configuration and validation.
The Level 2 (Direct4337) Sepolia matrix and release gate are in
[docs/LEVEL2_DIRECT4337.md](docs/LEVEL2_DIRECT4337.md) — all real-chain items PENDING; the
`e2e:sepolia:aa` script (Coinbase Smart Wallet, EntryPoint v0.6) is removed. `e2e:sepolia:delegate` covers the one-authorization
Bounded7702Delegate path. The direct EIP-2612, Permit2 and UNKNOWN reconciliation scripts remain.
Historical transactions and frontend configuration notes are preserved in
[docs/SEPOLIA_HISTORY.md](docs/SEPOLIA_HISTORY.md). The current spender must expose
`activatePermit2Allowance`; compatible deployments do not need redeployment for this cleanup.

The node 2 proxy upgrade is deferred — see [docs/INTEGRATION_NODE2.md](docs/INTEGRATION_NODE2.md).
