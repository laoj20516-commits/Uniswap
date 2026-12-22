# Archived Sepolia deployment and acceptance records

> Historical evidence only. These records predate the legacy two-signature 7702/4337 removal.
> Old strategy names, configuration, commands and test counts are not current instructions.
> The old undelegated 7702 AA flow required both authorization and UserOperation signatures.
> Current instructions: [SEPOLIA_DEPLOY.md](SEPOLIA_DEPLOY.md). Transaction links are retained for auditability.

# Sepolia deploy & integration (BoundedSpender; deployed v1: BoundedPermit2Spender)

Deploy the simplified, independent spender (Permit2 AllowanceTransfer + fixed treasury +
operator whitelist + per-pull / daily / lifetime limits + owner kill switch). There is no
PullSchedule, PullOrder, Merkle proof or business-order signature. Do **not** upgrade node 2.

## Security boundary (read before testing with anyone else's funds)

> 取消业务订单签名后，Operator 可以在 Permit2 授权及合约额度范围内主动划转用户代币。 EIP-2612 和 Permit2 签名并不等于用户对每笔具体业务划转的确认。因此，这个版本适合继续进行受控 Sepolia 测试；如果用于真实用户资金，必须确保用户明确理解并同意这种持续划转权限，不能将其描述为逐笔授权。

> EIP-2612 本身也不适用于所有 ERC-20，仍需保留原有授权回退方案。

## Dual-source `BoundedSpender` (EIP-2612 direct + Permit2)

`contracts/BoundedSpender.sol` supersedes `BoundedPermit2Spender` for new deployments. Tokens with
EIP-2612 and code-less owners take one permit to the spender (`activateErc2612Permit`, then pulls
from the ERC-20 allowance); everything else keeps the Permit2 path documented below. The
sections after this one describe the v1 contract and its recorded evidence.

### Current deployment: account batch (2026-10-12) — **SEPOLIA ACCEPTED**

Account owners (ERC-4337, EIP-7702) authorize with one sponsored UserOperation —
`[approve(Permit2)]` + `Permit2.approve(spender)` + `activatePermit2Allowance(token)` — and no
Permit2 signature (see README).

