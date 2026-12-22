# Existing Sepolia Node 2 integration

Node 2 proxy: `0x2f2a702c6CfFFB20262CE82f6cBB6deEE95cFA38` (SyncEngineV3).

## Do not paste BoundedPermit2Spender over the proxy

`BoundedPermit2Spender` is a **standalone** spender with its own storage layout
(`operator`, `spentByDay`, `approvedCap`, `spentLifetime`, …).
The live node uses the EmptyLogic → DataNode → SyncEngineV2 → SyncEngineV3 chain.
Replacing the implementation without a layout-compatible V4 would corrupt storage.

## Required before any V4 upgrade

1. Obtain the **exact deployed V3** source that matches on-chain bytecode
   (see `packages/Data-Sync-Utils-` audit artifacts / `results/governance`).
2. Export current storage layout (`forge inspect` / OpenZeppelin upgrades
   `storageLayout` JSON) for the live implementation.
3. Design V4 as an **additive** extension of SyncEngineV3:
   - keep existing slots;
   - add lifetime cap / daily limits in new slots only;
   - preserve `ops` / `owner` / Permit2 wiring semantics.
4. Run `impl-compat` / storage gap checks and a Timelock governance rehearsal
   before `ProxyAdmin.upgradeAndCall`.

## Alternative (recommended for R2 Final path)

Deploy `BoundedPermit2Spender` as a **new** Permit2 spender address.
Point frontend Sepolia `spender` at that address instead of node 2.
Leave node 2 unchanged until a validated V4 exists.

## Lifetime budget semantics (on-chain)

Per `(owner, token)`:

1. First `activatePermit*` sets `lifetimeBudget = signedAmount` (authorization period).
2. `spentLifetime` only increases on successful `pull`.
3. Re-activate refreshes Permit2 but grants at most `min(signedAmount, lifetimeBudget - spentLifetime)`.
4. Re-activate never restores spent quota and never raises `lifetimeBudget`.
5. After budget exhaustion, further activate reverts with `LifetimeBudgetExhausted`.

There is no per-pull owner signature (no PullSchedule / PullOrder / Merkle proof). Within the
limits above and `MAX_PER_PULL` / `MAX_PER_DAY`, a whitelisted operator decides when and how
much to pull:

> 取消业务订单签名后，Operator 可以在 Permit2 授权及合约额度范围内主动划转用户代币。 EIP-2612 和 Permit2 签名并不等于用户对每笔具体业务划转的确认。因此，这个版本适合继续进行受控 Sepolia 测试；如果用于真实用户资金，必须确保用户明确理解并同意这种持续划转权限，不能将其描述为逐笔授权。

> EIP-2612 本身也不适用于所有 ERC-20，仍需保留原有授权回退方案。

## UNKNOWN reconcile

`pull(owner, token, amount)` has no on-chain operation marker, so a reservation is released only
by a receipt for the recorded tx hash (success → `CONFIRMED`, revert → `FAILED`). Relayer nonce
advancement alone must not mark `FAILED` (replacements / RPC lag).

## Revocation: owner-sent, on-chain

| Layer | What it blocks | How |
| --- | --- | --- |
| Spender kill switch | This spender's pulls of `token` for the owner (Permit2 allowance stays) | Owner calls `BoundedPermit2Spender.setTokenDisabled(token, true)` |
| Permit2 allowance | On-chain Permit2 slot for (token, spender) | Owner submits `Permit2.lockdown` |

`POST /api/permit2/lockdown-calldata` returns calldata for both (`emergencyDisable` and
`data`). The backend has no revoke of its own: any backend-side flag would not cancel the
on-chain Permit2 allowance.
