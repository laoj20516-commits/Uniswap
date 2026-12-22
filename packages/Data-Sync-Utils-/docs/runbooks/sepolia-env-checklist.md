# Sepolia production environment checklist

Executable `.env` checklist for the only allowed public write path today: Sepolia
(`chainId 11155111`). Copy `.env.example` to `.env`, then fill fields by stage.
Never commit `.env`. Never place Safe owner private keys in this repository.

## 0. Local readiness vs operator unfinished (before first Sepolia write)

Local code quality gates (`yarn test:all`, `verify:lifecycle`, `dist:validate`,
`local:drill`, and most of `yarn verify:full`) can be **green** while Sepolia
writes remain blocked. Treat the two tracks separately.

### Already covered by the repository / local verification

| Item | Evidence |
| --- | --- |
| Contracts + Hardhat/Foundry suites + 100% coverage gates | `yarn test:all`, `results/contract-tests-report.json` |
| Proxy lifecycle / governance drill on memory or localhost | `yarn verify:lifecycle`, `yarn local:drill`, `yarn governance:local-drill` |
| Standalone dist install/build/smoke | `yarn dist:validate` |
| Script harness (static, forge, localhost ops, packaging) | `yarn verify:full` → `results/script-full-verification-report.json` |
| Runbooks + example governance JSON shape | this file, `governance/config.example.json`, `governance/sepolia.json` (example only) |

### Not finished locally — operator must complete before any Sepolia write

| Gap | Why it blocks | What to do |
| --- | --- | --- |
| Real Safe on Sepolia with **bytecode** | `SAFE_ADDRESS` / example `0x1000…` / stale `0x151f…` with `eth_getCode == 0x` fail closed | Deploy Safe via Safe UI → update `SAFE_ADDRESS` → confirm code on explorer |
| Dedicated `DEPLOYER_PRIVATE_KEY` | `yarn verify:full` **skips** `sync-sepolia-config / deploy / handoff writes` when empty; not Hardhat `#0` | Create funded Sepolia EOA; set only in `.env`; never commit |
| `governance/sepolia.json` still EXAMPLE | Placeholder `safe`/`factory`/`safeOwners` must not be used for writes | After real Safe + deployer: `yarn governance:sync-sepolia-config -- --write-env` |
| `TIMELOCK_ADDRESS` predicted/deployed | Required for deploy validation and handoff | Comes from sync (predict) then `governance:deploy-timelock:sepolia` |
| `PUBLIC_NETWORK_CONFIRM=sepolia` | Write gate; keep **empty** in committed/local file until the write session | Set only in the shell for that command |
| Funded deployer + fee caps | Gas for Timelock + Factory | Sepolia ETH + `MAX_*_FEE_PER_GAS_GWEI` |

Expected `yarn verify:full` outcomes while gaps remain:

- **skipped (1):** `sync-sepolia-config / deploy / handoff writes` — `DEPLOYER_PRIVATE_KEY` empty
- **accepted non-zero:** `governance:validate` / `env-onchain-probe` — Safe has no code on chain `11155111`

Do **not** interpret those as contract-test failures. Close the table above, then re-run:

```powershell
yarn governance:sync-sepolia-config -- --write-env
yarn governance:validate -- --config governance/sepolia.json
# only when ready to send txs:
$env:PUBLIC_NETWORK_CONFIRM="sepolia"
yarn governance:deploy-timelock:sepolia
```

Step-by-step Safe + deployer: [`sepolia-safe-and-timelock.md`](sepolia-safe-and-timelock.md).

## A. Blocking fields before any Sepolia write

