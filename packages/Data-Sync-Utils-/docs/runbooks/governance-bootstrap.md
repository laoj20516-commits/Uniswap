# Governance bootstrap and local drill

Production target topology:

```text
Safe (owners + threshold)
  → TimelockController (minDelay, recommended 172800s)
    → SyncNodeFactory ADMIN_ROLE / UPGRADER_ROLE
      → ERC1967 node upgrades
```

## Bootstrap role policy (Sepolia)

Default (`GOVERNANCE_ROLES_TIMELOCK_ONLY` unset/false):

1. Factory constructor grants **deployer EOA** temporary `ADMIN_ROLE` + `UPGRADER_ROLE`.
2. Deployer also keeps `DEFAULT_ADMIN_ROLE` (constructor `msg.sender`).
3. Timelock address is recorded in deployment / env for handoff; it does **not**
   yet hold Factory admin/upgrader until grant.
4. Use deployer for `node:create` / `update` / canary during bootstrap only
   (after handoff, nodes come from `safe:prepare --kind create-spender`).
5. `HANDOFF_STAGE=grant` → Timelock receives Factory roles.
6. After on-chain acceptance: `ALLOW_DEPLOYER_RENOUNCE=true` +
   `HANDOFF_STAGE=renounce` → deployer leaves Factory.

Optional strict mode: `GOVERNANCE_ROLES_TIMELOCK_ONLY=true` still lets the
deployer hold **temporary** ADMIN/UPGRADER through `setImplementationTemplate`,
then grants those roles to Timelock and renounces them on the deployer EOA.
After that, create/upgrade must go through Timelock. `DEFAULT_ADMIN_ROLE` stays
on the deployer until the normal handoff renounce step.

## Safe owners / threshold

Create the Safe externally on Sepolia (Safe UI), then sync:

```powershell
# After SAFE_ADDRESS has on-chain code and DEPLOYER_PRIVATE_KEY is set:
yarn governance:sync-sepolia-config -- --write-env
$env:PUBLIC_NETWORK_CONFIRM="sepolia"
yarn governance:deploy-timelock:sepolia
```

Step-by-step: [`docs/runbooks/sepolia-safe-and-timelock.md`](sepolia-safe-and-timelock.md).

- `safe` — Safe contract address
- `safeOwners` — owner EOAs (pulled on-chain by sync)
- `safeThreshold` — m-of-n (pulled on-chain by sync)

Placeholder / empty-code addresses are **not** valid for Timelock deploy.

## Post-handoff Factory operations

After renounce, **do not** use `yarn update` / `yarn canary:*` with the deployer
EOA. Encode Timelock operations instead:

```powershell
yarn governance:encode-operation -- --config governance/sepolia.json --kind canary-set --node 0x... --implementation 0x... --out results/governance/canary-set.operation.json

yarn governance:payload -- --config governance/sepolia.json --operation results/governance/canary-set.operation.json --out results/governance/canary-set.payload.json

yarn governance:safe-builder -- --config governance/sepolia.json --operation results/governance/canary-set.operation.json --kind schedule --out results/governance/canary-set.safe.json
# --kind cancel for Safe canceller bundles
```

Kinds: `create-spender` | `approve-implementation` | `canary-set` | `canary-clear` | `canary-upgrade` | `set-template` | `batch-upgrade-all` | `upgrade-page` | `update-batch-limit`.

### Creating nodes after handoff (CREATE2)

`createSpender` needs `ADMIN_ROLE`, which only the Timelock holds after
renounce, so `node:create` with the deployer EOA stops working. Create nodes
through the Timelock instead:

```powershell
npm.cmd run safe:prepare -- --kind create-spender --owner 0x…
# Safe signs/executes the schedule bundle, wait minDelay, then the executor:
$env:GOVERNANCE_OPERATION = "results/governance/<name>.operation.json"; npm.cmd run governance:execute:sepolia
```

The Factory deploys nodes with CREATE2:
`salt = keccak256(abi.encode(owner, spenderNonces[owner]))` and init code =
ERC1967Proxy + `initialize(owner, factory)` on `implementationTemplate`.
`safe:prepare` reads `predictSpenderAddress(owner)`, the owner nonce and the
template at one block. It prints the address and records it in the operation
file as `expectedSpender`, so the address can go to the customer (for example as
their Permit2 spender) while the operation waits out `minDelay`.

