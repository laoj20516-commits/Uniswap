# Sepolia deployment and integration

The supported authorization paths are:

- Raw 7702 signer: one authorization to Bounded7702Delegate, relayer-paid type-4 bootstrap, then Permit2 pulls.
- Level 2 (Direct4337): the MetaMask controller signs one EIP-712 `ControlledUserOperation`; a
  Controlled4337Account executes the Permit2 account batch, sponsored only by the project paymaster.
  See [LEVEL2_DIRECT4337.md](LEVEL2_DIRECT4337.md).
- Code-less EOA with an EIP-2612 token: direct permit to BoundedSpender.
- Existing ERC-20 allowance to Permit2: PermitSingle / PermitBatch activation remains supported.

The legacy EOA → Simple7702Account → UserOperation flow has been removed. No owner-paid
fallback is offered by the planner. See [migration notes](LEGACY_7702_REMOVAL.md).
Earlier transactions and deployment instructions remain in [the historical archive](SEPOLIA_HISTORY.md);
they are evidence of earlier versions, not acceptance results for this cleanup.

## Configure and validate

Use .env.example as the configuration reference. Keep private keys and INTERNAL_API_KEY server-side.
Set SEPOLIA_RPC_URL, SPENDER_ADDRESS, PERMIT2_ADDRESS, TREASURY_ADDRESS, TOKENS,
RELAYER_PRIVATE_KEY and a separate WORKER_RELAYER_PRIVATE_KEY. The worker must be an allowed
operator on the spender. Both relayers need gas; user accounts need none for authorization.
Use tokens with decimals matching the raw-unit MAX_PER_PULL and MAX_PER_DAY limits.

For the one-signature delegate set DELEGATE_FACTORY_ADDRESS and DELEGATE_AMOUNT_TIERS; it does
not need a bundler or paymaster. Remove EIP7702_DELEGATE_ADDRESS from deployment configuration; it
is no longer read.

