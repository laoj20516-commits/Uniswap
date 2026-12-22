# Create Sepolia Safe + sync config + deploy Timelock

This is the concrete path from an empty/`0x` Safe placeholder to a validated
Timelock on Sepolia. Local Hardhat drills do **not** replace these steps.

> **Status (2026-10-03):** this path has been executed end to end on Sepolia —
> Safe 2/3 → Timelock → Factory → node → canary → grant → Timelock execute test →
> renounce; `governance:validate` passes 28/28. Addresses, transactions, issues and
> the post-handoff procedure: [`sepolia-deployment-record.md`](sepolia-deployment-record.md).
> The table below remains the checklist for a fresh deployment.

## Current gap (after green local verification)

As of the latest local `yarn verify:full` / quality runs, **scripts and contracts
are ready**, but the following operator work is still outstanding and must be
finished **outside** the automated suite before Timelock/Factory writes:

| # | Unfinished local/operator prep | Done when |
| --- | --- | --- |
| 1 | Real Sepolia Safe with on-chain code | `eth_getCode(SAFE_ADDRESS) ≠ 0x` |
| 2 | Dedicated funded `DEPLOYER_PRIVATE_KEY` in `.env` (not Hardhat `#0`, not a Safe owner key in-repo) | non-empty; `yarn verify:full` no longer skips Sepolia write steps |
| 3 | Replace EXAMPLE `governance/sepolia.json` via sync | JSON `safe` / `safeOwners` / `safeThreshold` / predicted `timelock` match chain |
| 4 | Session-only `PUBLIC_NETWORK_CONFIRM=sepolia` | set in shell for write commands only |