The address only holds while neither input moves. `governance:execute`
re-predicts before sending and refuses (also in probe mode) if a `set-template`
ran in between or another node for the same owner was created first. In that
case, cancel the operation from the Safe and prepare it again. After execution
it checks that `SpenderCreated` names exactly the recorded address. When the
operation is chained behind a predecessor that has not executed yet,
`safe:prepare` prints the prediction for reference only and does not record it,
because the predecessor may change the template. `governance:encode-operation`
is offline and never records `expectedSpender`.

Upgrades must run the reinitializer each node still needs (`initializeV2` for
SyncEngineV2, `initializeV3` for SyncEngineV3, decided from the node's
Initializable version):

- `canary-upgrade --node 0x… --initializer initializeV3` → `upgradeSpenderWithData`.
- `upgrade-page --cursor 0 --page-size 50 --initializer initializeV3` →
  `upgradeSpendersPage` (atomic; every node in the page must need the same data).
- `batch-upgrade-all` carries no data, so it only fits nodes with nothing pending.

`safe:prepare` and the `governance:execute` probe refuse calldata that skips a
pending reinitializer or reruns a finished one (`InvalidInitialization`).

## Local drill

Rehearses Safe → Timelock → Factory on Hardhat with the **official Safe v1.5.0**
contracts (not an EOA stand-in):

- The Safe singleton factory is deployed from its presigned transaction, then
  SafeL2 / Safe / SafeProxyFactory / CompatibilityFallbackHandler /
  MultiSendCallOnly are deployed through it with the zero salt — the same
  canonical addresses and runtime code hashes as Sepolia/mainnet (asserted
  against `@safe-global/safe-deployments`).
- A SafeL2 proxy is created via `createProxyWithNonceL2` (what Safe{Wallet} does
  on Sepolia) with **3 owners, threshold 2**.
- Every Timelock `schedule` / `cancel` is a Transaction Builder file under
  `drill-ops/`, reloaded from disk and executed through `execTransaction` with
  two EIP-712 owner signatures (owner pairs rotate). SyncEngineV2 is **not**
  pre-approved by the deployer: the canary rollout is one MultiSendCallOnly
  batch (`approve-implementation` + chained `canary-set`), and the fleet rollout
  is another (`set-template` + chained `batch-upgrade-all`).
- The node is created with the Safe as `owner` (`createSpender(safe)`); the Safe
  then calls `node.config(treasury)` through a 2-of-3 `execTransaction`, so the
  node ends up with owner = Safe, ops = treasury, owner ≠ ops. The drill config
  sets `treasury`, which makes the validator check every Factory node for that
  separation (see `docs/contracts.md` §6).
- The canary upgrade carries `initializeV2`; the drill first runs the same
  initializer probe as `governance:execute` on a `canary-upgrade` without it and
  expects a refusal, then checks the node reaches initialized version 2
  (`initializedVersionAfterUpgrade` in the evidence).
- After the fleet rollout, a second node is created post-handoff through a
  `create-spender` Timelock operation. Its CREATE2 address is predicted before
  scheduling, re-checked before execute, and must match `SpenderCreated`
  (`timelockCreatedNode` in the evidence). The Safe then sets its ops to the
  treasury as well.
- Negative checks: 1-of-3 signatures (GS020), owner + non-owner (GS026),
  unsorted signatures (GS026), replay (GS026), owner calling the Timelock
  directly, outsider execute, cancelled execute, predecessor ordering (fleet
  batch, and `canary-set` before its approval → `TimelockUnexecutedPredecessor`),
  `canary-upgrade` without the pending `initializeV2` (`initializerProbeEnforced`),
  deployer `createSpender` after handoff (`directCreateBlocked`), and the stale
  `expectedSpender` once the owner nonce moved (`staleCreateRefused`).
- Finishes with the same `validateGovernanceTopology` used by
  `governance:validate`; the drill fails unless `topologyReady` and
  `renunciationComplete` are both true.

```powershell
yarn governance:local-drill
# optional shorter/longer delay:
$env:GOVERNANCE_DRILL_DELAY_SECONDS="2"
yarn governance:local-drill
```

Artifacts:

- `results/governance/localhost-drill-config.json`
- `results/governance/localhost-drill-evidence.json`
- `results/governance/drill-ops/*.operation.json` + `*.payload.json`
- `results/governance/drill-ops/safe-builder-*.json`