For the browser `ACCOUNT_BATCH` method (Level 2, Direct4337) run `npm run deploy:level2` (a Sepolia
broadcast — confirm before running), then set CONTROLLED_ACCOUNT_FACTORY,
SPONSOR_PAYMASTER_ADDRESS, SPONSOR_PAYMASTER_SIGNER_KEY (the paymaster's `verifyingSigner`),
SPONSOR_POLICY_ID and BUNDLER_URL (an EntryPoint v0.7 bundler; it contains the provider key and is
reached only through `/api/bundler`). All five or no Level 2 settings: anything partial disables
`ACCOUNT_BATCH` with a startup warning. Fund the paymaster's EntryPoint deposit. The binding
(factory → EntryPoint v0.7, paymaster → factory and signer) is checked on chain at first use.
PAYMASTER_URL, PAYMASTER_POLICY_ID, PAYMASTER_PROVIDER, PAYMASTER_7702_DELEGATES,
PAYMASTER_4337_IMPLEMENTATIONS and SPONSOR_EXPECTED_PAYMASTER are retired.

The checks below were made for the retired EIP-5792 / ERC-7677 design and are kept as evidence
only; Level 2 does not use the wallet's capabilities or third-party account implementations.

PAYMASTER_7702_DELEGATES check (Sepolia, 2026-10-13): MetaMask `EIP7702StatelessDeleGatorImpl`
`0x63c0c19a282a1B52b07dD5a65b58948A07DAE32B`, from MetaMask/delegation-framework
`documents/Deployments.md` v1.3.0. On chain: 11185 bytes of code, `NAME()` =
`EIP7702StatelessDeleGator`, `VERSION()` = `1.3.0`, `entryPoint()` =
`0x0000000071727De22E5E9d8BAf0edAc6f37da032` (v0.7), `delegationManager()` =
`0xdb9B1e94B5b69Df7e401DDbedE43491141047dB3` (matches the same table). MetaMask's documented
`wallet_getCapabilities` reports only `atomic`, not `paymasterService`; with MetaMask the plan
therefore answers PERMIT2 / ERC2612 or NO_SPONSORED_PATH, not ACCOUNT_BATCH, until the wallet
reports `paymasterService` (confirmed with a real MetaMask on Sepolia, 2026-10).

PAYMASTER_4337_IMPLEMENTATIONS check (Sepolia block 11913384, 2026-10-14, read-only calls): Coinbase
Smart Wallet v1 implementation `0x000100abaad02f1cfC8Bbe32bD5a564817339E72` (18002 bytes of code,
`entryPoint()` = `0x5FF137D4b0FDCD49DcA30c7CF57E578a026d2789`, EntryPoint v0.6, 23689 bytes of code);
`CoinbaseSmartWalletFactory` `0x0BA5ED0c6AA8c49038F819E587E2633c4A9F428a` (1668 bytes of code,
`implementation()` = the v1 implementation above; `getAddress([abi.encode(owner)], 0)` answers the
counterfactual account). A deployed account's code is the Solady ERC-1967 minimal proxy whose
implementation slot holds the v1 implementation. Pimlico serves EntryPoint v0.6 on Sepolia. Set
`PAYMASTER_4337_IMPLEMENTATIONS=0x000100abaad02f1cfC8Bbe32bD5a564817339E72` to issue `ACCOUNT_BATCH`
plans (`ERC4337`, EntryPoint v0.6) to Coinbase Smart Wallet / Base Account owners whose wallet reports
`atomic` `supported` and `paymasterService`; the account is deployed by the sponsored UserOperation's
`initCode` when it has no code yet.

ERC2612_7702_DELEGATES check (local anvil fork of Sepolia at block 11906632, 2026-10-13, nothing
broadcast to Sepolia): a throwaway key delegated to `0x63c0…E32B` with a type-4 transaction, then
signed a USDC (`0x1c7D…7238`, domain `USDC` / `2`) permit of 1 USDC to BoundedSpender
`0xC6Dc…39D3`. With the delegate allowlisted, `readErc2612Context` returned the context (nonce 0);
without it, `null`. `activateErc2612Permit` from the relayer: the owner's signature succeeded (nonce
0 → 1, allowance 1000000, `erc2612AuthorizationExpiry` set); another key's signature and a replay of
the owner's signature both reverted `EIP2612: invalid signature`.

Live check (Sepolia, 2026-10-13, MetaMask extension): owner `0xcFAb…3c59`, code
`0xef0100` + `63c0…E32B`, USDC allowance 0. The plan answered `ERC2612`; the owner signed one
`Permit` (spender `0xC6Dc…39D3`, value 1 USDC, nonce 0) and sent no transaction. Relayer
`0x979e…5af6` sent `activateErc2612Permit` in
`0x0903803701341ef41182b98c71555dea7cad90b970791379b81d73cb64c9a086` (block 11906667, success):
USDC `Approval(owner, spender, 1000000)`, nonce 0 → 1, allowance 1000000,
`erc2612AuthorizationExpiry` 2026-11-12T14:26:48Z (30 days). Owner ETH unchanged, delegation unchanged.
Pull: `POST /api/execution` (1 USDC) → relayer `pull` in
`0xb19c0a5921e1da494c430ce1219bfabb870e30fc579d298be99677c3b0a9f19c` (block 11906704, `CONFIRMED`):
USDC `Transfer(owner → Treasury 0x428F…731b, 1000000)`, owner USDC 20 → 19, allowance 1000000 → 0,
`remainingLifetime` 0. The owner's delegated code is not called by `transferFrom`. The first attempt
of the same `operationId` hit an RPC TLS reset before reservation (`execution` null, nothing sent);
resubmitting the same `operationId` executed it once.