Full matrix (what local gates already cover vs what they skip):  
[`sepolia-env-checklist.md` §0](sepolia-env-checklist.md#0-local-readiness-vs-operator-unfinished-before-first-sepolia-write).

## 1. Create a real Safe on Sepolia (Safe UI)

1. Open [Safe Wallet](https://app.safe.global) and connect a wallet that has
   **Sepolia ETH** (this wallet becomes one Safe owner; it pays Safe deploy gas).
2. Switch the wallet network to **Sepolia** (chain ID `11155111`).
3. **Create new Account / Safe** → select **Sepolia**.
4. Add **owners** (EOAs you control). Prefer 2–3+ independent keys.
5. Set **threshold** (e.g. `2` of `3`). Must satisfy `1 ≤ threshold ≤ owners`.
6. Review and **deploy** the Safe. Wait for confirmation.
7. Copy the Safe address (checksummed `0x…`).

Verify off-app: the address must show contract code on Sepolia (Etherscan
Sepolia or `eth_getCode` ≠ `0x`). If code is empty, Timelock deploy will refuse.

The scripts require an **official Safe v1.5.0** (Safe{Wallet} currently deploys
SafeL2 1.5.0 on Sepolia): the proxy runtime code hash must equal the v1.5.0
`SafeProxy`, storage slot 0 must point at the canonical SafeL2
`0xEdd160fEBBD92E350D4D398fb636302fccd67C7e` or Safe
`0xFf51A5898e281Db6DfC7855790607438dF2ca44b` singleton, and `VERSION()` must be
`1.5.0`. `sync-sepolia-config`, `deploy-timelock-sepolia` and
`governance:validate` all refuse anything else (an EOA, a look-alike contract,
or an older Safe version). The same contracts are rehearsed locally by
`yarn governance:local-drill`.

Do **not** put Safe owner private keys into this repository.

## 2. Create a dedicated Sepolia deployer EOA

The deployer is a **temporary bootstrap** key for Timelock (and later Factory)
deploys. It must **not** be:

- Hardhat/Anvil account `#0` (`0xf39F…` / well-known test key)
- A Safe owner key stored in `.env`

Suggested flow:

```powershell
# Example: create a fresh key with cast (Foundry) or MetaMask "create account"
# Fund it from a Sepolia faucet until balance covers Timelock + Factory gas
```

Put **only** that key into `.env`:

```env
DEPLOYER_PRIVATE_KEY=0x...          # dedicated Sepolia deployer
SAFE_ADDRESS=0x...                  # Safe from step 1
TREASURY_ADDRESS=0x...              # node ops (treasury / ops hot wallet); must differ from SAFE_ADDRESS
SEPOLIA_RPC_URL=https://...
TIMELOCK_MIN_DELAY_SECONDS=172800  # 600 is fine for a test deployment
CONFIRMATIONS=5
MAX_FEE_PER_GAS_GWEI=10            # see note below
MAX_PRIORITY_FEE_PER_GAS_GWEI=1
TIMELOCK_EXECUTORS=0x...            # often the deployer, or a separate ops EOA
GOVERNANCE_CONFIG=governance/sepolia.json
GOVERNANCE_EVIDENCE_OUT=results/governance/sepolia-timelock.json
```

Leave `PUBLIC_NETWORK_CONFIRM` empty in the file; set it only for the deploy
command session.

Gas caps: Geth caps `eth_estimateGas` at `balance / maxFeePerGas`. With a small
deployer balance, a high `MAX_FEE_PER_GAS_GWEI` (e.g. `50`) makes the Factory
deployment estimate fail with `contract creation code storage out of gas`. Keep
the cap a few times above the current Sepolia base fee (~1 gwei). The deployer
balance floor on Sepolia is 0.05 ETH (`minimumDeployerBalance()`).

## 3. Sync owners / threshold / predicted Timelock into JSON

```powershell
yarn governance:sync-sepolia-config -- --write-env
```

What it does (read-only on chain; writes local files only):

- Confirms `SAFE_ADDRESS` is an official Safe v1.5.0 proxy (canonical singleton)
- Reads `getOwners()` / `getThreshold()` and pins the proxy code hash as `safeCodeHash`
- Derives deployer from `DEPLOYER_PRIVATE_KEY`
- Rejects Hardhat account `#0` unless `--allow-hardhat-key`
- Predicts Timelock address = `CREATE(deployer, pendingNonce)`
- Writes `governance/sepolia.json` (`safe`, `safeOwners`, `safeThreshold`,
  `safeCodeHash`, `timelock`, `deployer`, `timelockAdmin`, `executors`, `minDelay`,
  and `treasury` when `TREASURY_ADDRESS` is set or already present in the JSON;
  rejects `TREASURY_ADDRESS == SAFE_ADDRESS`)
- With `--write-env`: patches `.env` `SAFE_ADDRESS`, `TIMELOCK_ADDRESS`,
  `TIMELOCK_EXECUTORS`, `GOVERNANCE_*`

Re-run sync **immediately before** Timelock deploy if the deployer sent any
other transaction (nonce must still match `timelock` in JSON).

## 4. Deploy Timelock

```powershell
$env:PUBLIC_NETWORK_CONFIRM="sepolia"
yarn governance:deploy-timelock:sepolia
```

Success writes `results/governance/sepolia-timelock.json` and prints the
Timelock address. If prediction mismatch or Safe has no code, the script aborts
**before** sending (or fails validation).

## 5. Continue bootstrap

Default (`GOVERNANCE_ROLES_TIMELOCK_ONLY` unset/`false`) — copy-paste PowerShell
for init → create/canary → grant → renounce:

[`sepolia-env-checklist.md` §H1](sepolia-env-checklist.md#h1-default-bootstrap-governance_roles_timelock_only-unsetfalse)

Outline:

1. `yarn init:sepolia` (Factory; temporary deployer ADMIN/UPGRADER)
2. Put real `factory` into `governance/sepolia.json`
3. `yarn node:create:sepolia` with `NODE_OWNER=$SAFE_ADDRESS` (node owner is the Safe, never
   the deployer), then in Safe{Wallet} call the node's `config(TREASURY_ADDRESS)` (DataNode:
   `setOps`) so ops ≠ owner; `canary:*:sepolia` / optional `update:sepolia` as needed
4. `HANDOFF_STAGE=grant` → `yarn governance:handoff:sepolia`
5. Recommended before renounce: prove the Timelock path with a no-op operation
   (e.g. `update-batch-limit` to the current `batchUpgradeLimit`): encode → Safe
   schedule → wait `minDelay` → `yarn governance:execute:sepolia`
6. After acceptance: `ALLOW_DEPLOYER_RENOUNCE=true` + `HANDOFF_STAGE=renounce`
   (the handoff script refuses renounce without this session flag)

If `GOVERNANCE_ROLES_TIMELOCK_ONLY=true`, skip EOA create/update/canary after init;
use `governance:encode-operation` → Safe schedule → Timelock execute, then renounce
`DEFAULT_ADMIN` via handoff. See §H2 in
[`sepolia-env-checklist.md`](sepolia-env-checklist.md#h2-timelock-only-governance_roles_timelock_onlytrue)
and [`governance-bootstrap.md`](governance-bootstrap.md).

## Checklist

### Operator unfinished (blocks first write)

- [ ] Safe UI deployed on Sepolia; address has code (`eth_getCode ≠ 0x`)
- [ ] Dedicated funded `DEPLOYER_PRIVATE_KEY` in `.env` (not Hardhat test key; not committed)
- [ ] `SAFE_ADDRESS` in `.env` matches that Safe (not example `0x1000…` / empty-code leftover)
- [ ] `yarn governance:sync-sepolia-config -- --write-env` succeeded
- [ ] `governance/sepolia.json` no longer EXAMPLE-only (`note` removed or overwritten by sync)
- [ ] `treasury` set in `governance/sepolia.json` (≠ `safe`); every node owner = Safe, ops = treasury
- [ ] `yarn governance:validate -- --config governance/sepolia.json` exits 0
- [ ] `TIMELOCK_ADDRESS` matches predicted CREATE address at deploy time
- [ ] `PUBLIC_NETWORK_CONFIRM=sepolia` only for the write session
- [ ] Timelock evidence file archived under `results/governance/`

### Already satisfied by green local verification (do not re-block on these)

- [x] Contract / coverage / storage gates (`yarn test:all`)
- [x] Lifecycle + localhost drill (`verify:lifecycle`, `local:drill`)
- [x] Dist packaging (`dist:validate`)
- [x] Most of `yarn verify:full` (expect Sepolia write skip until deployer key + Safe exist)