Covers Timelock implementation approval, canary set/upgrade/clear, fleet `set-template` + `batch-upgrade-all`,
schedule→cancel, multisig negative checks, and outsider execute rejection.
The evidence file records the Safe version, singleton, owners/threshold,
canonical contract addresses + code hashes, every executed `safeTxHash`, and
`nodeSeparation` (owner / ops / separated, as observed by the validator).

Hardhat keys sign locally here; on Sepolia the owners sign in Safe{Wallet} with
their own wallets and no owner key ever enters this repository.

Local ops tabletop (separate line from governance):

```powershell
# With hardhat node + prior local deploy still up:
yarn ops:local-tabletop
```

Writes unsigned emergency pause plans + readiness attempt under
`results/operations/`.

## Sepolia sequence (after real Safe)

Committed `governance/sepolia.json` is **example-only**. Sync real Safe fields first.

**Do not start this section until operator prep is done:** real Safe with bytecode,
non-empty dedicated `DEPLOYER_PRIVATE_KEY`, and
`yarn governance:sync-sepolia-config -- --write-env`. See
[`sepolia-env-checklist.md` §0](sepolia-env-checklist.md#0-local-readiness-vs-operator-unfinished-before-first-sepolia-write)
and [`sepolia-safe-and-timelock.md`](sepolia-safe-and-timelock.md). Green
`yarn test:all` / `verify:full` alone is not enough.

### Default bootstrap (`GOVERNANCE_ROLES_TIMELOCK_ONLY` unset/`false`)

Full staged PowerShell (gaps table, sync → Timelock → init → create/canary →
grant → renounce → post-handoff encode):
[`sepolia-env-checklist.md` §H1](sepolia-env-checklist.md#h1-default-bootstrap-governance_roles_timelock_only-unsetfalse).

Short path:

```powershell
# After Safe + DEPLOYER_PRIVATE_KEY + sync --write-env (see sepolia-safe-and-timelock.md)
$env:PUBLIC_NETWORK_CONFIRM="sepolia"
yarn governance:deploy-timelock:sepolia
yarn init:sepolia
# Fill factory into governance/sepolia.json
$env:NODE_OWNER=$env:SAFE_ADDRESS
yarn node:create:sepolia
# Safe{Wallet}: node.setOps(TREASURY_ADDRESS)
# Optional: yarn canary:set:sepolia / canary:upgrade:sepolia / canary:clear:sepolia
# Optional fleet in bootstrap window only: yarn update:sepolia
yarn node:verify:sepolia
yarn evidence:validate -- --chainId 11155111 --rpc $env:SEPOLIA_RPC_URL

$env:HANDOFF_STAGE="grant"
yarn governance:handoff:sepolia

# Recommended: one no-op Timelock operation end to end before renounce
# (encode → Safe schedule → wait minDelay → yarn governance:execute:sepolia)

# After acceptance validation only (renounce is refused without this flag):
$env:ALLOW_DEPLOYER_RENOUNCE="true"
$env:HANDOFF_STAGE="renounce"
yarn governance:handoff:sepolia

# Post-handoff: encode → Safe schedule → wait minDelay →
# GOVERNANCE_OPERATION=<op.json> yarn governance:execute:sepolia (not EOA update/canary)
```

A completed Sepolia run of this path (addresses, transactions, issues):
[`sepolia-deployment-record.md`](sepolia-deployment-record.md).

### Timelock-only (`GOVERNANCE_ROLES_TIMELOCK_ONLY=true`)

```powershell
yarn governance:deploy-timelock:sepolia
yarn init:sepolia
# ADMIN/UPGRADER already on Timelock — do NOT use EOA create/update/canary.

yarn governance:encode-operation -- --config governance/sepolia.json --kind canary-set --node 0x... --implementation 0x... --out results/governance/canary-set.operation.json
yarn governance:safe-builder -- --config governance/sepolia.json --operation results/governance/canary-set.operation.json --kind schedule

$env:ALLOW_DEPLOYER_RENOUNCE="true"
$env:HANDOFF_STAGE="renounce"
yarn governance:handoff:sepolia
```

## Related

- `docs/runbooks/sepolia-env-checklist.md`
- `docs/runbooks/canary-upgrade.md`
- `security/internal-security-assessment.md` (R3)