| Field | Required value / rule | Used by |
| --- | --- | --- |
| `SEPOLIA_RPC_URL` | Working Sepolia HTTPS RPC | Hardhat `--network sepolia` |
| `DEPLOYER_PRIVATE_KEY` | Temporary deploy EOA only; not a Safe owner | Hardhat accounts, deploy, handoff |
| `PUBLIC_NETWORK_CONFIRM` | Must be exactly `sepolia` | Public write gate |
| `ALLOW_REDEPLOY` | Leave empty. `deploy.ts` refuses to run when `deployments/sepolia-deployment.json` or `deployments/v3/11155111.json` exists; set `sepolia` in the shell only for a deliberate redeploy (old records are copied to `deployments/archive/` first) | Redeploy guard |
| `ALLOW_DOWNGRADE` | Leave empty. The Factory does not reject downgrades, so `governance:execute:sepolia`, `update` and `canary:upgrade` refuse a Factory upgrade whose target has a lower registry version than a node's live implementation; set `sepolia` in the shell only for a deliberate rollback | Downgrade guard |
| `SAFE_ADDRESS` | Existing Safe contract address | Deploy validation, manifest governance |
| `TIMELOCK_ADDRESS` | Predicted or deployed Timelock address | Deploy validation; must match governance config |
| `TIMELOCK_MIN_DELAY_SECONDS` | Positive integer; recommended `172800` | Deploy + Timelock delay |
| `GOVERNANCE_ROLES_TIMELOCK_ONLY` | Default unset/`false` = deployer temporary ADMIN/UPGRADER for bootstrap (Timelock roles at handoff); `true` = after template pin, ADMIN/UPGRADER move to Timelock and deployer renounces them | `scripts/deploy.ts` |
| `CONFIRMATIONS` | Positive integer; recommended `>= 5` | Receipt waiting |
| `MAX_FEE_PER_GAS_GWEI` | Positive hard cap in gwei; on Sepolia keep it a few times above base fee (e.g. `10`) — Geth caps gas estimation at `balance / maxFee`, so a high cap breaks large contract deploys | Abort if network fee exceeds cap |
| `MAX_PRIORITY_FEE_PER_GAS_GWEI` | Positive hard cap in gwei (e.g. `1`); `deploy.ts` pays this as the tip | Abort if priority fee exceeds cap |

`scripts/deploy.ts` fails closed if any of the public-network required variables above are missing
or non-positive.

## B. Governance and handoff fields

| Field | Required value / rule | Used by |
| --- | --- | --- |
| `GOVERNANCE_CONFIG` | Path such as `governance/sepolia.json` | Timelock deploy, handoff, validate |
| `GOVERNANCE_EVIDENCE_OUT` | Path such as `results/governance/sepolia-timelock.json` | Timelock deploy evidence |
| `GOVERNANCE_RPC_URL` | Prefer same value as `SEPOLIA_RPC_URL` | Read-only governance tooling |
| `HANDOFF_STAGE` | `grant` or `renounce` | `yarn governance:handoff:sepolia` |
| `TIMELOCK_EXECUTORS` | Explicit executor addresses; never rely on open zero-address executor | Align with governance JSON |
| `ALLOW_DEPLOYER_RENOUNCE` | Keep `false` until grant acceptance is verified on-chain; set `true` only in the renounce session | Deployer renounce gate (enforced by `execute-handoff.ts`) |
| `GOVERNANCE_OPERATION` | Path to an `operation.json` from `governance:encode-operation` | `yarn governance:execute:sepolia` |

`governance/sepolia.json` must include:

```json
{
  "chainId": 11155111,
  "safe": "<SAFE_ADDRESS>",
  "timelock": "<TIMELOCK_ADDRESS>",
  "factory": "<factory after deploy>",
  "deployer": "<deploy EOA>",
  "timelockAdmin": "<usually deployer until self-admin>",
  "minDelay": 172800,
  "executors": ["<explicit executor>"],
  "allowOpenExecutor": false,
  "safeOwners": ["<owner1>", "<owner2>", "<owner3>"],
  "safeThreshold": 2
}
```

Replace placeholder addresses before any write. See `docs/runbooks/governance-bootstrap.md`
for the EOA bootstrap vs Timelock-only role policy.
## C. Evidence and explorer verification