Stop transfers, owner `0xd8F8…d2C` (2026-10-14, ERC2612 source, 0.6 USDC still pullable, relayer
`pull(0.1 USDC)` simulation succeeding beforehand). The web "停止划转" button sends a plain
`setTokenDisabled(USDC, true)` to `0xC6Dc…39D3`; MetaMask turned it into a type-4 transaction to its
DelegationManager `0xdb9b…7db3` (`redeemDelegations`, self-delegation with one caveat) carrying an
authorization to `0x63c0…E32B`:
- `0x44d7a2aaf7f5f07500d7bec98cc4ddb3c7013a22b4fb2fc3b3be3cfea3585d97` (block 11907133) reverted
  with no data. MetaMask set gas 405184; replaying it with its signed authorization list at block
  11907132 needs ~447k (`eth_estimateGas` 450494) and succeeds at 3M, while the already-delegated
  case needs ~404k: the wallet's estimate left out the authorization. The authorization still
  applied, so the owner stayed delegated to `0x63c0…E32B`.
- Retry `0xa9e7f12d60eeef15b1dac84606692aae259d4be0fa6878285c9a88116b33991a` (block 11907172,
  success, gas 307526 of 406127, no authorization). After it: `tokenDisabled` true, the relayer
  `pull(0.1 USDC)` simulation reverts `TokenDisabled(owner, USDC)`; ERC2612 source, expiry and the
  0.6 USDC allowance are unchanged (stop does not revoke).

RESET_FIRST_TOKENS is no longer read.

Run before any deployment:

```bash
npm run typecheck
npm test
forge test
```

BoundedSpender must expose activatePermit2Allowance. An existing compatible deployment needs
no redeployment for this cleanup. For a new deployment use npm run deploy:bounded-spender;
the older Permit2-only contract remains available through npm run deploy:spender.
Use npm run deploy:delegate-factory for a new factory, then configure its address.
Inspect constructor parameters and on-chain limits before setting the backend addresses.

Start the backend with npm run db:migrate, npm run dev and npm run worker in separate processes.
Do not reset an existing database; `db:migrate` widens the `permit_plans` method check to
`ACCOUNT_BATCH` in place.

## Acceptance scripts

- Level 2 (Direct4337): no script yet; run the browser matrix in
  [LEVEL2_DIRECT4337.md §11](LEVEL2_DIRECT4337.md). (`e2e:sepolia:aa`, Coinbase Smart Wallet on
  EntryPoint v0.6, is removed.)
- npm run e2e:sepolia:delegate: one raw authorization, relayer bootstrap, repeated Permit2 pulls and revoke.
- npm run e2e:sepolia and npm run e2e:sepolia:paths: EIP-2612 direct, Permit2 and reconciliation coverage.

These scripts broadcast testnet transactions. Historical passing runs below have not been
rerun as part of the removal unless explicitly reported in the cleanup validation.

## Safety and integration boundaries

Policy disclosure must be shown before signing: token, Permit2, spender, treasury, amount,
per-pull and daily limits, lifetime and repeated transfers without further confirmation.
The Permit2 plan flow's disclosure UI and the browser Direct4337 client exist (see below);
the Level 2 `ACCOUNT_BATCH` group has not been run on Sepolia yet.
Do not automatically replace a wallet's delegation. Removing code does not revoke an existing
delegation or allowance; revoke through the existing account before changing delegation.
The frozen lifetime budget, operator/token allowlists, fixed treasury, expiry, kill switch,
UNKNOWN reservations and reconciliation remain unchanged. A successful transaction alone
does not establish successful bootstrap; delegation and activation must both be verified.

## Level 3 Direct4337 (V6.4.2) — generation deployed 2026-10-19, browser E2E **NOT YET RUN**

Mainnet remains **NOT APPROVED**. The local Anvil evidence (patched Alto, local only) does not
replace this run.

