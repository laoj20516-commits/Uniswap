# Cypress E2E — ARCHIVED

**Status:** All active E2E coverage lives in **Playwright** (`apps/web/src/**/*.e2e.test.ts`).

Cypress specs under `cypress/e2e/` are retained as **reference only** (`describe.skip` with Playwright target paths). Do not add new Cypress tests.

## Use Playwright instead

```bash
# Full E2E (Anvil + backend + CRA dev)
yarn workspace @uniswap/interface playwright:test

# PR smoke (no Anvil)
yarn workspace @uniswap/interface playwright:smoke

# Real backend quote (no tradingApi stub)
yarn workspace @uniswap/interface playwright:test:live-backend

# Production CRA build + wrangler (parity with start:cloud:static)
yarn workspace @uniswap/interface playwright:smoke:production
```

## Migration map

| Cypress | Playwright |
|---------|------------|
| `e2e/redirects.test.ts` | `src/pages/Redirects.e2e.test.ts` |
| `e2e/link.test.ts` | `src/pages/Link.e2e.test.ts` |
| `e2e/universal-search.test.ts` | `src/pages/UniversalSearch.e2e.test.ts` |
| `e2e/wallet-dropdown.test.ts` | `src/pages/App/WalletDropdown.e2e.test.ts` |
| `e2e/mini-portfolio/pools.test.ts` | `src/pages/MiniPortfolio/MiniPortfolioPools.e2e.test.ts` |
| `e2e/token-explore.test.ts` | `src/pages/Explore/TokenExplore.e2e.test.ts` |
| `e2e/wallet-connection/switch-network.test.ts` | `src/pages/App/WalletConnection.switchNetwork*.e2e.test.ts` (+ `.e2e.shared.ts`) |
| `e2e/mini-portfolio/accounts.test.ts` | `src/pages/MiniPortfolio/MiniPortfolioAccounts.e2e.test.ts` |
| `e2e/mini-portfolio/activity-history.test.ts` | `src/pages/MiniPortfolio/MiniPortfolioActivityHistory.e2e.test.ts` |
| `e2e/mini-portfolio/uniTags.test.ts` | `src/pages/MiniPortfolio/MiniPortfolioUniTags.e2e.test.ts` |
| `e2e/permit2.test.ts` | `src/pages/Swap/Permit2.e2e.test.ts` |
| `e2e/swap/uniswapxv2.test.ts` | `src/pages/Swap/UniswapXV2.e2e.test.ts` |
| `e2e/swap/fees.test.ts` | `src/pages/Swap/Fees.e2e.test.ts` |
| `e2e/swap/cross-chain-bridge.test.ts` | `src/pages/Swap/CrossChainBridge.e2e.test.ts` |
| `e2e/swap/logging.test.ts` | `src/pages/Swap/SwapLogging.e2e.test.ts` |
| `e2e/pool.test.ts` | `src/pages/Redirects.e2e.test.ts` |
| `e2e/token-explore-filter.test.ts` | `src/pages/Explore/TokenExploreFilter.e2e.test.ts` |
| `e2e/token-details.test.ts` | `src/pages/TokenDetails/TokenDetails.uni.e2e.test.ts` + `TokenDetails.tdpSwap.e2e.test.ts` |
| `e2e/wallet-connection/connect-entry.test.ts` | `src/pages/App/WalletConnection.entry.e2e.test.ts` |
| `e2e/wallet-connection/*` | `src/pages/App/WalletConnection*.e2e.test.ts` (entry / connect / disconnect / switchNetwork*) |

Full artifact layout: [docs/E2E-artifacts.md](../docs/E2E-artifacts.md).

## Why archived (not deleted)

Harness scripts (`cypress/scripts/`) informed Playwright stack design (`playwright/start-*-e2e.mjs`). Keeping the tree avoids losing migration notes; `yarn cypress:*` now exits with this pointer.