| Field | Required value / rule | Used by |
| --- | --- | --- |
| `ETHERSCAN_API_KEY` | Non-empty when verifying | `VERIFY=true`, `yarn audit:sepolia`, `yarn verify:explorer:sepolia` |
| `VERIFY` | Set `true` to require explorer verification during deploy path | Deploy verification gate |

`yarn audit:sepolia` verifies implementations **and** auto-links known node proxies (Proxy↔Implementation) so explorers show `sync` / `setOps` by name. Opt out with `LINK_PROXIES=none`, or scope with `PROXY_ADDRESS=0x...`. See [`etherscan-proxy-abi.md`](etherscan-proxy-abi.md).

```powershell
yarn audit:sepolia
```

After deploy, validate DeploymentManifestV3 evidence:

```powershell
yarn evidence:validate -- --chainId 11155111 --rpc $env:SEPOLIA_RPC_URL
```

## D. Sync operations after deploy

| Field | Required value / rule | Used by |
| --- | --- | --- |
| `DATA_SOURCE` | Real ERC20 address | `yarn sync:sepolia` |
| `TARGET_ENTITIES` | Comma-separated funded holders that already approved the node | processSync targets |
| `PROCESS_METHOD` | `single`, `maintain`, or `batch` | Sync mode |
| `BATCH_SIZE` | Should not exceed node `maxBatchSize` | Batch sizing |
| `SAVE_RESULTS_DIR` | Example `./results/sepolia` | Result persistence |
| `SPENDER_ADDRESS` | Canonical Permit2 only: `0x000000000022D473030F116dDEE9F6B43aC78BA3` | Public-chain Permit2 |

## E. Ops read-only fields

| Field | Required value / rule | Used by |
| --- | --- | --- |
| `RPC_URL` | Sepolia RPC for ops scripts that use this name | readiness / events / health |
| `LOG_PATH` | Example `./logs/ops.log` (literal path only; dotenv does not evaluate `${Date.now()}`) | Logging |
| `LOG_LEVEL` | `info` or `warning` | Logging |
| `TX_TIMEOUT` | Milliseconds; example `60000` | Transaction wait timeout |

## F. Production exclusions (three different kinds)

Do not conflate “do not deploy”, “do not operate this way”, and “deployment
strategy”. Details also in [`contracts.md`](../contracts.md) §3 / §8 and
[`CONTRACT_SYSTEM_GOAL.md`](../CONTRACT_SYSTEM_GOAL.md).

### F1. Do not deploy (local-only artifacts)

| Artifact | Why |
| --- | --- |
| `DevPermit2Deployer` / `DevPermit2Forwarder` (`Permit2Deployer.sol` / `Permit2Forwarder.sol`) | Constructor reverts unless `chainId == 31337` |
| `MockToken` and `contracts/mocks/*` | Test fixtures only |
| Homegrown / forked Permit2 | Public chains must use canonical `0x000000000022D473030F116dDEE9F6B43aC78BA3` |

### F2. Do not operate this way (Factory / env still exist)

These are **not** “skip deploying the contract”. The Factory keeps
`batchUpgradeAllSpenders`; `PIN_SYNCENGINE_TEMPLATE` is an env escape hatch.

| Anti-pattern | Correct production practice |
| --- | --- |
| Treat `batchUpgradeAllSpenders` as cross-transaction fleet pagination | Single-tx best-effort only; fleet use `upgradeSpendersPage(cursor, pageSize, data)` across many txs |
| Set `PIN_SYNCENGINE_TEMPLATE=true` as the normal path | Keep **unset / `false`** so create stays DataNode-first; pin SyncEngine only as an escape hatch when create-and-sync without upgrade is required |

### F3. Deployment strategy (ABI / Factory)

| Rule | Why |
| --- | --- |
| Redeploy a **new** Factory (and nodes) for the current ABI | Old Factory ABI (`proxyToOwner` / `syncOwner`) is incompatible with `proxyToOps` / `syncOps`; do not “patch in place” an old Factory |

