# Owner-only emergency response

There is no global guardian. Each node's current on-chain owner is the only emergency pause,
unpause, configuration, and rescue authority. Factory upgrades remain governed by factory roles
and, where configured, the timelock.

## Triage

1. Open an incident record with chain ID, node, detected block/hash, impact, and decision owner.
2. Run read-only readiness and event checks from two independent RPC providers:

```powershell
yarn ops:readiness
yarn ops:events
yarn ops:status
```

3. Verify the node is in the connected chain's manifest and record owner, paused state, factory,
   implementation, and code hashes.
4. Prefer pause before rescue when active sync behavior creates continuing risk.

## Prepare, approve, execute

Generate an unsigned plan (never signs or broadcasts):

```powershell
# pause | unpause | rescue-eth | rescue-erc20
yarn ops:emergency-plan -- --action pause --node 0x...
yarn ops:emergency-plan -- --action rescue-eth --node 0x... --to 0x...
yarn ops:emergency-plan -- --action rescue-erc20 --node 0x... --token 0x... --to 0x...
```

Underlying script: `scripts/operations/emergency-plan.ts`.

Local rehearsal (Hardhat node + prior deploy still up):

```powershell
yarn ops:local-tabletop
```

Two people must independently verify chain ID, current owner, target node, function selector,
recipient, token, and expected effect. The current node owner signs through the approved external
signing system. Record the transaction hash only after broadcast outside this repository.

## Recovery

1. Confirm pause / rescue effect via `yarn ops:readiness` and explorer.
2. Decide unpause only after root cause and remaining exposure are documented.
3. Factory-side upgrades (if needed) go through Timelock / Safe after handoff — not deployer EOA.

## Related

- `docs/runbooks/monitoring.md`
- `docs/runbooks/governance-bootstrap.md`
- `docs/runbooks/release-and-audit.md`
