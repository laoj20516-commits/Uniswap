# Testing (`packages/uniswap`)

## Default unit tests (no Anvil)

`yarn test` runs via `scripts/run-jest.mjs`, which sets **`AUTO_ANVIL=0`** when unset (no automatic mainnet fork).

```powershell
yarn test
```

```bash
yarn test
```

Explicit override (local fork debugging):

```powershell
$env:AUTO_ANVIL='1'; yarn test
```

CI: `.github/workflows/uniswap-package-test.yml` sets `AUTO_ANVIL=0`.

## Anvil integration tests

Portfolio on-chain integration lives in `src/features/portfolio/api.anvil.integration.test.ts` and is **excluded** from the default Jest config (`testPathIgnorePatterns`).

Run explicitly when Anvil is available:

```bash
yarn test:portfolio-anvil
```

Or:

```bash
yarn test --runTestsByPath src/features/portfolio/api.anvil.integration.test.ts
```

(with `AUTO_ANVIL=1` and a running fork)

Set `JEST_REQUIRE_ANVIL_PORTFOLIO=1` in CI when this job must fail if the fork is unavailable.

## Token logo normalization

Canonical implementation: `utilities/src/tokens/tokenLogoUrl.ts` (`normalizeTokenLogoUrl`, placeholder detection).

`uniswap/src/utils/normalizeTokenLogoUrl.ts` re-exports only — do not duplicate logic.

Web GitHub mirror for primary `<img src>` is applied in `resolveCurrencyLogoFromInfo` when `isInterface` is true (see `apps/web` `setupProxy.js` `/web/raw.githubusercontent.com`).

## v3-sdk dist

`@laotl5342/v3-sdk` consumes `QuoterV2.json` from `@laotl5342/swap-router-contracts` (`exports["./artifacts/*"]`). Rebuild after SDK changes:

```bash
yarn workspace @laotl5342/v3-sdk build
yarn workspace @laotl5342/v3-sdk check:dist
```