| Item | Value |
|---|---|
| BoundedSpender | [`0xC6Dcb35A2C97d5c9c8eCbB97eA9Fed5f6bD639D3`](https://sepolia.etherscan.io/address/0xc6dcb35a2c97d5c9c8ecbb97ea9fed5f6bd639d3#code) (verified) |
| Deploy tx | [`0xd837dbea…eab688064`](https://sepolia.etherscan.io/tx/0xd837dbea4a3bc3f54c205abae9c3f659c8badc80da3e948b11557d1eab688064) (block 11899869, 13,446,277 gas) |
| Constructor | same as below: permit2 `0x0000…8BA3`, treasury `0x428F…731b`, admin `0xD480…dce7`, initialOperator `0x979e…5af6`, `1000000` / `5000000`, TTL `2592000` |
| Worker relayer `setOperator(0x1D9E…Bd6C, true)` | [`0xe63ff9e7…c889759e`](https://sepolia.etherscan.io/tx/0xe63ff9e7a2af2e3787dff23160b8be7dcf6f85e9a2002b3693788648c889759e) |
| Env | `SPENDER_ADDRESS` = `AUTH_VERIFYING_CONTRACT` = `BOUNDED_SPENDER_ADDRESS` = the address above |

`npm run e2e:sepolia:aa` against it: **26 steps passed**. For both account paths:

| Check | ERC-4337 (Coinbase Smart Wallet v1.1) | EIP-7702 (Simple7702Account) |
|---|---|---|
| Owner signatures | 1 UserOperation, 0 authorizations, **0 PermitSingle** | 1 UserOperation, 1 authorization, **0 PermitSingle** |
| Before | ERC-20→Permit2 0, Permit2 0 / nonce 0, `pullSource` NONE, `lifetimeBudget` 0 | same |
| Account batch | [bundle `0xd1779e6d…`](https://sepolia.etherscan.io/tx/0xd1779e6d700620bdae3949ee14827ce142d955ff49b2595dbc84f372a59004df) | [type-4 bundle `0xfa5e8b26…`](https://sepolia.etherscan.io/tx/0xfa5e8b26b5af90d10e4e2d1d379c82fcb1b5938765ee14d9784d2d940f295acc) |
| After | ERC-20→Permit2 2,000,000; Permit2 2,000,000 @ planned expiration, nonce 0; `pullSource` PERMIT2; `lifetimeBudget` 2,000,000 | same |
| Bundle logs | `Permit2.Approval` + `AuthorizationActivated(Permit2)`, no `Permit2.Permit` | same |
| Pulls (worker) | [`0xa0202129…`](https://sepolia.etherscan.io/tx/0xa02021298b34e50e070476977cf0173906fd1fc63900c58dd339fd3707397b31), [`0xd1c4df39…`](https://sepolia.etherscan.io/tx/0xd1c4df397d9a67f56df43c3707fd9a20cc55252f3f77ce7d94b1701f5847e356) | [`0xc82212b8…`](https://sepolia.etherscan.io/tx/0xc82212b87f28892635a2d02d8e41a23de356dd7ab782e5f093f8a6e00c31c283), [`0x9ff42bb3…`](https://sepolia.etherscan.io/tx/0x9ff42bb3088f6e0619c31e0e6245acbc1ff2afd67ff7de6b90f4cd91b5b14e8e); third pull → `DEAD` / `REJECTED`, nothing broadcast |
| Revocation (sponsored kill switch + `lockdown`) | ERC-1271-signed request; [`0xfa23967a…`](https://sepolia.etherscan.io/tx/0xfa23967a633b449cc4f5a7d814c828452b71617d2c486fdbf8c0eda196cda192) | [`0x42f5f434…`](https://sepolia.etherscan.io/tx/0x42f5f4344e022637d6a7d8ad2996c950d51b89d5b31d7c273509831a28d2761d) |
| After revocation | `Lockdown` + `OwnerDisabledToken`; `pullableNow` 0 (`tokenDisabled`); ERC-20→Permit2 unchanged | same |
| Owner ETH | 0 throughout | 0 throughout |

Whole run: no `Permit2.Permit` event for any of the run's owners since the start block, and
`/api/permit2/activate*` was called 0 times (of 45 API requests).

### Previous deployment (approve-then-PermitSingle flow)

The 4337 / 7702 evidence recorded below is from this deployment, which predates
`activatePermit2Allowance`.

| Item | Value |
|---|---|
| BoundedSpender | [`0x9B7D84afF279939E5CD972b7478F105d975352D6`](https://sepolia.etherscan.io/address/0x9b7d84aff279939e5cd972b7478f105d975352d6#code) (verified) |
| Deploy tx | [`0x3e0b1208…29df7c3a`](https://sepolia.etherscan.io/tx/0x3e0b12088a57149544eaa366bc4d6bd31d67c7734a3bdc78465e505d29df7c3a) (block 11888904, 12,657,822 gas) |
| Constructor | permit2 `0x0000…8BA3`, treasury `0x428F…731b`, admin `0xD480…dce7`, initialOperator (API relayer) `0x979e…5af6`, `1000000` / `5000000`, TTL `2592000` (30 days) |
| Worker relayer `setOperator(0x1D9E…Bd6C, true)` | [`0x9a876755…4eb57e`](https://sepolia.etherscan.io/tx/0x9a876755d61a74fbaa49a453e7a86b001dafd1d0a9260987473b56640d4eb57e) |

On-chain runs against it (all passed):

| Run | Key evidence |
|---|---|
| `e2e:sepolia` (snUSD, 12 steps) | direct activation [`0x975e70eb…ff3ba3`](https://sepolia.etherscan.io/tx/0x975e70eb41240e3d65e72915f567e7c3ca84d639e07f594b3f70ed1dd1ff3ba3) with owner ETH unchanged; two worker pulls from the ERC-20 allowance; kill switch [`0x540b0248…a01eb5b`](https://sepolia.etherscan.io/tx/0x540b024826cd4103db220847fbaca2f37d2c28020b51328f207807895a01eb5b); `approve(spender, 0)` [`0x5a29be3b…f663271`](https://sepolia.etherscan.io/tx/0x5a29be3b487f89e8acb7e406ca47ae963f2ae57872da2cc69cc6ded25f663271) → `limitedBy=erc20Allowance`; switch to Permit2 [`0xec9415c3…a9098c4`](https://sepolia.etherscan.io/tx/0xec9415c3941ea9d628443355c63cb73857c7032f3a55cfadc4ebb4149a9098c4) capped at `remainingLifetime` 0.5; final pull [`0x2b97cb7c…f944a982`](https://sepolia.etherscan.io/tx/0x2b97cb7cc595bc5cacad39df4d2b33b9a868776c4d0cb9660c6524fef944a982); lockdown [`0x934782b1…ab3f1b4`](https://sepolia.etherscan.io/tx/0x934782b1695cb9651e326a6c37b0d7b368697890f492414ac4d9f1708ab3f1b4); treasury +2.5 = budget |
| `e2e:sepolia:paths` (real USDC, 9 steps) | USDC direct activation [`0xdd37b652…eb0062f9f`](https://sepolia.etherscan.io/tx/0xdd37b652312108694994e7b894fdb2584d652bbe29a0e22d7afaaf8c5eb7c20e), expiry = block time + 2592000, Permit2 allowance stays 0; replaying the used signature → `401`, relayer nonce unchanged; direct pull [`0x8483b973…37f0c63`](https://sepolia.etherscan.io/tx/0x8483b97342fa9badd431d6188ba96bf8718bbfc596f6d391c2aac444d37f0c63); UNKNOWN C1/C2 unchanged |
| `e2e:sepolia:paths` rerun (10 steps) — token without EIP-2612 | plan `STANDARD_TRANSACTION`, owner `approve(Permit2)` [`0x91abbbbd…e0230beb3`](https://sepolia.etherscan.io/tx/0x91abbbbd74882ea644251fb297daa392b6e6a9bf15e425841e9f5d3e0230beb3); **one** Permit2 activation [`0xdb651359…bd53d4ae`](https://sepolia.etherscan.io/tx/0xdb65135906998dd39df115cbf1005da4f0b2d790e2fc5d80caa74e0fbd53d4ae) → three worker pulls [`0x1c40597e…64d14d3`](https://sepolia.etherscan.io/tx/0x1c40597e4c20d3999cf5b8ca3aa76d9021b2c2d3de094675433f8784c64d14d3), [`0x13e22b4b…51b48`](https://sepolia.etherscan.io/tx/0x13e22b4bdd75f86a18a2ae1f0a879fc14a54fd54d834e57ec1db8748f7051b48), [`0xa7276267…1fe34d`](https://sepolia.etherscan.io/tx/0xa72762679d1620b95fc2241e1261c5f5cebd31cc8bc20013cf851062351fe34d), Permit2 nonce stays 1; a fourth pull → `DEAD` / capacity 0, nothing broadcast |
| `e2e:sepolia:aa` (22 steps) | 4337 / 7702 Permit2 activations on the new spender ([`0x0f07dcfe…e3c43931b0`](https://sepolia.etherscan.io/tx/0x0f07dcfed4a1cae1ae925acf186eba6542e5dff2adc6cee4737cdce8ca6b302b), [`0x4f477133…bce18b8bb`](https://sepolia.etherscan.io/tx/0x4f477133b1f38bf9fc6c2dabf7782fbee3d85bf51bbf4848d4d9aedddec5adb1)); delegated EOA still never gets `EIP2612_PERMIT` (7702-9) |
| `e2e:sepolia:aa` rerun (22 steps) — one signature, two pulls | 4337 smart account: sponsored approve, activation [`0x0057fc79…c4c8de910`](https://sepolia.etherscan.io/tx/0x0057fc79ad54c8221a22300d11e8add1c635bf9a9217b53ed7d31a7bbb48fc2c), pulls [`0x5405cb6e…6b229157`](https://sepolia.etherscan.io/tx/0x5405cb6ee75da677d1a743d2d247052a5532d10ecd1a13aaae3a5a5a6b229157), [`0xba8dbeca…c8de910`](https://sepolia.etherscan.io/tx/0xba8dbecabafd2195bad69293814eba7ef9cd448a1795bf7618ce81cc4c8de910); 7702 EOA: activation [`0x3c90e9fa…54ef90`](https://sepolia.etherscan.io/tx/0x3c90e9fa976bdc2fbb55a977f8173ddf0e41d52373072e6ce968bbb4fb54ef90), pulls [`0x6eda671c…3b8d29`](https://sepolia.etherscan.io/tx/0x6eda671cf554487a5cdc75e611a7ca916daadbd15b3ecce9e11da3baeb85018e), [`0x946c99a3…b8d29`](https://sepolia.etherscan.io/tx/0x946c99a3dda74a09cd2fc5944d1caf30b93c3306413684804a7eb021d43b8d29); both end with Permit2 amount 0, nonce 1, `remainingLifetime` 0 |

### Sponsored-only policy: the owner never pays gas (2026-10-11)

The approval plan no longer has `STANDARD_TRANSACTION` (owner-paid `approve(Permit2)`), the
self-paid EIP-7702 type-4 transaction, or `ERC7715`. Strategies are `RELAYER`, `EIP2612_PERMIT`,
`ERC4337_PAYMASTER` and `EIP7702`, and all of them are sponsored. `EIP7702` is now a
paymaster-sponsored UserOperation from the owner's EOA running as Simple7702Account
(EntryPoint v0.8), carrying the EOA's authorization. When no option applies, for example a plain
EOA with a token without EIP-2612, `POST /api/onboarding/approval-plan` answers
`422 { code: "NO_SPONSORED_PATH" }`. The rows above that mention `STANDARD_TRANSACTION` or an
owner-paid type-4 transaction are historical.

`e2e:sepolia:aa` under this policy: **23 steps passed**. No owner account (4337 or 7702) ever held
ETH.

| Case | Evidence | Result |
|---|---|---|
| Plain EOA + non-EIP-2612 token (`P0`) | — | `422 NO_SPONSORED_PATH`, no plan |
| 7702 plan | `EIP7702`, `sponsored: true`, delegate `0xe6Ca…555B`, EntryPoint `0x4337…F108` (v0.8) | EOAs at 0 ETH |
| 7702 success | userOp `0xa1f1c21e…5a23`, bundle [`0x601206e4…e567`](https://sepolia.etherscan.io/tx/0x601206e499d04dd0ca107ba3ca61a9339ad54d3dac04fcaf5ecb18703845e567): type-4, sent by the bundler `0x3cfd…7a89`, carries eoaOk's authorization (recovered signer) → Simple7702Account; EOA [`0x1ED3…6cE5`](https://sepolia.etherscan.io/address/0x1ED3c7fEd06E3133EEe9c02AE99B0b0eDeec6cE5) code `0xef0100e6ca…555b` | `APPROVED`, allowance 2000000, **EOA ETH = 0** |
| 7702 one signature → pulls | activation [`0x0aa44fde…c1e4`](https://sepolia.etherscan.io/tx/0x0aa44fdede5b6a41610669dc13c6fd120608918bcea33ab19e7cef7c9badc1e4), pulls [`0x91334151…7f1e`](https://sepolia.etherscan.io/tx/0x91334151df7b136131a2b4da6fc690a90bac2a2673659cc83978e6cb259a7f1e), [`0x422cc113…793e`](https://sepolia.etherscan.io/tx/0x422cc1134fe10907aa4ad93354e0358b0619c0ceef9edcd60b9eeb7e2887793e); third pull → `DEAD / REJECTED` (capacity 0), nothing broadcast | Permit2 nonce 1, `remainingLifetime` 0 |
| 7702 wallet rejects the authorization | `UserRejectedRequestError` | no UserOperation, nonce unchanged, no code |
| 7702 stale authorization (nonce + 5) | — | refused before chain: `simulateValidation … sender has no code` |
| 7702 `callGasLimit` 26000 | — | refused before chain (sponsored simulation reverts) |
| 7702 reverting call (`transferFrom` without allowance) | — | paymaster: `sponsorship rejected … 0x13be252b` |
| 7702 duplicate | resubmitted the included operation | refused: `AA25 invalid account nonce`; EntryPoint and EOA nonces unchanged |
| Delegated EOA and USDC (`7702-9`) | code `0xef0100…555b` | with 7702 → `EIP7702`; without → `422 NO_SPONSORED_PATH`; never `EIP2612_PERMIT` |
| 4337 success / pulls | bundle [`0x6fc95a0b…8147`](https://sepolia.etherscan.io/tx/0x6fc95a0bb166c9c38dd957247bc1142ae16e8e5dbda40b0a3ab322167ddd8147); activation [`0xf2d55e30…04e5`](https://sepolia.etherscan.io/tx/0xf2d55e302a2a27918640667470a9b1be30ee7d222620d73805ff9c9a270204e5), pulls [`0x3b2be124…a734`](https://sepolia.etherscan.io/tx/0x3b2be12453021dec3e190bcb81f7d022b469d0fcb3f69fbc9bd409d4fb72a734), [`0xc0b4ef0b…7d72`](https://sepolia.etherscan.io/tx/0xc0b4ef0b83cfaa993beeaddddcaadf190416566cbc587b48af94ff991a4e7d72) | `APPROVED`, account ETH = 0 |
| 4337 rejection / gas / revert / no prefund / duplicate / expiry | as in section 6 (`AA21`, `AA10`, `already expired.`) | never `APPROVED` |

`e2e:sepolia:paths` under this policy: **8 steps passed**. Results:

- USDC direct activation
  [`0x58a1ddd1…434e`](https://sepolia.etherscan.io/tx/0x58a1ddd1a2dec872c2cbb71efbea29e0f60c73543fe28c8c5bc5e232593a434e),
  with owner ETH unchanged.
- Replaying the used signature → `401`.
- Direct pull
  [`0x0b81e986…ebc1`](https://sepolia.etherscan.io/tx/0x0b81e98602a2cf3cc5d7c6e2a8b4aa876c78a4bb2606ca45797304a6b3c7ebc1).
- UNKNOWN C1 / C2 unchanged.
- **B1**: a fresh plain EOA holding the non-EIP-2612 token (`0x4E59…5e96`, 0 ETH) →
  `422 NO_SPONSORED_PATH`. The same happens when the wallet claims 4337 + 7702, because this run
  configures no bundler or paymaster. The owner's nonce, ETH (0) and allowance (0) are unchanged.
  B2 / B3 (several pulls from one Permit2 signature, then a refusal) moved to the sponsored
  `7702-8` / `7702-8b`.

The 4337 negative account in `4337-6` / `4337-7` is **funded by the harness** and self-pays
through the Pimlico public bundler (bundles
[`0x21f1a5f2…e9d7`](https://sepolia.etherscan.io/tx/0x21f1a5f29ff214a0892138f2bc64b0baf561308cec19d6cf733d72d63359e9d7),
[`0x80ca4495…4ad2`](https://sepolia.etherscan.io/tx/0x80ca449500cad284b3d25fd7dc566854ac14ca1be5da8c6eb5d195a54d794ad2)).
A sponsoring paymaster refuses to sign failing operations, so this is the only way to land
included-but-reverted UserOperations and prove `confirmApproval` reports `FAILED`. It is a test
probe, not a product path.

Revocation is not sponsored for plain EOAs. `setTokenDisabled`, `approve(spender, 0)` and
`Permit2.lockdown` require `msg.sender == owner`. A smart account or delegated EOA can send them as
a sponsored UserOperation. A plain EOA (the EIP-2612 direct path) pays for these itself;
`e2e:sepolia` still exercises them that way.

Constructor, from the Forge-tested source:

```solidity
constructor(
    address permit2,
    address treasury,
    address admin,
    address initialOperator,
    uint160 maxPerPull,
    uint160 maxPerDay,
    uint48 erc2612AuthorizationTtl   // 0 < ttl <= 365 days; env ERC2612_AUTHORIZATION_TTL_SECONDS, default 30 days
)
```

Pre-broadcast gate (`forge test`):

- `test/BoundedSpender.permit2.t.sol` — the v1 Permit2 suite ported to the new contract;
- `test/BoundedSpender.realPermit2.t.sol` — the same contract against the Sepolia Permit2 runtime
  bytecode (viem vector, replay, expiry, lockdown, re-activation), plus the non-EIP-2612 path:
  one Permit2 signature → repeated pulls across days until the budget is spent (Permit2 nonce
  stays 1), a `Permit2` source never falling back to a direct ERC-20 allowance, and an ERC-1271
  contract owner (stand-in for 4337 / 7702) activating and pulling repeatedly;
- `test/BoundedSpender.erc2612.t.sol` — real `vm.sign` permits: one signature / many pulls,
  operator-only activation, zero / unlimited / oversized values, forged key, replay, front-run,
  a WETH9-style token whose fallback swallows `permit`, TTL expiry and re-sign, limits, shared
  budget across sources, revocation via `approve(0)` and the kill switch;
- `test/DeployBoundedSpender.t.sol` — deploy-script guards, including `invalid TTL`.

Deploy and verify:

```bash
npm run deploy:bounded-spender     # prints BOUNDED_SPENDER_ADDRESS=…

forge verify-contract "$SPENDER_ADDRESS" contracts/BoundedSpender.sol:BoundedSpender \
  --chain sepolia --watch \
  --constructor-args $(cast abi-encode "constructor(address,address,address,address,uint160,uint160,uint48)" \
    "$PERMIT2_ADDRESS" "$TREASURY_ADDRESS" "$ADMIN_ADDRESS" "$RELAYER_ADDRESS" "$MAX_PER_PULL" "$MAX_PER_DAY" \
    "$ERC2612_AUTHORIZATION_TTL_SECONDS")
```

After deploying: `ADMIN` calls `setOperator(<worker relayer>, true)`; set `SPENDER_ADDRESS` /
`AUTH_VERIFYING_CONTRACT` (backend) and `REACT_APP_SEPOLIA_BOUNDED_SPENDER` (frontend) to the new
address. A fresh spender is needed for `npm run e2e:sepolia`, because one run uses up the
E2E owner's lifetime budget.

Checklist:

- [x] Forge: Permit2 + EIP-2612 suites and deploy guards pass
- [x] Backend: plan `authorization`, EIP-2612 typed data with spender = BoundedSpender,
      `activateErc2612Permit` relay, `source`-aware capacity, `revokeErc2612Direct` calldata (vitest)
- [x] Deployed + verified on Sepolia; worker relayer whitelisted
- [x] `npm run e2e:sepolia` (snUSD: direct path, kill switch, `approve(0)`, switch to Permit2
      with shared budget, lockdown) — 12 steps
- [x] `npm run e2e:sepolia:paths` (real USDC: direct activation, replay refused, direct pull) — 9 steps
- [x] Token without EIP-2612 / 4337 / 7702: allowance → one Permit2 signature → repeated pulls
      (Forge on real Permit2 bytecode; Sepolia: paths B2/B3 three pulls + refused fourth,
      AA 4337-10 / 7702-8 two pulls each)
- [x] `npm run e2e:sepolia:aa` against the new spender — 22 steps
- [ ] `apps/web` integration (still uses its own auto-Permit2 flow and the v1 spender address)

## v1 constructor (source of truth for the deployed contract)

From `contracts/BoundedPermit2Spender.sol` (the revision that passes `forge test`):

```solidity
constructor(
    address permit2,
    address treasury,
    address admin,
    address initialOperator,
    uint160 maxPerPull,
    uint160 maxPerDay
)
```

The constructor reverts on a zero address, a `permit2` address without code, or limits that do
not satisfy `0 < maxPerPull <= maxPerDay`. `initialOperator` is whitelisted immediately; the
admin manages further operators with `setOperator`. Limits are immutable **raw units shared by
every token**, so one deployment should only serve tokens with the same decimals.

## 0. Pre-broadcast gate: real Permit2 integration

`test/BoundedPermit2Spender.t.sol` uses `MockPermit2` and only proves the spender's own
bookkeeping. Before broadcasting, `test/BoundedPermit2Spender.realPermit2.t.sol` must pass:
it etches the **Permit2 runtime bytecode deployed on Sepolia**
(`test/fixtures/permit2.sepolia.runtime.hex`, block 11885229, codehash
`0x96d9f5c3…fc3751`, DOMAIN_SEPARATOR `0x94c1dec8…bafdb8`) at the canonical address under
chainId 11155111, so EIP-712 verification, nonces and allowance bookkeeping are real.

It also replays the Permit2 permit produced by viem in `tests/permit2Vector.test.ts`, so a
TS ↔ Solidity encoding drift fails both suites.

```bash
forge test          # Mock suite + real-Permit2 suite + deploy-script guards
npm test            # includes the viem signature vector
```

Refresh the fixture only if Permit2 is ever redeployed (it is immutable today):

```bash
cast code 0x000000000022D473030F116dDEE9F6B43aC78BA3 --rpc-url "$SEPOLIA_RPC_URL" \
  > test/fixtures/permit2.sepolia.runtime.hex   # then update the codehash constant
```

## Known boundaries (product decisions)

1. **Standing pull authority.** See the security boundary above: within the Permit2 allowance
   and the spender's limits, a whitelisted operator decides when and how much to pull.
2. **`approvedCap` can be raised again within the frozen budget.** The first activation freezes
   `lifetimeBudget`; spent quota is never restored, but a later owner signature (next Permit2
   nonce) can raise `approvedCap` back up to `budget − spent`. Raising always needs a fresh
   owner signature.
3. **Permit2 allowance can exceed what the spender will pull.** `activatePermitSingle` calls
   `PERMIT2.permit` before applying the grant, so a larger re-signed amount is written to
   Permit2 in full while `remainingLifetime` stays capped. UIs must show `pullableNow` from
   `GET /api/permit2/allowance`.
4. **Revocation is on-chain and owner-sent.** `setTokenDisabled(token, true)` on the spender
   blocks pulls immediately (Permit2 allowance stays); `Permit2.lockdown` zeroes the allowance.
   The backend cannot revoke anything on-chain.

## 1. Configure env

```bash
cd packages/SyncNode_R2_Final
cp .env.example .env
# fill SEPOLIA_RPC_URL, DEPLOYER_PRIVATE_KEY, TREASURY_ADDRESS, ADMIN_ADDRESS,
# RELAYER_ADDRESS, MAX_PER_PULL, MAX_PER_DAY, TOKENS, ETHERSCAN_API_KEY
```

`MAX_PER_PULL` / `MAX_PER_DAY` are single raw-unit values. `TOKENS` is the backend allowlist;
list only tokens whose decimals match those units:

```bash
MAX_PER_PULL=1000000      # 1 USDC (6 decimals)
MAX_PER_DAY=5000000       # 5 USDC
TOKENS=0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238
```

The script refuses to broadcast when (`test/DeployBoundedPermit2Spender.t.sol`):

- `block.chainid != 11155111`, or Permit2 has no code;
- a zero treasury / admin / operator;
- a limit exceeds `type(uint160).max` (no truncation), `maxPerPull == 0`, or
  `maxPerPull > maxPerDay`.

After deploying it re-reads PERMIT2, TREASURY, ADMIN, the operator and both limits.

## 2. Deploy + verify

```bash
npm run deploy:spender      # BoundedPermit2Spender
npm run deploy:e2e-token    # optional: snUSD EIP-2612 test token
```

Both go through `scripts/forgeDeploy.ts`, which loads `.env`, accepts `DEPLOYER_PRIVATE_KEY` with
or without `0x`, and always passes `--broadcast --skip-simulation --gas-estimate-multiplier 130`.
These flags are required on Sepolia: forge's local EVM estimates the CREATE at ~1.75M gas while
the node charges ~9.3M (`eth_estimateGas`), so a simulated gas limit runs out of gas and leaves
an empty address (the first two attempts failed this way). Skipping simulation makes forge use
the node's estimate. Equivalent raw command:

```bash
forge script script/DeployBoundedPermit2Spender.s.sol:DeployBoundedPermit2Spender \
  --rpc-url "$SEPOLIA_RPC_URL" --private-key "$DEPLOYER_PRIVATE_KEY" \
  --broadcast --skip-simulation --gas-estimate-multiplier 130 -vvv
```

Verify separately (constructor arguments in source order):

```bash
forge verify-contract "$SPENDER_ADDRESS" contracts/BoundedPermit2Spender.sol:BoundedPermit2Spender \
  --chain sepolia --watch \
  --constructor-args $(cast abi-encode "constructor(address,address,address,address,uint160,uint160)" \
    "$PERMIT2_ADDRESS" "$TREASURY_ADDRESS" "$ADMIN_ADDRESS" "$RELAYER_ADDRESS" "$MAX_PER_PULL" "$MAX_PER_DAY")
```

Copy the printed spender address into `.env` (`SPENDER_ADDRESS`) and into
`apps/web/.env.local`:

```bash
# apps/web/.env.local (public values only — never keys or INTERNAL_API_KEY)
REACT_APP_SEPOLIA_BOUNDED_SPENDER=0x…
REACT_APP_SEPOLIA_BOUNDED_TREASURY=0x…   # same as TREASURY_ADDRESS
REACT_APP_SEPOLIA_PERMIT_AMOUNT=20000000 # lifetime budget signed by user (e.g. 20 USDC)
REACT_APP_SEPOLIA_MAX_PER_PULL=1000000   # must equal MAX_PER_PULL on-chain
REACT_APP_SEPOLIA_MAX_PER_DAY=5000000    # must equal MAX_PER_DAY on-chain
```

Restart the web app so CRA picks up env.

## 3. Backend

```bash
# packages/SyncNode_R2_Final/.env (server only)
SPENDER_ADDRESS=$BOUNDED_SPENDER_ADDRESS
AUTH_VERIFYING_CONTRACT=$BOUNDED_SPENDER_ADDRESS
TOKENS=0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238
RELAYER_PRIVATE_KEY=…          # API relayer; must control RELAYER_ADDRESS (initial operator)
WORKER_RELAYER_PRIVATE_KEY=…   # worker relayer; different key, separate nonce sequence
INTERNAL_API_KEY=…
npm run db:migrate             # refuses a legacy schema; npm run db:reset -- --yes to rebuild
npm run dev                    # API
npm run worker                 # one worker per WORKER_RELAYER_PRIVATE_KEY
```

The worker address is not an operator after deployment. `ADMIN` must whitelist it once:

```bash
cast send "$SPENDER_ADDRESS" "setOperator(address,bool)" "$WORKER_RELAYER_ADDRESS" true \
  --rpc-url "$SEPOLIA_RPC_URL" --private-key "$ADMIN_PRIVATE_KEY"
```

`npm run worker` checks `operator(worker)` on start and exits if it is false. Both relayer
addresses need Sepolia ETH.

Pulls are requested by an internal service only:

```http
POST /api/execution-jobs
x-internal-api-key: …
{ "operationId": "0x<bytes32>", "owner": "0x…", "token": "0x…", "amount": "1000000" }
```

`operationId` is the caller's idempotency key (not sent on-chain).

## 4. Critical fact

Old node 2 Permit2 allowances **do not transfer**. Users must sign a **new** PermitSingle with
`spender = BOUNDED_SPENDER_ADDRESS`. Clear backend rows / browser permit2Status for the legacy
spender before testing.

## 5. Controlled-test deployment (Sepolia, 2026-10)

For the controlled Sepolia test only. `ADMIN` is the deployer EOA and is **immutable**: moving
admin to a Safe requires a new deployment.

| Item | Value |
|---|---|
| BoundedPermit2Spender | [`0x9A5825914C88931415E1B1bF8E92aF159364070D`](https://sepolia.etherscan.io/address/0x9a5825914c88931415e1b1bf8e92af159364070d#code) (verified) |
| PERMIT2 | `0x000000000022D473030F116dDEE9F6B43aC78BA3` |
| TREASURY | `0x428Fe41249298851dA9af51F9A54DD863Fd4731b` |
| ADMIN (deployer EOA) | `0xD480a5516FFfB9D4B8edbbd66765D57fDE9ddce7` |
| `MAX_PER_PULL` / `MAX_PER_DAY` | `1000000` / `5000000` (raw, 6-decimal tokens) |
| API relayer (initial operator) | `0x979e3c91D6e9B03BDD8bD269C5FD5af4E3535af6` |
| Worker relayer (`setOperator`) | `0x1D9E1D470cE77A9e1503A5cC5915290a5Cf4Bd6C` |
| E2E token `snUSD` (6 decimals, EIP-2612, test only) | [`0x801a52e09193e533770075fe4e1F15065EA39016`](https://sepolia.etherscan.io/address/0x801a52e09193e533770075fe4e1F15065EA39016#code) (verified) |

The E2E token is deployed by `script/DeployE2EPermitToken.s.sol` (Sepolia only; mints
`E2E_MINT_AMOUNT` to `E2E_OWNER_ADDRESS`). It is never a production token.

## 6. End-to-end run

```bash
npm run e2e:sepolia
```

`scripts/e2eSepolia.ts` runs against the real chain and real Permit2: it starts an in-memory
PGlite database (pool size 1, shared in-process by the API and the worker), mounts
`createApp` on a random local port, and drives the worker with its own relayer key. It needs
`E2E_OWNER_PRIVATE_KEY` (code-less EOA holding the token), `WORKER_RELAYER_PRIVATE_KEY`, and
`DEPLOYER_PRIVATE_KEY` (only to send the owner a little ETH for its own revocation
transactions). `TOKENS` must list exactly the E2E token. Each run consumes the owner's lifetime
budget for that token, so a rerun needs a fresh owner (new `E2E_OWNER_*` + token mint).

Run on 2026-10-11, all 12 steps passed:

| Step | Result |
|---|---|
| Approval plan → `EIP2612_PERMIT`; owner signs; relay without key → 401; with key → confirmed | [`0xa8788927…f99b374`](https://sepolia.etherscan.io/tx/0xa8788927ed7f1f60adfa9a64df63ea258ae122906c002464e5e21b6baf99b374), owner ETH unchanged |
| Finite Permit2 (2.5 snUSD) activated by the API relayer | [`0xfb95a112…23e5cc44`](https://sepolia.etherscan.io/tx/0xfb95a11221b5d2e037d70d08f596e4d7abde8329ca6755615dd0ac3723e5cc44), `pullableNow = 1000000` (`maxPerPull`) |
| Two queued 1.0 pulls executed by the worker key | both `DONE / CONFIRMED`, treasury +2.0 |
| Same `operationId` re-queued; different amount; no API key | no second pull; `409 REQUEST_MISMATCH`; `401` |
| 1.0 pull with 0.5 lifetime left | job `DEAD`, `CAPACITY_EXCEEDED`, nothing broadcast |
| Owner `setTokenDisabled(token, true)` | [`0x88859513…cb608e0b`](https://sepolia.etherscan.io/tx/0x8885951309a63ee9914dd75d63810e815f6313eef874d1baf489a8bccb608e0b), `limitedBy = tokenDisabled`, pull → `400 TOKEN_DISABLED` |
| Owner re-enables, then `Permit2.lockdown` | [`0x67ee55e5…e79ada03d`](https://sepolia.etherscan.io/tx/0x67ee55e58ed83f381b649ac116cd1be4335a7fb22f44cd37c50b782e79ada03d), [`0x4e7b4858…44517ac4`](https://sepolia.etherscan.io/tx/0x4e7b4858d16887a90b8c9247e4f50a6f6ca5cbb26c4f05dbdc42d07444517ac4), `limitedBy = permit2Allowance`, pull → `400 CAPACITY_EXCEEDED` |
| Owner re-signs 2.5 at the next nonce | [`0x32dc8c90…c9f1c321`](https://sepolia.etherscan.io/tx/0x32dc8c90f4f2dae37b8d068bfbda9032b832d68ef8ab40538728ce70c9f1c321), `pullableNow = 500000` (`remainingLifetime`, budget frozen) |
| Final 0.5 pull via synchronous `/api/execution` | [`0x0dc07142…94865152`](https://sepolia.etherscan.io/tx/0x0dc07142453f39a061a774819dbe8ec7445d67831eb0ca95de178df994865152) |
| Final state | treasury +2.5, owner −2.5, `remainingLifetime = 0` |

### Additional paths: real USDC, non-EIP-2612 fallback, UNKNOWN

```bash
npm run e2e:sepolia:paths
```

`scripts/e2eSepoliaPaths.ts` generates two fresh owner keys per run (never printed or stored),
funds them with a little ETH from `DEPLOYER_PRIVATE_KEY`, deploys a fresh
`E2EPlainToken` (6 decimals, **no** `permit` / `nonces` / `DOMAIN_SEPARATOR`) and sets
`TOKENS = USDC,<plain token>` for this run only. The USDC owner buys real Circle USDC
(`0x1c7D…7238`) with 0.0002 ETH on the Uniswap V3 WETH/USDC 0.05% pool. Reruns need no setup.

UNKNOWN is produced on-chain, not mocked: the executor runs with the worker relayer, overriding
only `wait` (C1) or `pull` (C2).

Run on 2026-10-11, all 8 steps passed:

| Step | Result |
|---|---|
| Plain token deployed (verified) | [`0x4FeDF126…11a679B`](https://sepolia.etherscan.io/address/0x4FeDF126D6fED24fd21D705592216334711a679B#code) |
| A0 owner swaps ETH → 10.157 USDC | [`0xc2e389f3…41e268b`](https://sepolia.etherscan.io/tx/0xc2e389f30fbd2e4ffb298a95ecb2e9d80382f2480db7ee20b69401e8641e268b) |
| A1 USDC plan = `EIP2612_PERMIT` (domain `USDC` / `2`); client `executeApprovalPlan` signs; relayer submits `USDC.permit` | [`0x5c649b69…5c891`](https://sepolia.etherscan.io/tx/0x5c649b69637e8dba9fd94684fac7c5281ce5a2b9e88f5e2d621c8252fbe3c891), owner ETH unchanged |
| A2 Permit2 activate (3 USDC) + 1 USDC pull via `/api/execution` | [`0x74abe523…79af0f8`](https://sepolia.etherscan.io/tx/0x74abe5233ad0572725c32e8aba8180859b1c518ba4fb2f9997feaff2979af0f8), [`0xe49c27a7…2ffcba`](https://sepolia.etherscan.io/tx/0xe49c27a728e9a2561fce4a7d4180f3bfeef498538cc4642737f43ebfee2ffcba) |
| C1 pull broadcast, receipt wait times out → `UNKNOWN` with hash; another 1 USDC request → `400 CAPACITY_EXCEEDED` ("minus 1000000 in flight"); after 2 confirmations `reconcile` → `CONFIRMED` | [`0x5e4b1d70…83facb9`](https://sepolia.etherscan.io/tx/0x5e4b1d70941e74e760af67de949a3b8ee983e77560cb84eb203d49a7783facb9) |
| C2 pull signed at worker nonce 3 but never sent; nonce 3 consumed by a 0-ETH self-transfer → `UNKNOWN`; `reconcile` → `202 UNKNOWN`; chain `pullableNow = 1000000` yet the backend refuses another 1 USDC pull; balances unchanged | replacement [`0xa5b06c57…c86e4ce`](https://sepolia.etherscan.io/tx/0xa5b06c5702423b2db85e3d4e7209d5d3b2cb3c036003b4af3e93512c4c86e4ce) |
| B1 plain token plan = `STANDARD_TRANSACTION` (also with every wallet capability flagged, since this run configures no bundler / 7702 delegate / 7715); owner sends `approve(Permit2)` via `executeApprovalPlan` and pays gas | [`0x9b4b8aef…d71d42`](https://sepolia.etherscan.io/tx/0x9b4b8aef3b553f2a98c2293c526c2d8db5870e003cc4916ced7f33eb3fd71d42) |
| B2 Permit2 activate + worker pull of 1 snPLAIN | [`0x3fdd0cd9…100443a`](https://sepolia.etherscan.io/tx/0x3fdd0cd951bde4d0a795c722cd6e0c8d90fc5e25d10639ebb3ddbd7ae100443a), job `DONE` |

C2 is the case a nonce-based release would get wrong: the relayer nonce moved past the recorded
nonce, yet nothing was pulled. The reservation stays until a receipt for the recorded hash
exists. There is no backend endpoint that releases such a reservation; an operator has to
investigate and resolve it in the database.

### Account-abstraction paths: ERC-4337, EIP-7702, ERC-7715

```bash
npm run e2e:sepolia:aa
```

> **Historical record.** The runs in this section predate the sponsored-only policy: EIP-7702 was
> then a self-paid type-4 tx and ERC-7715 a disabled strategy. For the current behaviour (EIP-7702
> as a sponsored UserOperation, `422 NO_SPONSORED_PATH`, ERC-7715 removed), see "Sponsored-only
> policy" in the BoundedSpender section above.

A path is marked passed only with chain evidence, judged by `confirmApproval`
(`src/client/confirmApproval.ts`) rather than by "the call returned a hash":

- ERC-4337: the UserOperation receipt must say `success` (a bundle tx can succeed while the
  operation reverts) **and** `allowance(owner → Permit2)` must cover the amount.
- EIP-7702: the owner's code must equal `0xef0100 || delegate` (an invalid authorization is
  silently skipped while the tx still succeeds), the receipt must succeed (a reverted tx still
  applies a valid authorization), **and** the allowance must cover the amount.
- ERC-7715 grants and EIP-2612 signatures are `NOT_ON_CHAIN` until something executes them.
- A missing receipt is `UNKNOWN`, never success and never a reason to fall back blindly.

Setup (`scripts/e2eSepoliaAaPaths.ts`): fresh owner keys per run (never printed), the plain
token `0x4FeD…679B` (no EIP-2612), backend `TOKENS = USDC,<plain>`.

- ERC-4337 runs on Coinbase Smart Wallet v1.1 (EntryPoint v0.6). It is sponsored through the
  backend `POST /api/paymaster` proxy, upstream Candide public Sepolia
  (`BUNDLER_URL = PAYMASTER_URL = https://api.candide.dev/public/v3/11155111`).
- The Candide public endpoint accepts self-paid operations and then silently drops them, so the
  self-paid failure cases use the Pimlico public bundler. Pimlico requires
  `maxFeePerGas ≥ ~1.1 gwei`, taken from `pimlico_getUserOperationGasPrice`.
- EIP-7702 uses eth-infinitism `Simple7702Account` v0.8 at `0xe6Ca…555B`
  (`EIP7702_DELEGATE_ADDRESS`), with the client encoding calls via `encodeSimple7702Execute`;
  the EOA pays its own gas.
- Permit2 then verifies the owner's signature through ERC-1271:
  - Coinbase `isValidSignature` for the smart account;
  - `Simple7702Account.isValidSignature` (ECDSA against `address(this)`) for the delegated EOA.

First run on 2026-10-11: all 21 steps passed. Rerun the same day after adding step `7702-9`
(delegated EOA never offered EIP-2612 for USDC): all 22 steps passed. The tables below keep the
first run's transactions, plus the `7702-9` row from the rerun.

#### ERC-4337 — **passed**

| Case | Evidence | Result |
|---|---|---|
| Plan | smart account → `ERC4337_PAYMASTER` for the plain token **and** for USDC (no EIP-2612 for a smart account); a plain EOA still gets `EIP2612_PERMIT` for USDC | — |
| Success | userOp `0x4a44f153…6f015200`, bundle [`0x68ce516f…5bad39a3`](https://sepolia.etherscan.io/tx/0x68ce516fcfe300b9ab7e59a79c3464572892f30fb6eb3b1f591cbf8e5bad39a3); account [`0x2E1c…25b1`](https://sepolia.etherscan.io/address/0x2E1c9A41295fF994BafE845dBe924A22EE1D25b1) deployed by the operation | `APPROVED`, allowance 0 → 2000000, account ETH = 0 (sponsored) |
| Then Permit2 + pull | activate [`0x0b91edd5…b41280ae`](https://sepolia.etherscan.io/tx/0x0b91edd5e952fb5681923fd359a586b24b82fd6618194414ae692988b41280ae), worker pull [`0xffaabeeb…1b63ac74`](https://sepolia.etherscan.io/tx/0xffaabeebdfcf4c8cfbab89a8ecc20d46712464f124c48f1e13fcd0491b63ac74) | treasury +1.0 |
| Wallet rejects signing | `UserRejectedRequestError`, nothing submitted | allowance 0, no code |
| Expired | operation signed with Candide sponsorship `validUntil = 1791657595`, submitted after it | bundler: `already expired.`; EntryPoint nonce unchanged |
| Duplicate | resubmitted the included operation (`getUserOperation` → `eth_sendUserOperation`) | refused: `AA10 sender already constructed`; EntryPoint nonce for that key unchanged, allowance unchanged |
| Gas: sponsored, `callGasLimit` 26000 | — | refused before chain (simulation `execution reverted`); Candide also enforces `callGasLimit ≥` its estimate |
| Gas: no paymaster, no ETH | — | refused before chain: `AA21 didn't pay prefund` |
| Gas: self-paid, `callGasLimit` 26000 | userOp `0xd981ddcd…4e3733f0`, bundle [`0x6a06bbab…0c74a949`](https://sepolia.etherscan.io/tx/0x6a06bbab3d0a00d3fc8950091d3442ee911025cb059bd78320fe92060c74a949) (status success) | operation `success = false` → `FAILED` |
| Tx failure: sponsored `transferFrom` without allowance | — | paymaster refuses: `sponsorship rejected … 0x13be252b` (`InsufficientAllowance()`) |
| Tx failure: self-paid, same call | userOp `0xeb2f4d01…a6fdc0d9`, bundle [`0x3224f9e5…57fb48b5`](https://sepolia.etherscan.io/tx/0x3224f9e568ee23e67b855a9d83922aed7d7e83c5adfe28f93a60eb5b57fb48b5) (status success) | operation reverted `0x13be252b` → `FAILED` |

The two on-chain failures are exactly what a hash-only check gets wrong: the bundle transaction
succeeded, the operation did not.

#### EIP-7702 — **passed**

| Case | Evidence | Result |
|---|---|---|
| Plan | `EIP7702`, delegate `0xe6Ca…555B` | — |
| Delegated EOA excluded from EIP-2612 (`7702-9`, rerun) | EOA [`0x84c1…D560`](https://sepolia.etherscan.io/address/0x84c10BAb8B7084da4658Ca78d28F4c8D1BB2D560) got `EIP2612_PERMIT` for USDC while code-less (step `4337-1`); after its type-4 tx [`0xbd7d4a3a…5d47885f`](https://sepolia.etherscan.io/tx/0xbd7d4a3a2294ec221479d5ec04f34f603799426c2af4a766181da3305d47885f) its code is `0xef0100e6cae83bde06e4c305530e199d7217f42808555b` | USDC plan: `EIP7702` with 7702 support, `STANDARD_TRANSACTION` without; never `EIP2612_PERMIT` |
| Success | type-4 tx [`0x0233e935…5672f0345c`](https://sepolia.etherscan.io/tx/0x0233e9353a19e1a78b48e0323398127b9e9eee688e578d4164fe5e5672f0345c), authorization → Simple7702Account; EOA [`0x2017…3A3f`](https://sepolia.etherscan.io/address/0x2017e1412b286d87819788663FCBB151B7E23A3f) code `0xef0100e6cae83bde06e4c305530e199d7217f42808555b` | `APPROVED`, allowance 2000000 |
| Then Permit2 + pull | activate [`0xff4cbe92…db915ad1`](https://sepolia.etherscan.io/tx/0xff4cbe92defb5b672bcaf36cc1bd9d45de473c9f116ccf471b2bda28db915ad1), worker pull [`0x3df51bd6…0d444dcd5a`](https://sepolia.etherscan.io/tx/0x3df51bd6cb66c49006a7ab44fec1ecf461fc6831676128a3e0a59d0d444dcd5a) | treasury +1.0 |
| Wallet rejects the authorization | `UserRejectedRequestError` | no tx, nonce unchanged, no code |
| Stale authorization (auth nonce = current + 5) | [`0xfb4bf0dc…2b1400916`](https://sepolia.etherscan.io/tx/0xfb4bf0dc5f9a98ad011573fc89772626c431bc4ddc98ba18469a5252b1400916) | receipt **success**, no code → `FAILED` |
| Duplicate | re-serialized the mined tx (byte-identical, same hash) and rebroadcast | node: `nonce too low: next nonce 2, tx nonce 0`; allowance unchanged |
| Gas too low (estimate − 25000 = 153390) | [`0x9cc25dc3…8a803a24`](https://sepolia.etherscan.io/tx/0x9cc25dc396ffd0974599315f9bb76239e04398c4187df52dedac391b8a803a24) | reverted, **delegation applied anyway** → `FAILED` |
| Tx failure (delegate executes `transferFrom` without allowance) | [`0x4167b39b…c73c99e7d1`](https://sepolia.etherscan.io/tx/0x4167b39b9c13c46334fce8669fe365fdaeacff9821da102403b0acc73c99e7d1) | reverted → `FAILED` |

EIP-7702 has no expiry field: an authorization stays valid until the EOA's nonce moves past it
(or it is signed for another chain). The "expired" case is therefore the stale-nonce row. A
signed but unused authorization for the current nonce can still be submitted by anyone later.

#### ERC-7715 — **not verified (blocked)**

No wallet permission was obtained, so this path is **not** marked passed. The backend keeps
`ERC7715_ENABLED=false`; the run only checks that a 7715-capable wallet is then never offered
`ERC7715` (it got `STANDARD_TRANSACTION`).

Blockers:

- **Permission types.** The ERC-20 types that MetaMask grants are periodic, stream and allowance
  ([supported permissions](https://docs.metamask.io/smart-accounts-kit/get-started/supported-advanced-permissions/)).
  All of them are enforced to `transfer(address,uint256)` only
  (`ERC20TransferAmountEnforcer:invalid-method` for anything else), so none can execute
  `approve(Permit2, amount)`.
- **Redemption path.** A granted permission is redeemed through the MetaMask DelegationManager
  (`redeemDelegations`), not by the owner sending `approve`. "Token approval revocation" only
  exists in the Smart Accounts Kit and only revokes.
- **Who must act.** Real acceptance needs the user's own MetaMask (or Flask) to grant the
  permission interactively. An ordinary on-chain transaction cannot prove 7715 compatibility.

Acceptance would need a wallet that grants a permission covering `approve(Permit2)` on the
token, plus the permission record, the redemption transaction and the resulting allowance. The
alternative is to replace this path with a `transfer`-based flow, which is an architecture
change outside the current scope.

## 7. Acceptance checklist

- [x] `forge test` (incl. real-Permit2 suite) and `npm test` (viem vector) green
- [x] Contract deployed + Etherscan verified
- [x] On-chain: `PERMIT2` / `TREASURY` / `ADMIN` / `operator(RELAYER)` / `MAX_PER_PULL` / `MAX_PER_DAY`
- [x] Frontend disclosure carries the standing-authorization wording
      (`authorizationScope: 'standing'`, zh/en notice, not "per-transaction approval"); logged
      before signing. Showing it in the sign UI is still open.
- [ ] Frontend disclosure shows the new spender (`REACT_APP_SEPOLIA_BOUNDED_SPENDER`)
- [x] `POST /api/onboarding/approval-plan` returns `EIP2612_PERMIT` for an EIP-2612 token and a
      fresh EOA — owner signs, internal `POST /api/onboarding/erc2612-permit` confirms, owner
      spends no ETH (snUSD and real Circle USDC)
- [x] The owner never pays gas: a plain EOA with a token without EIP-2612 gets
      `422 NO_SPONSORED_PATH` (`P0`, `B1`), never an owner-paid `approve(Permit2)`; non-EIP-2612
      tokens go through sponsored 4337 / 7702
- [x] ERC-4337 sponsored `approve(Permit2)`: UserOperation receipt `success` + allowance; rejection,
      expiry, duplicate, gas and revert cases never confirm (`npm run e2e:sepolia:aa`)
- [x] EIP-7702 `approve(Permit2)` as a **sponsored** UserOperation (Simple7702Account,
      EntryPoint v0.8): the bundler's type-4 tx carries the EOA's authorization, delegation code +
      receipt + allowance, EOA at 0 ETH; rejection, stale authorization, duplicate, gas and revert
      cases never confirm; one Permit2 signature → two pulls, the third refused
- [x] ERC-7715 removed from the strategy set (no wallet grants a permission that can call
      `approve(Permit2)`)
- [x] Smart account owner gets `ERC4337_PAYMASTER`, not `EIP2612_PERMIT`, for USDC (on-chain plan)
- [x] Owner with code (smart account / EIP-7702 delegated EOA) excluded from EIP-2612: unit-tested
      with the real `0xef0100 || Simple7702Account` designator at the context
      (`readErc2612Context` → `null`), relay (delegated after planning → 400, no `submitPermit`)
      and approval-plan (`EIP7702` / `NoSponsoredApprovalError`, never `EIP2612_PERMIT`) layers
- [x] EIP-7702 delegated EOA excluded from EIP-2612 on Sepolia (`7702-9`): the delegated `eoaOk`
      receives `EIP7702` when supported and `422 NO_SPONSORED_PATH` otherwise; never
      `EIP2612_PERMIT` (the same address got `EIP2612_PERMIT` while code-less in `4337-1`)
- [x] Finite Permit2 sign, then internal `POST /api/permit2/activate`
- [x] Pulls via `POST /api/execution-jobs` confirm; the next one over the lifetime budget ends
      `DEAD`, `CAPACITY_EXCEEDED`
- [x] Re-posting the same `operationId` with a different amount → `409 REQUEST_MISMATCH`
- [x] `GET /api/permit2/allowance` `pullableNow` matches the next pull that actually succeeds
- [x] Owner `setTokenDisabled(token, true)` → `pullableNow = 0`, `limitedBy = tokenDisabled`,
      pulls rejected; `setTokenDisabled(token, false)` restores them
- [x] Owner `Permit2.lockdown` → further pulls fail
- [x] UNKNOWN keeps the reservation: receipt-timeout case settles from the receipt; dropped
      signed tx with an advanced relayer nonce stays `UNKNOWN` and blocks further pulls

## 8. Acceptance status (2026-10-11)

| Path / suite | Status | Basis |
|---|---|---|
| Account batch (4337 + 7702), 2026-10-12 | **SEPOLIA ACCEPTED** | One UserOperation signature, 0 PermitSingle; before/after state, bundle logs, two pulls, sponsored revocation, owner 0 ETH (see "Current deployment") |
| ERC-4337 | **Sepolia passed** | UserOperation receipt `success` + Paymaster sponsorship + ERC-1271 Permit2 signature + allowance |
| EIP-7702 (sponsored) | **Sepolia passed** | Sponsored UserOperation carrying the EOA's authorization + delegation code `0xef0100 ‖ delegate` + ERC-1271 Permit2 signature + allowance, EOA at 0 ETH |
| No sponsored path | **Sepolia passed** | Plain EOA + non-EIP-2612 token → `422 NO_SPONSORED_PATH` |
| ERC-7715 | **Removed** | No known wallet grants a permission that can call `approve(Permit2)` (MetaMask ERC-20 permissions are `transfer`-only) |
| Vitest | 121 passed | `npm test` |
| Forge | 49 passed | `npm run test:forge` |
| AA path acceptance | 23 steps passed (sponsored-only) | `npm run e2e:sepolia:aa` |

Key evidence (full tables in section 6):

| Case | Transaction | Accepted because |
|---|---|---|
| 4337 success | [bundle `0x68ce516f…`](https://sepolia.etherscan.io/tx/0x68ce516fcfe300b9ab7e59a79c3464572892f30fb6eb3b1f591cbf8e5bad39a3) | UserOperation `success`, allowance 2,000,000 |
| 4337 failure | [bundle `0x6a06bbab…`](https://sepolia.etherscan.io/tx/0x6a06bbab3d0a00d3fc8950091d3442ee911025cb059bd78320fe92060c74a949) | bundle succeeded, UserOperation `success = false` → `FAILED` |
| 7702 success | [type-4 `0x0233e935…`](https://sepolia.etherscan.io/tx/0x0233e9353a19e1a78b48e0323398127b9e9eee688e578d4164fe5e5672f0345c) | delegation code, receipt and allowance all hold |
| 7702 stale authorization | [`0xfb4bf0dc…`](https://sepolia.etherscan.io/tx/0xfb4bf0dc5f9a98ad011573fc89772626c431bc4ddc98ba18469a5252b1400916) | tx succeeded, delegation not applied → `FAILED` |

**Permanent regressions** (unit tests in `tests/confirmApproval.test.ts`, no network needed):

- 4337: a successful bundle does not mean the UserOperation succeeded.
- 7702: a successful transaction does not mean the delegation was applied.
- 7702: a reverted transaction does not undo a delegation that was applied.

**ERC-7715 decision** (since superseded: the strategy and `ERC7715_ENABLED` were removed). Keep `ERC7715_ENABLED=false` and the current architecture. The owner's
step is ERC-20 `approve(Permit2)`, while the wallet permissions on offer are restricted
ERC-20 transfers. Switching to a `transfer`-based flow would change the fund flow and the
Permit2 design only to turn this row green. Re-test 7715 separately once a wallet grants a
permission for the target contract call.

**Scope.** This is a testnet integration milestone. It is not a security acceptance for
production with real user funds.

### Next phase (production safety)

- [ ] Sign UI shows the standing-transfer permission (not "per-transaction approval") before the
      Permit2 signature or the account-batch UserOperation (its signature covers opaque callData)
- [ ] Browser-wallet client for the account batch: EIP-5792 `wallet_sendCalls` + ERC-7677
      `paymasterService` → `/api/paymaster`
- [x] Redeploy BoundedSpender with `activatePermit2Allowance` and rerun `e2e:sepolia:aa`
      (2026-10-12, `0xC6Dc…39D3`, 26 steps; see "Current deployment")
- [x] Test that an already-delegated EIP-7702 EOA is excluded from EIP-2612 (unit tests at three
      layers; Sepolia step `7702-9` passed)
- [ ] Audit trail for manual resolution of `UNKNOWN` executions
- [ ] Production `ADMIN` / owner roles on a Safe
- [ ] Independent security audit

