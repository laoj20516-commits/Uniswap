# Quarantined operational scripts

These files are retained only for historical comparison and local parity checks.
They are not supported production entrypoints.

Set `ALLOW_LEGACY_SCRIPTS=1` only on Hardhat chain ID `31337` to run one
deliberately. Prefer these maintained entrypoints:

- deployment: `scripts/deploy.ts`
- node creation: `scripts/createNode.ts`
- upgrades: `scripts/upgrade.ts` (fleet) and `scripts/canary-upgrade.ts` (grayscale)
- batch size: `scripts/set-batch-size.ts`
- node verification: `scripts/verify-nodes.ts`

Local Hardhat parity smoke (bootstraps a live factory + node per process):

```bash
ALLOW_LEGACY_SCRIPTS=1 node scripts/dev/run-legacy-smoke.cjs
```

`scripts/legacy/hardhat-bootstrap.ts` writes compatible deployment JSON under
`deployments/` and `scripts/deployments/` so quarantined scripts can run against
an ephemeral Hardhat chain.

There is no `ProxyUpgradeFactory` contract in this repo. Upgrade authority lives on
`SyncNodeFactory` (`setImplementationTemplate`, `setProxyUpgradeTarget`,
`upgradeSpender` / batch / page APIs). Legacy `upgradeToV2.ts` probes that path.

Do not add package, CI, runbook, or release references to quarantined scripts.