### F4. Other Sepolia write hygiene

- Mainnet write paths or `PUBLIC_NETWORK_CONFIRM=mainnet`
- `MAINNET_FORK=1` outside local fork tests
- Unsupported chain RPC placeholders (`RPC_URL_137`, `RPC_URL_10`, `RPC_URL_42161`, `RPC_URL_8453`)
- Any Safe owner private key in `DEPLOYER_PRIVATE_KEY` or other env files
- `ALLOW_DEPLOYER_RENOUNCE=true` before on-chain grant acceptance
- `allowOpenExecutor: true`
- Frontend leftovers: `APP_URL`, `DATABASE_URL`, `WALLETCONNECT_PROJECT_ID`

## G. Minimal Sepolia `.env` template

```env
PUBLIC_NETWORK_CONFIRM=            # leave empty; set "sepolia" in the shell per write session
SEPOLIA_RPC_URL=https://...
DEPLOYER_PRIVATE_KEY=0x...

CONFIRMATIONS=5
MAX_FEE_PER_GAS_GWEI=10
MAX_PRIORITY_FEE_PER_GAS_GWEI=1

SAFE_ADDRESS=0x...
TIMELOCK_ADDRESS=0x...
TIMELOCK_MIN_DELAY_SECONDS=172800
TIMELOCK_EXECUTORS=0x...
ALLOW_DEPLOYER_RENOUNCE=false

GOVERNANCE_CONFIG=governance/sepolia.json
GOVERNANCE_EVIDENCE_OUT=results/governance/sepolia-timelock.json
GOVERNANCE_RPC_URL=https://...
HANDOFF_STAGE=                     # set grant / renounce in the shell per session

ETHERSCAN_API_KEY=...
VERIFY=true
```

## H. Command sequence

Committed `governance/sepolia.json` is an **example placeholder** (not Hardhat `#0`,
not a live Safe). Replace via `yarn governance:sync-sepolia-config` before writes.

### H1. Default bootstrap (`GOVERNANCE_ROLES_TIMELOCK_ONLY` unset/`false`)

Deployer keeps temporary Factory `ADMIN` / `UPGRADER` through create / canary /
optional `update`, then `grant` → acceptance → `renounce`. Keep
`GOVERNANCE_ROLES_TIMELOCK_ONLY=false` (or unset) and
`PIN_SYNCENGINE_TEMPLATE` unset. Leave `PUBLIC_NETWORK_CONFIRM` **empty in
`.env`**; set it only in the shell for write sessions.

Safe / Timelock prep: [`sepolia-safe-and-timelock.md`](sepolia-safe-and-timelock.md).
Role policy: [`governance-bootstrap.md`](governance-bootstrap.md).

#### H1.0 Operator gaps that block writes

| Item | Must be |
| --- | --- |
| `DEPLOYER_PRIVATE_KEY` | Dedicated Sepolia EOA with ETH (not Hardhat `#0`, not a Safe owner key in-repo) |
| `SAFE_ADDRESS` | Real Safe with on-chain bytecode (not example `0x1000…` / empty-code leftover) |
| `governance/sepolia.json` | Rewritten by sync (not committed EXAMPLE placeholders) |
| `TIMELOCK_EXECUTORS` | Real executor (often deployer or a separate ops EOA; never `0xf39F…`) |
| `ALLOW_DEPLOYER_RENOUNCE` | `false` until grant acceptance |
| `VERIFY` / `ETHERSCAN_API_KEY` | Optional; set if you want explorer verification during audit |

#### H1.1 Stage 0 — off-chain prep (no repo write txs)

