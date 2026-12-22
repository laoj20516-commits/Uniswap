# Local createNode session lifecycle

`scripts/createNode.ts` writes resume checkpoints under `results/sessions/`.
These files are local operational state only. They are gitignored via `results/` and
are not deployment evidence.

## Lifecycle

1. **Create**: Starting createNode without `RESUME_SESSION` allocates a new
   `session-<iso>-<id8>.json` with `schemaVersion: 1`, `chainId`, operator, factory,
   batch size, force mode, and the pending owner address list.
2. **Progress**: Each successful or failed address updates the same file atomically
   (temp write + rename).
3. **Resume**: `RESUME_SESSION=<sessionId>` reloads that file. Resume is refused unless
   schema, chainId, operator, factory, batch size, and force mode all match the live
   network and current CLI options.
4. **Complete**: When `pendingAddresses` is empty the session is finished. Keep it only
   if you still need the local inventory of created node addresses for that same live
   chain.
5. **Invalidate**: Restarting Hardhat (`yarn run node` / `yarn local:drill`) replaces
   chain state. Old localhost sessions must not be resumed against the new node.

## Commands

```powershell
yarn sessions:list
yarn sessions:clean -- --dry-run --legacy --completed --corrupt
yarn sessions:clean -- --force --legacy --completed --corrupt
yarn sessions:clean -- --force --all
```

Without `--force`, clean runs as dry-run.

| Classification | Meaning |
| --- | --- |
| `open` | schema v1 with pending addresses; may be resumable on the same live chain |
| `completed` | schema v1 with no pending addresses |
| `legacy` | missing `schemaVersion`; not resumable |
| `corrupt` | unreadable or invalid shape |

## Local full path

Keep a Hardhat node running, then:

```powershell
yarn init
yarn node:create:localhost
yarn sessions:list
# optional mid-batch resume:
# MULTI=true RESUME_SESSION=<sessionId> yarn node:create:localhost
yarn update
yarn mock-token:localhost
yarn transfer:setup:localhost
yarn sync
yarn node:verify:localhost
```

Or one-shot:

```powershell
yarn local:drill
```

`local:drill` now asserts that createNode wrote a fresh schema v1 session for chain
`31337` with at least one successful node and zero pending addresses, and records
`createNodeSessionId` in the drill summary.

## Do not

- Resume a localhost session after the Hardhat process restarted
- Treat session JSON as Sepolia/Mainnet evidence (use DeploymentManifest + audit package)
- Commit `results/sessions`
- Rely on legacy files that omit `schemaVersion`
- Expect the factory admin to call `setMaxBatchSize` — that function is `onlyOwner`;
  createNode uses the owner wallet when available, otherwise skips batch-size config
  without failing the already-created node

## Related

- `docs/runbooks/local-ops-logs.md`
- `docs/runbooks/sepolia-env-checklist.md`
- `docs/runbooks/monitoring.md`

