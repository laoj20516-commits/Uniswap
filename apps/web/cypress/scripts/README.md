# Cypress harness scripts

Production-path E2E orchestration for Cypress (mirrors `apps/web/playwright/` for Playwright).

| Script | Role |
|--------|------|
| `run-cypress.mjs` | Thin `cypress open` / `cypress run` wrapper (used by harnesses) |
| `run-cypress-e2e.mjs` | Full stack for headless `yarn cypress:run` (Playwright webServer parity) |
| `run-mini-portfolio.mjs` | Upstream fork Anvil → mini-portfolio specs |
| `run-wallet-e2e.mjs` | Full stack: fork → backend (`tsx src/index.ts`) → web → wallet specs |
| `spawn-stack.mjs` | Windows-safe backend / CRA spawns (shared with Playwright utils) |
| `ensure-upstream-fork.mjs` | Reuses `scripts/run-anvil-fork.mjs` (multi RPC fallback) |
| `cypress-env.mjs` | Statsig local proxy, Anvil env, Windows PATH |
| `cypress-paths.mjs` | Artifact dirs + repo paths |
| `harness-results.mjs` | `.tmp/<timestamp>/` run dirs, `summary.tsv` / `summary.md`, lock file |
| `harness-report-writer.mjs` | `after:run` → Playwright-shaped `results.json` + JUnit `results.xml` |
| `harness-utils.mjs` | Windows process-tree kill, per-step log tee |

## Artifact directories

Canonical layout (Playwright parity, CI collection): **[docs/E2E-artifacts.md](../../docs/E2E-artifacts.md)**.

| Location | Contents |
|----------|----------|
| `test-results/cypress/results.{json,xml}` | Stable reports on every `cypress run` |
| `cypress/.tmp/<run-type>/<timestamp>/` | Per harness run: `logs/`, reports copy, `summary.*` |
| `cypress/downloads/` | Browser downloads (gitignored) |
| `cypress/screenshots/` | Failure screenshots (gitignored) |

Harness sets `CYPRESS_HARNESS_RESULTS_DIR` to the timestamp dir so reports are written there **and** mirrored to `test-results/cypress/`.

## Yarn shortcuts (from `apps/web`)

```bash
yarn cypress:open
yarn cypress:run                    # full cypress/e2e + staging harness (auto stack)
yarn cypress:test                   # alias of cypress:run
yarn turbo run cypress:run --filter=@uniswap/interface
yarn cypress:run:mini-portfolio
yarn cypress:run:wallet
```

Legacy `scripts/run-cypress*.mjs` forward to this folder.
