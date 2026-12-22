# Level 3 V6.2 — Independent path status

**Status: SCAFFOLD + LOCAL LOGIC LANDED / PHASE 0 BLOCKED (MetaMask extension sign-gate gap) / LEVEL 3 UNSUPPORTED / SEPOLIA BLOCKED / MAINNET BLOCKED**

**Date: 2026-10-17**

Level 3 is an **independent** path. It must not change Level 2 Direct4337 or ERC-2612 Sponsored Executor semantics.

**Accurate boundary:** scaffolding and local unit/integration logic exist; Phase 0 closed as **BLOCKED** on the current MetaMask extension “sign project-built UserOp for external submit” interface gap (`selectedSponsorshipPath = none`). See [`LEVEL3_PHASE0_STATUS.md`](LEVEL3_PHASE0_STATUS.md). Do not treat scaffold or `atomic: ready` as sponsorship readiness.

## Phase gates

| Phase | Deliverable | Status |
| --- | --- | --- |
| 0 | MetaMask EIP-7702 **full evidence** gate before allowlist | **BLOCKED** — extension sign-gate gap; allowlist empty; formal path `unsupported`; round closed (no further probes / no broadcast prep) |
| 1 | `contracts/level3` PolicySpender / Factory | **Scaffold done** — Foundry tests pass |
| 2 | `src/level3` plan + `validateLevel3Sponsorship` | **Validator exists** — **not** the same as Stub→estimate→Final→send wired |
| 3 | Backend `/api/syncnode/level3` + web `SyncNodeLevel3` | **Scaffold done** — surfaces unsupported; no L2 fallback |
| 4 | Unit / integration tests | **Scaffold done**; Level 3 Postgres concurrency still follows C-Postgres backlog |
| 5 | Controlled Sepolia E2E + audit | **BLOCKED** until Phase 0 evidence + sponsorship pipeline; Mainnet **BLOCKED** |

## Phase 0 allowlist — required evidence (all must pass)

Adding an implementation to `LEVEL3_APPROVED_DELEGATE_IMPLEMENTATIONS` requires **more than** “MetaMask can set a 7702 delegation”. Record evidence for **that chain** of:

1. **Delegate identity** — implementation address, runtime codehash, and upgrade / admin authority (or proof it is non-upgradeable).
2. **Wallet surface** — actual signature scheme and batch/call encoding MetaMask uses for this path (not inferred from generic “atomic batch supported”).
3. **EOA role** — `owner == executionAccount`; original EOA is both executor and asset owner (no silent Controlled4337 CREATE2 swap).
4. **Sponsorship path** — the approved EntryPoint + project Paymaster can complete the operation end-to-end.
5. **Negative cases** — tampered calls, bad signatures, replay, and wrong Paymaster are refused.
6. **Backend verification** — success, failure, and UNKNOWN outcomes are fully checked (including 7702 “delegated but execution failed” ≠ success).

Only after the above, allowlist the **verified implementation for that chain**, then open **controlled** Sepolia acceptance. Local private keys never satisfy Phase 0.

## Sponsorship pipeline (separate from the validator)

`validateLevel3Sponsorship` proves call/plan shape checks for a Level 3 family. It does **not** mean:

```text
Stub → estimate → Final → send → settle / UNKNOWN recovery
```

is connected for Level 3. That pipeline must be wired and proven separately after Phase 0, without deleting Controlled4337 checks on the Level 2 gate.

## Invariants (locked)

1. `owner == executionAccount` (EOA retains assets). Never swap in Controlled4337 CREATE2 silently.
2. `activateByOwner(expectedPolicyHash)` only flips activation after verifying the named policy hash and existing allowances; never approve/permit/transfer.
3. STANDING vs PER_OPERATION are separate; UI must not mix copy.
4. `revoked` is permanent; Level 2 `setTokenDisabled` is **not** Level 3 revoke.
5. Local private keys never count as MetaMask compatibility evidence.
6. Paymaster Controlled4337 checks must remain; Level 3 uses a dedicated validator branch.
7. Phase 0 stays **unsupported**; Level 3 Sepolia / mainnet stay **BLOCKED** until evidence + pipeline above.

## Contract review findings (`Level3PolicySpender`, 2026-10-17)

Source reviewed; Foundry `test/level3` 22/22 pass. Wallet Phase 0 remains BLOCKED independently.

| ID | Severity | Finding | Status |
| --- | --- | --- | --- |
| M-1 | Medium | Guardian can lift an owner-initiated pause | **Open** |
| M-2 | Medium | Signed PER_OPERATION instruction could not be cancelled individually | **Fixed** — owner-only `invalidateNonce(nonce)`; effective only once mined before execution |
| M-3 | Medium | ERC-1271 fallback lets a 7702 delegate decide accepted signers | **Open — product decision** (EOA-only vs delegate signers); behavior locked by test |
| L-1 | Low | Activation calldata did not name the policy | **Fixed** — `activateByOwner(bytes32 expectedPolicyHash)`; TS batch builder + validators check the hash |
| L-2 | Low | `DOMAIN_SEPARATOR` fixed at deployment | **Fixed** — recomputed when `block.chainid` differs |
| I-1 | Info | `executeAuthorized` is permissionless | **Documented** — outcome fixed by owner signature; test proves any submitter yields the same transfer |
| I-2 | Info | Daily budget uses UTC calendar days | **Documented** — up to 2 × maxPerDay across midnight; lifetime cap still applies (tested) |
| I-3 | Info | 7702 delegate defines ERC-1271 signers | **Documented** — see M-3 |

Still open from the stricter baseline: `permittedOperations == 0` wildcard, explicit uint160 range check, STANDING idempotency (if required), real-Permit2 fork tests, fuzz / invariant coverage.

## Related docs

- Phase 0 close-out: [LEVEL3_PHASE0_STATUS.md](LEVEL3_PHASE0_STATUS.md)
- Sponsorship path: [LEVEL3_PHASE0_SPONSORSHIP_PATH.md](LEVEL3_PHASE0_SPONSORSHIP_PATH.md)
- Root: `MetaMask_Level3_V6_1_Solidity安全审查与修复设计.md` (V6.1 review summary)
- Root: `MetaMask_Level3_V6_2_Solidity安全修复授权验证与生产实施完整规范.md` (V6.2 baseline)
- Level 2: [LEVEL2_DIRECT4337.md](LEVEL2_DIRECT4337.md) — FROZEN / VALIDATION PENDING
- ERC-2612: [ERC2612_SPONSORED_EXECUTOR.md](ERC2612_SPONSORED_EXECUTOR.md) — C-local passed; C-Postgres pending
