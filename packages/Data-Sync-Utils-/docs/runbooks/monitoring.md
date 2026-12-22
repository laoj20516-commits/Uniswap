# Operations monitoring runbook

## Safety model

Monitoring is read-only. It requires only `RPC_URL`, constructs a provider without a signer, and
does not send transactions. Each invocation loads the manifest for the connected chain ID from the
versioned chain-isolated manifest store. A missing, unsupported, or mismatched chain fails closed.

## Package scripts

| Command | Script | Purpose |
| --- | --- | --- |
| `yarn ops:readiness` | `scripts/operations/check-readiness.ts` | Role / delay / inventory / code-hash gate |
| `yarn ops:events` | `scripts/monitor-events.ts` | Bounded historical event poll |
| `yarn ops:health` | `scripts/system-health-monitor.ts` | Health snapshot |
| `yarn ops:status` | `scripts/system-status.ts` | Concise status |
| `yarn ops:local-tabletop` | `scripts/operations/local-ops-tabletop.ts` | Local unsigned emergency + readiness drill |

Set `RPC_URL` (and optional `LOG_PATH` / `LOG_LEVEL`) per `docs/runbooks/sepolia-env-checklist.md` §E.

## Routine checks

1. Run `yarn ops:readiness` and archive its JSON output.
2. Run `yarn ops:events` on a schedule. Do not use an unbounded listener.
3. Investigate failed role, timelock-delay, owner, pause, factory binding, implementation, inventory,
   or runtime-code-hash checks.
4. Escalate **critical** monitor events: upgrade failures, mapping overwrites, and rescue
   events (`UpgradeFailed`, `OpsMappingOverwritten`, `RescueETH`, `RescueERC20`). These set
   exit code `2`.
5. Review **elevated** events during audit (role grants/revokes, implementation template changes,
   proxy upgrade target changes). They are security-relevant and archived in the JSON report but
   do not fail the poll by themselves — they are expected during intentional deploy/handoff.

### Readiness check semantics

Rules live in `scripts/operations/readiness-rules.ts` (unit tests: `test/readiness-rules.test.ts`).

| Check | Pass when |
| --- | --- |
| `factory_admin_role` / `factory_upgrader_role` | No Timelock in manifest: each `manifest.roles` account holds the role. With a Timelock: each bootstrap EOA has **renounced** it (authority is asserted by `timelock_factory_*`). A bootstrap EOA that still holds the role is a warning on development/testnet and a failure on mainnet. |
| `implementation_template` | Factory template is approved with matching code hash **and** equals `evidence.contracts.dataNode` (DataNode-first) or `contracts.syncEngineImplementation` (`PIN_SYNCENGINE_TEMPLATE`). An approved template the manifest never recorded is a warning. |
| `sync_engine_approved` | `contracts.syncEngineImplementation` is approved in the Factory registry with matching code hash. |
| `node_implementation_code` | Same rule as `yarn node:verify`: ERC-1967 slot equals the Factory record, implementation approved, code hash unchanged. Canary nodes ahead of the template pass. |
| `node_owner_emergency_surface` | Implementation bytecode has the SyncEngineV2 owner surface (`emergencyPause`, `unpause`, `rescueETH`, `rescueERC20`). A DataNode-phase node (`pause`/`unpause` only, no SyncEngine-only selectors) is a warning; any other mix is a failure. |
| `node_upgrade_override` | Node has no `proxyUpgradeTarget` override, so upgrades follow the template. An override is a warning: the node stops following template rotations until `canary-clear`. The message says whether it pins the live implementation, points at a pending canary target, or duplicates the template. `node_implementation_code` reports a pinned node as `fleet`, so this is the check that surfaces it. |
| `node_upgrade_direction` | Factory registry version of the node's effective upgrade target (override, else template) is not lower than that of its live implementation. Lower is a warning: the Factory does not reject downgrades, so the next fleet or node upgrade would roll the node back (e.g. template DataNode v1, node on SyncEngineV2 v2). Fix with a `canary-set` override or a newer template before any upgrade. |

`manifest.roles` and `evidence.*` are deploy-time snapshots; do not hand-edit them after handoff.

Suggested cadence (operator-defined): readiness before/after each governance execute; event poll
at least once per confirmation window on public chains.

The event monitor scans only blocks older than the manifest confirmation count. Its per-chain
checkpoint stores a block number and hash. A hash mismatch on public networks stops processing as
a possible reorg; do not delete the checkpoint until the incident is reviewed and a safe restart
block is approved. On ephemeral local Hardhat (`chainId` 31337), a stale checkpoint is reset
automatically because node restarts rewrite history.

## Known limits

`AccessControl` membership is not enumerable in these contracts. The monitor verifies expected
role holders from the manifest / governance config rather than listing all members on-chain.