```powershell
# 1) Create a real Safe on Sepolia (Safe UI); confirm explorer shows code
# 2) Create a dedicated deployer EOA; fund with Sepolia ETH
# 3) Edit .env (never commit):

# DEPLOYER_PRIVATE_KEY=0x...
# SAFE_ADDRESS=0x...
# TIMELOCK_EXECUTORS=0x...
# GOVERNANCE_ROLES_TIMELOCK_ONLY=false
# ALLOW_DEPLOYER_RENOUNCE=false
# PIN_SYNCENGINE_TEMPLATE=          # leave empty / unset
# PUBLIC_NETWORK_CONFIRM=           # leave empty in file
```

#### H1.2 Stage 1 — sync → Timelock → init

```powershell
# Read chain + rewrite local JSON/.env
# Predicted Timelock = CREATE(deployer, pendingNonce)
yarn governance:sync-sepolia-config -- --write-env

# Optional read-only check
yarn governance:validate -- --config governance/sepolia.json

# If the deployer sent any other tx after sync, re-run sync immediately
# (nonce must still match governance/sepolia.json timelock)

$env:PUBLIC_NETWORK_CONFIRM = "sepolia"
yarn governance:deploy-timelock:sepolia

yarn init:sepolia
# On-chain: EmptyLogic + Factory + DataNode (pinned template) + SyncEngineV2 (approve v2)
# Deployer holds temporary ADMIN/UPGRADER; nodes: [] in DeploymentManifestV3
```

Copy the printed **Factory** address into `governance/sepolia.json` `"factory"`.

#### H1.3 Stage 2 — create / canary (still deployer EOA)

```powershell
$env:PUBLIC_NETWORK_CONFIRM = "sepolia"

$env:NODE_OWNER = $env:SAFE_ADDRESS      # node owner is the Safe, never the deployer
yarn node:create:sepolia
# Repeat create for additional nodes as needed
# Then in Safe{Wallet}: node.setOps(TREASURY_ADDRESS) so ops ≠ owner

# Optional canary → SyncEngineV2
$env:NODE_ADDRESS = "0x..."              # Proxy from create
$env:CANARY_IMPLEMENTATION = "0x..."     # SyncEngineV2 implementation
yarn canary:set:sepolia                  # approves the impl first if not yet approved
yarn canary:upgrade:sepolia              # Factory upgradeSpender(node) via the override
yarn canary:clear:sepolia

# Optional fleet path in this bootstrap window only:
# yarn update:sepolia   # MULTI=true DEPLOY=true — confirm target first

yarn node:verify:sepolia
# evidence:validate does not load .env: pass --rpc, or preload dotenv
npx ts-node -r dotenv/config scripts/release/validate-deployment-evidence.ts --chainId 11155111
# Optional: yarn audit:sepolia   # needs ETHERSCAN_API_KEY; VERIFY=true if required
```

`node:verify` accepts a canary node that runs an approved implementation ahead of
`implementationTemplate` (reported as `canary`). It fails when the live ERC1967
implementation differs from the Factory record (`untracked`), is not approved
(`unapproved`), or its code hash changed since approval (`codehash-mismatch`).

`yarn update:sepolia` is fixed to `MULTI=true DEPLOY=true`. Use it **only** in this
bootstrap window before renounce. Production fleet paging after handoff uses
Timelock-scheduled `upgradeSpendersPage`, not EOA `batchUpgradeAllSpenders`.

#### H1.4 Stage 3 — grant → acceptance → renounce

```powershell
$env:PUBLIC_NETWORK_CONFIRM = "sepolia"
$env:HANDOFF_STAGE = "grant"
yarn governance:handoff:sepolia
# Confirm on-chain: Timelock holds Factory ADMIN/UPGRADER
yarn governance:validate                 # expect topologyReady = true

# Recommended: prove Safe → Timelock → executor with a no-op op while the
# deployer can still recover (update-batch-limit to the current value):
yarn governance:encode-operation -- --config governance/sepolia.json --kind update-batch-limit --batch-limit 20 --out results/governance/timelock-test.operation.json
yarn governance:safe-builder -- --kind schedule --operation results/governance/timelock-test.operation.json --out results/governance/timelock-test.schedule.safe.json
# Safe UI: import, sign 2/3, execute; wait minDelay; then run
# governance:execute:sepolia with GOVERNANCE_OPERATION pointing at this file (see below)

# Only after acceptance (script refuses renounce unless ALLOW_DEPLOYER_RENOUNCE=true):
$env:ALLOW_DEPLOYER_RENOUNCE = "true"
$env:HANDOFF_STAGE = "renounce"
yarn governance:handoff:sepolia
yarn governance:validate                 # expect renunciationComplete = true
Remove-Item Env:ALLOW_DEPLOYER_RENOUNCE, Env:HANDOFF_STAGE
```

