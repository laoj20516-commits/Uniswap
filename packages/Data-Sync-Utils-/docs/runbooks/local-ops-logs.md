# Local ops logs and diaries

Local operations leave several kinds of residue. Only some belong under `logs/`.

## What lives where

| Location | Purpose | Clean with |
| --- | --- | --- |
| `logs/` | Human-readable run traces (`deployment-*`, `upgrade-*`, `app.log`, obfuscation JSON) | `yarn logs:list` / `yarn logs:clean` |
| `results/transaction-journal.json` | Unconfirmed write recovery for upgrade/deploy paths | Keep until reconciled; not a text log |
| `results/sessions/` | `createNode` resume checkpoints | `yarn sessions:list` / `yarn sessions:clean` |
| `results/local-drill/` | One-shot drill evidence (`summary.json`) | Manual / drill retention policy |
| `results/hardhat-node.{out,err}.log` | Output of the Hardhat node started by `batch-full-verification.cjs`; overwritten each time it starts a node (kept when it reuses a running one) | Not needed |

```mermaid
flowchart TB
  run[Local_ops_command]
  run --> logsDir[logs_human_readable]
  run --> txJournal[results_transaction_journal]
  run --> sessions[results_sessions]
  run --> drill[results_local_drill]
```

## `logs/` lifecycle

1. Scripts may append readable lines while they run.
2. Empty `deployment-*.log` files used to appear when `utils/logger.getLogger` opened a file on import; that is now lazy (first write only).
3. Obfuscation JSON under `logs/` is build residue, not an ops diary.
4. Clean junk regularly; do not commit `logs/` (gitignored).

## Commands

```powershell
yarn logs:list
yarn logs:clean -- --dry-run --empty --broken --obfuscation
yarn logs:clean -- --force --empty --broken --obfuscation
```

Without `--force`, clean is dry-run only.

| Flag | Removes |
| --- | --- |
| `--empty` | 0-byte files |
| `--broken` | Literal template names such as `secure_${Date.now().toString(36)}` |
| `--deployment` / `--upgrade` / `--app` / `--obfuscation` | Matching classifications |
| `--all` | Everything under `logs/` |

## LOG_PATH and dotenv

`.env` / `.env.privacy` values are **literal strings**. This does **not** work:

```env
LOG_PATH=./logs/secure_${Date.now().toString(36)}
```

Use a fixed path instead:

```env
LOG_PATH=./logs/ops.log
```

If a privacy profile needs a unique file, generate the path in code. `scripts/secure-run.cjs`
detects literal `${Date.now()...}` values from `.env.privacy` and replaces them with a
temp path such as `process-<id>.log`.

Entry points: `Secure-Run.ps1`, `secure-run.bat`, or `node scripts/secure-run.cjs` /
`yarn secure-run`. Validate without executing a command:

```powershell
yarn secure-run -- --check
```

## Related

- `docs/runbooks/local-node-sessions.md`
- `docs/runbooks/sepolia-env-checklist.md`
- `docs/runbooks/monitoring.md`