> **Scope correction (2026-10-19):** the product goal is that tokens stay in the controller EOA and
> that EOA grants the allowances itself. This Direct4337 path does **not** meet it: the Policy owner and
> allowance owner is the separate execution account, so tokens would have to move there. Its results
> must not be reported as the EOA goal. The provisioned account / PolicySpender below are bound to the
> execution account and cannot be reused for an EOA-owned Policy. Next step: re-verify the same-address
> EIP-7702 route (Phase 0 closed it as BLOCKED on sponsorship, see
> [`LEVEL3_PHASE0_SPONSORSHIP_PATH.md`](LEVEL3_PHASE0_SPONSORSHIP_PATH.md)) on the current wallet before
> any development; the permit-relay route (multiple signatures) is the explicit fallback. All three switches stay off by default: SyncNode `LEVEL3_DIRECT4337_ENABLED`,
backend `SYNCNODE_LEVEL3_DIRECT_ENABLED`, web `REACT_APP_SYNCNODE_LEVEL3_DIRECT`.

Request [`config/level3.direct4337.sepolia.request.json`](../config/level3.direct4337.sepolia.request.json),
record [`config/level3.direct4337.sepolia.json`](../config/level3.direct4337.sepolia.json)
(`scripts/level3DirectDeploy.ts`; a second run only re-verified, `deployed:false`).