After renounce, **do not** run `node:create` / `update` / `canary` with the
deployer EOA. Encode → Safe schedule → wait `minDelay` → executor execute:

```powershell
yarn governance:encode-operation -- --config governance/sepolia.json --kind canary-set --node 0x... --implementation 0x... --out results/governance/canary-set.operation.json
yarn governance:payload -- --config governance/sepolia.json --operation results/governance/canary-set.operation.json --out results/governance/canary-set.payload.json
yarn governance:safe-builder -- --config governance/sepolia.json --operation results/governance/canary-set.operation.json --kind schedule --out results/governance/canary-set.safe.json

# After the Safe executes the schedule bundle and minDelay elapses:
$env:GOVERNANCE_OPERATION = "results/governance/canary-set.operation.json"
yarn governance:execute:sepolia          # without PUBLIC_NETWORK_CONFIRM: status only
$env:PUBLIC_NETWORK_CONFIRM = "sepolia"
yarn governance:execute:sepolia          # sends execute from the allowlisted executor
```

`governance:encode-operation` does not read `.env`; always pass `--config`.
`safe-builder`, `payload`, `validate` and `execute:sepolia` read
`GOVERNANCE_CONFIG` from `.env`.

Safe UI: only **one** signer creates the batch in Transaction Builder; the
others open the same item under **Transactions → Queue** and sign (check the
SafeTx nonce). A second "Send Batch" creates a duplicate at the next nonce; the
proposer can delete it off-chain — see
[`sepolia-deployment-record.md` §6.6](sepolia-deployment-record.md#66-safe-队列出现重复交易).

Clear the write gate when the session ends:

```powershell
Remove-Item Env:PUBLIC_NETWORK_CONFIRM -ErrorAction SilentlyContinue
```

### H2. Timelock-only (`GOVERNANCE_ROLES_TIMELOCK_ONLY=true`)

```powershell
yarn governance:deploy-timelock:sepolia
yarn init:sepolia
# After template pin, deployer no longer holds ADMIN/UPGRADER.

# DO NOT run:
#   yarn node:create:sepolia
#   yarn update:sepolia
#   yarn canary:* with deployer EOA

# Create / upgrade only via Timelock:
yarn governance:encode-operation -- --config governance/sepolia.json --kind set-template --implementation 0x... --out results/governance/set-template.operation.json
yarn governance:payload -- --config governance/sepolia.json --operation results/governance/set-template.operation.json
yarn governance:safe-builder -- --config governance/sepolia.json --operation results/governance/set-template.operation.json --kind schedule

# Still renounce DEFAULT_ADMIN after acceptance:
# ALLOW_DEPLOYER_RENOUNCE=true
# HANDOFF_STAGE=renounce
yarn governance:handoff:sepolia
```

Local rehearsal (Hardhat, no real Safe):

```powershell
yarn governance:local-drill
```

## Related docs

- `docs/runbooks/governance-bootstrap.md`
- `docs/runbooks/sepolia-safe-and-timelock.md`
- `docs/runbooks/local-node-sessions.md`
- `docs/runbooks/local-ops-logs.md`
- `docs/runbooks/release-and-audit.md`
- `docs/runbooks/monitoring.md`
- `docs/runbooks/emergency-response.md`
- `security/internal-security-assessment.md`
