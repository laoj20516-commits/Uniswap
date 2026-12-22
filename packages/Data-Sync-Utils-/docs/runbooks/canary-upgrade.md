# Canary (grayscale) node upgrades

Factory upgrades normally follow `implementationTemplate`. For a single-node
canary, set `proxyUpgradeTarget` first so only that node upgrades to a chosen
implementation. The global template is left unchanged.

## Roles

| Step | Factory role | Function |
| --- | --- | --- |
| approve target (only if not yet approved) | `ADMIN_ROLE` | `approveImplementation(target, 2\|3)` (V2=2, V3=3) |
| set / clear override | `ADMIN_ROLE` | `setProxyUpgradeTarget(node, target\|0)` |
| upgrade that node | `UPGRADER_ROLE` | `upgradeSpender(node)`, or `upgradeSpenderWithData(node, initializeV2\|initializeV3)` while the target's reinitializer has not run on the node |

`yarn canary:upgrade:*` reads the node's Initializable version (OZ v5 slot
`0xf0c5…6a00`, low 64 bits) and the target's `reinitializerVersion()`
(falling back to its `version()` prefix for implementations deployed before
that getter), sends the
reinitializer only when the node is below the target generation, and after the
upgrade checks both the implementation slot and the initialized version.
`CANARY_ACTION=status` prints `initializedVersion`.

## Implementation approval

`setProxyUpgradeTarget` reverts with `ImplementationNotApproved` unless the
target is in the Factory implementation registry. `yarn canary:set:*` handles
this automatically: if `implementations(target).approved` is false it first
sends `approveImplementation(target, <generation>)` from the ADMIN signer, waits for it,
then sends `setProxyUpgradeTarget`. Expect **two** transactions in that case
(`approveImplementation tx:` then `setProxyUpgradeTarget tx:` in the log).

- The version is the target's generation: its `reinitializerVersion()` (V2 →
  2, V3 → 3), or for implementations without that getter its `version()`
  prefix (`SyncEngine v2.*` → 2, `SyncEngine v3.*` → 3). Unknown or
  contradictory implementations are refused. The Factory rejects
  re-approving an already-approved address with a version that is not higher
  (`Version must increase`), so the script skips approval for approved targets.
- Approval runs `_checkImplementationUuid` (`proxiableUUID()` must equal the
  ERC-1967 slot) and records the current `codeHash`; a non-UUPS target fails here.
- Approval is Factory-wide state: it stays after `canary:clear` and also makes
  the address eligible for `setImplementationTemplate` / fleet upgrades. Use
  `revokeImplementation` if the canary is abandoned.

Effective target (matches on-chain Factory logic):

```text
proxyUpgradeTarget[node] != 0  →  that address
otherwise                      →  implementationTemplate
```

## Commands (localhost)

```powershell
yarn canary:status:localhost
$env:NODE_ADDRESS="0x..."
$env:CANARY_IMPLEMENTATION="0x..."   # or rely on deployments/*.json implementation
yarn canary:set:localhost            # approves target first if needed
yarn canary:upgrade:localhost
yarn canary:clear:localhost
```

## Commands (Sepolia)

Same actions via package scripts. Requires `PUBLIC_NETWORK_CONFIRM=sepolia`.
Use **only** during default bootstrap while the deployer still holds ADMIN/UPGRADER:

```powershell
$env:PUBLIC_NETWORK_CONFIRM="sepolia"
$env:NODE_ADDRESS="0x..."
$env:CANARY_IMPLEMENTATION="0x..."
yarn canary:status:sepolia
yarn canary:set:sepolia
yarn canary:upgrade:sepolia
yarn canary:clear:sepolia
```

After Timelock handoff — or whenever `GOVERNANCE_ROLES_TIMELOCK_ONLY=true` — **do not**
use EOA canary. Encode instead:

```powershell
yarn governance:encode-operation -- --config governance/sepolia.json --kind canary-set --node 0x... --implementation 0x... --out results/governance/canary-set.operation.json
yarn governance:safe-builder -- --config governance/sepolia.json --operation results/governance/canary-set.operation.json --kind schedule
```

The `canary-set` operation encodes **only** `setProxyUpgradeTarget`; unlike
`yarn canary:set:*` it does not approve the implementation. If the target is not
yet approved, the Timelock `execute` reverts with `ImplementationNotApproved`.
Encode the approval as its own operation and chain `canary-set` to it with
`--predecessor` (each artifact includes its `operationId`):

```powershell
yarn governance:encode-operation -- --config governance/sepolia.json --kind approve-implementation --implementation 0x... --version 2 --out results/governance/canary-approve.operation.json
# copy "operationId" from canary-approve.operation.json
yarn governance:encode-operation -- --config governance/sepolia.json --kind canary-set --node 0x... --implementation 0x... --predecessor 0x<approve operationId> --out results/governance/canary-set.operation.json
```

- Both operations can be scheduled in the same Safe session; after `minDelay`,
  execute approve first. The Timelock rejects executing `canary-set` before its
  predecessor is done.
- `--version` is required (uint64, ≥ 1). Use `2` to match `yarn canary:set:*`;
  if the address is already approved, skip this operation — re-approval needs a
  strictly higher version (`Version must increase`).

## Relation to `yarn update`

| Command | Scope | Changes template? |
| --- | --- | --- |
| `yarn update` / `MULTI=true DEPLOY=true` | Fleet | Yes (sets `implementationTemplate`, then batch upgrades) |
| `yarn canary:*` | One node | No (only `proxyUpgradeTarget`) |

Refuse canary `upgrade` when no override is set — that path is for fleet tools.

## Verify

```powershell
yarn node:verify:localhost
yarn node:verify:sepolia
```

After `clear`, a canary node keeps running the canary implementation while
`implementationTemplate` is unchanged. `node:verify` reports it as `canary` and
passes as long as the live ERC1967 implementation matches the Factory record
(`getProxyImplementation`), is approved, and still has the approved code hash.
It fails on `untracked`, `unapproved` or `codehash-mismatch`.

After the deployer has renounced Factory roles, run canary steps as Timelock
operations (`canary-set` / `canary-upgrade` / `canary-clear` via
`governance:encode-operation` → Safe schedule → `governance:execute:sepolia`).

## Related

- `docs/runbooks/local-ops-logs.md`
- `docs/runbooks/local-node-sessions.md`
- `docs/runbooks/governance-bootstrap.md`
- `contracts/factory/SyncNodeFactory.sol`