| Item | Value |
| --- | --- |
| Generation | `l3-sepolia-2026-10-19` |
| Controlled4337AccountFactory | [`0x01fB6746048D3701D6fA57F10F08C130Fe62D256`](https://sepolia.etherscan.io/address/0x01fB6746048D3701D6fA57F10F08C130Fe62D256) |
| Account implementation | [`0xBAc9F57ceE965145Ece75cedA3BDedcde548525D`](https://sepolia.etherscan.io/address/0xBAc9F57ceE965145Ece75cedA3BDedcde548525D) |
| Level3PolicyFactory | [`0x320699C41b8e9a03579D2E51B2768549797a87F4`](https://sepolia.etherscan.io/address/0x320699C41b8e9a03579D2E51B2768549797a87F4) |
| Shared Level 2 paymaster / signer | `0x12071F2D32bBD1D9715af3D6A097FD538b9f68dC` / `0x9464af7Ce2eAc8f699dbd05B8667d9eFCF7B99A7` |
| Token (STANDARD) | snUSD `0x801a52e09193e533770075fe4e1F15065EA39016` (6 decimals) |
| Policy template | lifetime 5, per operation 1, per day 2 snUSD; 30 days; treasury `0x428F…731b`, operator `0x979e…5af6`, guardian `0xD480…dce7` |
| Issuance | plan TTL 900 s, minActiveWindow 3600 s, 2 confirmations |
| Deployer | `0xD480…dce7` (EIP-7702 delegated to MetaMask `EIP7702StatelessDeleGator` `0x63c0…E32B`) |

Provisioned 2026-10-19 with `scripts/level3DirectProvisionLocalDb.ts` (SyncNode stopped; registry
written into `.pglite-dev`, backed up first to `D:\SyncNode_backups\pglite-dev_pre_l3_provision_20261019`,
1010 files, SHA256 verified; a second run reported `provision-unchanged`):

| Controller (fresh MetaMask, nonce 0, no code) | Execution account | PolicySpender | Policy version |
| --- | --- | --- | --- |
| `0xcC92e091ac11dE11E36E31C605f1403D4C603964` | [`0xFB659Ef5dbEA792DfFA342cACBFaC7766230eB69`](https://sepolia.etherscan.io/address/0xFB659Ef5dbEA792DfFA342cACBFaC7766230eB69) | [`0x17e0Cfa60E929F9C24908569253a5AE2eAb7074f`](https://sepolia.etherscan.io/address/0x17e0Cfa60E929F9C24908569253a5AE2eAb7074f) | 1 |

Remaining, in order: start the three services with the switches on, run the browser flow (one review, one
`ControlledUserOperation` signature), record the userOpHash, transaction, finalized readback and
the Policy state here. Still open regardless of this run: `CONSUMED` settlement, the `EXPIRED`
scope difference, recovery from reorgs after confirmation, audit, storage layout, role readback,
Release Gate evidence.

## Browser-wallet acceptance: Permit2 plan flow (MetaMask / Rabby) — **NOT YET RUN**

Automated coverage (Foundry against the real Permit2 bytecode, SyncNode vitest, web Jest) does not
replace this run. Use a fresh test EOA per group, never a wallet holding real funds. Every
transaction below is a Sepolia broadcast.

Setup: API restarted after `db:migrate` (`permit_plans` exists), worker running, main backend and
web restarted with `REACT_APP_SYNCNODE_DELEGATE_FLOW=true` and `REACT_APP_SYNCNODE_CONNECT_FLOW=permit2`.

The owner never pays gas and is never offered an `approve`. Group A is the Level 2 Direct4337
path: the plan no longer reads the wallet's EIP-5792 capabilities, and the full Level 2 matrix
(A–AG) is in [LEVEL2_DIRECT4337.md §11](LEVEL2_DIRECT4337.md).

| Group | Before connecting | Expected on connect → agree |
|---|---|---|
| A — account batch (Level 2) | Level 2 configured, the plan's `executionAccount` funded with the token, its allowance to Permit2 < amount | Disclosure shows the execution account and the sponsored batch → **one** `signTypedData` (`ControlledUserOperation`), no `wallet_sendCalls`, no `eth_sendTransaction` → owner ETH unchanged → `UserOperationEvent` (project paymaster, success) and `AuthorizationActivated(source=1 PERMIT2, signedAmount=amount, expiration=plan Permit2 expiration)` in the same receipt → ACTIVE |
| B — allowance enough | `token.allowance(owner, Permit2) ≥ amount` (e.g. after group A) | Disclosure says no transaction → one `signTypedData` (PermitSingle) → relayer `activatePermitSingle` |
| C — no sponsored path | allowance short, token without EIP-2612 (or `ERC2612_ENABLED=false`), Level 2 not configured | `NO_SPONSORED_PATH` notice, **no** wallet prompt at all, no `eth_sendTransaction` |

For groups A and B, after activation:

1. One restricted pull: `POST /api/execution` (server-side, `INTERNAL_API_KEY`) with an amount ≤
   `MAX_PER_PULL`; tokens arrive only at the treasury.
2. Stop: account drawer → **停止划转** (`setTokenDisabled(token, true)`, owner pays gas).
3. A second pull must be refused (`TokenDisabled`), and a new plan / activation answers `TOKEN_DISABLED`.
4. Optionally **撤销** (`Permit2.lockdown`) and confirm `GET /api/permit2/allowance` shows 0.

Record per group (no keys, no `INTERNAL_API_KEY`):

| Field | Group A | Group B | Group C |
|---|---|---|---|
| Wallet + version (e.g. MetaMask 12.x / Rabby 0.93.x) | | | MetaMask extension (version not recorded), 2026-10-13, `ERC2612_ENABLED=false`, USDC `0x1c7D…7238` |
| `wallet_getCapabilities` for `0xaa36a7` (merged with `0x0`) | | | not captured; no `paymasterService` reported (plan answered `NO_SPONSORED_PATH`) |
| Owner address | | | `0x5E2f…94A3` (full address not recorded) |
| Allowance to Permit2 before | | | below 1 USDC (otherwise PERMIT2 would have been planned) |
| Wallet prompts before consent (must be 0) | | | 0 |
| `wallet_sendCalls` count (must be 0) | | | 0 |
| A: `executionAccount`, UserOperation hash and bundle tx hash | | — | — |
| `signTypedData` count (A: 1 `ControlledUserOperation`, B: 1 `PermitSingle`, else 0) | | | 0 |
| Activation tx hash | | | — |
| Owner ETH before / after (must be equal) | | | 0.0500 / 0.0500 SepoliaETH |
| Pull tx hash | | | — |
| Stop tx hash (`setTokenDisabled`) | | | — |
| Refused pull result after stop | | | — |
| Lockdown tx hash (optional) | | | — |

## Browser-wallet acceptance: EIP-2612 plan flow (MetaMask, 2026-10-13) — **STOP STEP PENDING**

A plan picks `method: "ERC2612"` when `token.allowance(owner, Permit2) < amount`, the owner is a
code-less EOA, the token's EIP-712 domain resolves to its `DOMAIN_SEPARATOR()`, and the token's
`permit` passed the probe below. Otherwise the plan takes `ACCOUNT_BATCH` when the wallet supports it,
else answers `NO_SPONSORED_PATH` (see the Permit2 plan flow above).

**Permit probe.** Before offering ERC2612 the API signs a permit with a throwaway key (positive
value, the throwaway's real `nonces()`, 10-minute deadline) and only *simulates* `token.permit`;
a copy signed by a second key must revert. Verdicts are cached per `chainId:token` for one hour
and dropped earlier when the token's code hash or a proxy implementation slot (EIP-1967
implementation/beacon, OpenZeppelin zos) changes; RPC failures are never cached. A pass proves the
signature format under that test condition only, not for every owner. Live probe on Sepolia:
USDC, snUSD, EURC, Aave faucet DAI → compatible; WETH, UNI → no EIP-2612 surface (Permit2).

The EIP-2612 `deadline` is only the cut-off for submitting the signature; how long the spender may
pull after activation is `ERC2612_AUTHORIZATION_TTL` (2 592 000 s) on BoundedSpender.

| Field | Value |
|---|---|
| Wallet | MetaMask (browser extension), version not recorded |
| Owner (fresh) | `0xd8F80d93620B774eA9Eb13aD821419C142650d2C` |
| Token | Circle Sepolia USDC `0x1c7D…7238`, domain `USDC` / `2` |
| Before connecting | `allowance(owner, Permit2)` = 0, `nonces(owner)` = 0, owner tx count 0 |
| Wallet prompt | one EIP-712 `Permit` (owner, spender `0xC6Dc…39D3`, value 1 000 000, nonce 0); no transaction prompt |
| Activation (relayer-paid) | [`0xd016ef11…3e8ee`](https://sepolia.etherscan.io/tx/0xd016ef11efd04be13cdd81fcd03539832fd44f0bf5fe13ab4da93dde5083e8ee), block 11902623, from relayer `0x979e…5af6` → `activateErc2612Permit(owner, USDC, 1000000, 1791853548, v, r, s)`, gas 728 073 |
| Activation event | `AuthorizationActivated(source=2 ERC20_ALLOWANCE, signedAmount=1000000, grantedAmount=1000000, expiration=1794444996, approvedCap=1000000)` |
| Pull 0.4 USDC (relayer-paid) | [`0x340443d9…f212`](https://sepolia.etherscan.io/tx/0x340443d923a309caa19f2688e74a9a5d00c5ff2148ec3866438158adb198f212), block 11902652, `Transfer(owner → treasury 0x428F…731b, 400000)`, gas 312 491 |
| After pull | owner USDC 19 600 000, treasury 8 800 000, `allowance(owner, spender)` 600 000, `pullSource` 2, `tokenDisabled` false; simulated `pull(100000)` succeeds |
| Owner-side evidence | owner tx count still 0 (sent no approve or any transaction); `nonces(owner)` 0 → 1 (exactly one permit consumed); `allowance(owner, Permit2)` still 0 |
| Stop tx (`setTokenDisabled(USDC, true)`, owner-paid) | pending |
| Refused pull after stop | pending: simulate `pull(100000)` from the relayer, expect `TokenDisabled(owner, USDC)`; no broadcast |

Chain data shows the owner sent no transaction and one permit was consumed; it cannot show how
many times the wallet asked for a signature. The single prompt rests on the operator's MetaMask
session (screenshot of the one `Permit` request) and on web Jest asserting one `signTypedData`
call and no transaction for ERC2612 plans; attach the MetaMask activity record when available.

## Previously recorded one-signature evidence

### One-authorization path: `Bounded7702Delegate` (2026-10-12) — **SEPOLIA ACCEPTED**

| Item | Value |
|---|---|
| Factory (verified) | [`0xD4e1e3e9B5C83c449460941D726D3241b849e7EA`](https://sepolia.etherscan.io/address/0xd4e1e3e9b5c83c449460941d726d3241b849e7ea#code) |
| Delegate for (plain token, 2 000 000, 30 d TTL, deadline 1791936000) (verified) | [`0x39d88016A84dfa0CfFC5dDF3014140485FAFACc4`](https://sepolia.etherscan.io/address/0x39d88016a84dfa0cffc5ddf3014140485fafacc4#code) (= `factory.predict(policy)`) |
| Owner (fresh, 0 ETH) | `0x60916F76B2B4267EE8F3970bD31b1Da3331556CD` |
| Type-4 bootstrap (relayer → owner, owner's authorization + `bootstrap()`) | [`0xe9cebfbb…7e7c`](https://sepolia.etherscan.io/tx/0xe9cebfbbae23ad6c8f9ca41e45258b2365e2da010dc55136e285d10a0a1d7e7c) |
| Pulls via `Permit2.transferFrom` | [`0xbd579b62…1480`](https://sepolia.etherscan.io/tx/0xbd579b627d0aa66a7801dbcd9147d469f7776446fd0d96ff3bf4d73a18501480), [`0xf84a0236…5d43`](https://sepolia.etherscan.io/tx/0xf84a0236ef8b906ac06f605e642bbd8b25385558fe5cf2ac52c062a15a1d5d43); third → `DEAD / REJECTED`, unbroadcast |
| Owner-signed revoke, relayed | [`0xe71e7b59…9362`](https://sepolia.etherscan.io/tx/0xe71e7b590accd48f5329d7cbc9ebf2202048f5c966d59878d840d066e27d9362) |

Run log: `e2e-delegate-run.log` (9 steps). Owner signatures: 1 EIP-7702 authorization for the
setup (PermitSingle 0, EIP-2612 0, UserOperation 0) + 1 `Revoke` for the revocation; owner ETH 0
throughout; `Permit2.Permit` events for the owner since the run's start block: 0.

The owner signs one EIP-7702 authorization to a policy delegate and the relayer runs `bootstrap()`
in the same type-4 transaction (see README, "One authorization"). Uses the current spender
`0xC6Dc…39D3` (needs `activatePermit2Allowance`); no spender redeploy.

```bash
npm run deploy:delegate-factory        # logs DELEGATE_FACTORY_ADDRESS=0x…
forge verify-contract <factory> contracts/Bounded7702DelegateFactory.sol:Bounded7702DelegateFactory \
  --chain sepolia --watch
# .env: DELEGATE_FACTORY_ADDRESS=<factory>, DELEGATE_AMOUNT_TIERS=1000000,2000000,5000000
npm run e2e:sepolia:delegate
```

**Automatic delegate verification.** The factory deploys a new delegate per (token, tier,
bootstrap window); each is Etherscan-verified so wallets and users can read the code they
delegate to. With `ETHERSCAN_API_KEY` and `DELEGATE_FACTORY_FROM_BLOCK` (the factory's deployment
block, `11899979` for the current factory) set, `npm run worker` sweeps every
`DELEGATE_VERIFY_INTERVAL_SECONDS` (default 300):

- It finds delegates from the factory's `DelegateDeployed` logs, scanning only blocks newer than
  the previous sweep. The logged Policy is the constructor argument.
- It skips delegates with their own Etherscan verification. Others are submitted through the
  Etherscan v2 API (`verifysourcecode`, standard JSON input), with no forge on the server.
- Etherscan auto-matches a new delegate to an already verified one ("Similar Match"), but that
  page carries no constructor arguments, i.e. not this delegate's policy. Similar matches are
  submitted too. If Etherscan refuses, the result is `SIMILAR_MATCH of <address>`; the policy then
  stays readable from the delegate's public immutables.
- Transient outcomes are retried next sweep: not indexed yet, still queued, rate limit, network
  error. A rejection (e.g. bytecode mismatch) is logged once and not retried until restart.
- Sweeps never overlap; SIGTERM cancels the next sweep and any status poll in progress.
- `npm run verify:delegate [-- 0x<delegate>]` runs the same path once. It refuses addresses the
  factory did not deploy.

The compiler input lives in `verification/Bounded7702Delegate.json` (committed). Regenerate it
with `npm run build:delegate-verification` whenever the factory is redeployed from changed
sources. `tests/delegateVerification.test.ts` fails if the contract sources on disk no longer
match it.

Simulation reverts carry the contract's error name, e.g. a replayed bootstrap answers
`400 Bootstrap rejected: AlreadyBootstrapped()` and a bad revocation signature
`400 Revocation rejected: InvalidSignature()`. Spender errors bubbled up through `bootstrap()`
(`AuthorizationExpired(…)`, `LifetimeBudgetExhausted(…)`, …) are named too.

Each policy delegate is deployed on first use by the API relayer (`RELAYER_PRIVATE_KEY`). The E2E
tops it up from `DEPLOYER_PRIVATE_KEY` when it holds less than 0.01 ETH. The owner is a fresh key
with 0 ETH throughout.

- [x] Forge: `test/Bounded7702Delegate.realPermit2.t.sol` (real Permit2 + real BoundedSpender +
      `vm.signAndAttachDelegation`): one authorization → many pulls, USDT reset, bootstrap once /
      relayer only / before deadline, implementation not callable, no transfer / execute /
      approve from the relayer, lifetime budget frozen across tiers, both revokes, forged / expired
      revocation, ERC-1271, ETH / NFT receipt, factory predict, policy validation, revoke digest vector
- [x] Vitest: `tests/delegate7702.test.ts` (tiers, deadline window, policy and authorization
      checks incl. chainId 0 / wrong nonce / wrong delegate / foreign signer, bootstrap and revoke
      outcomes, digest vector shared with forge)
- [x] Factory deployed + verified on Sepolia; first policy delegate verified
- [x] Automatic delegate verification (worker loop + `verify:delegate`): unit-tested (Etherscan
      client via mocked `fetch`, constructor-argument vector from the verified Sepolia delegate,
      sweep cursor / retry / no-retry-on-rejection, stop wakes a pending poll); live sweep found
      `0x39d8…ACc4` from the factory logs and reported `ALREADY_VERIFIED`
- [x] Live submission (2026-10-13): new delegate
      [`0x1F1DFdC5Ea680afe6D421c5d844B465a57a35BF4`](https://sepolia.etherscan.io/address/0x1f1dfdc5ea680afe6d421c5d844b465a57a35bf4#code)
      (1 000 000 tier, deploy tx `0x6eec711a…b0eb`). The loop went through not indexed (`RETRY_LATER`),
      then a Similar Match of `0x39d8…ACc4`, then its own verification (`VERIFIED`, constructor
      arguments = its policy, amount `0x0f4240`)
- [x] Simulation reverts decoded with the delegate + spender error ABI (`tests/delegate7702Relayer.test.ts`
      via a mocked JSON-RPC `fetch`; read-only check against Sepolia: `AlreadyBootstrapped()`,
      `InvalidSignature()`)
- [x] `npm run e2e:sepolia:delegate` (9 steps): owner signatures = 1 authorization (PermitSingle 0,
      EIP-2612 0, UserOperation 0); type-4 tx from the relayer with the owner's authorization;
      allowances / expiration / nonce 0 / source PERMIT2 / lifetime budget; Approval +
      AuthorizationActivated + Bootstrapped, no Permit; replay refused unbroadcast; relayer
      cannot transfer; two pulls then refusal; owner-signed revoke relayed; owner ETH 0
