# `@laotl5342/router-sdk`

Workspace fork of **`@uniswap/router-sdk@2.11.2`** (source: [Uniswap/sdks](https://github.com/Uniswap/sdks) tag `@uniswap/router-sdk@2.11.2`).

## Import path

Root Yarn resolution maps `@uniswap/router-sdk` → this package. Consumers keep the upstream import name.

## Parity

Core `src/` is synced from upstream `2.11.2` (entities, utils, SwapRouter02 helpers), with local remaps:

- `@uniswap/{sdk-core,v2-sdk,v3-sdk,swap-router-contracts}` → `@laotl5342/*`
- `@uniswap/v4-sdk` → workspace `@laotl5342/v4-sdk` (which itself depends on `@laotl5342/sdk-core` so `RouteV4 implements IRoute` type-checks without workarounds)
- SwapRouter02 ABI via `@laotl5342/swap-router-contracts/contractEncoding` (offline)

`RouteV2` / `RouteV3` / `RouteV4` / `MixedRoute` all **`implements IRoute`** exactly as upstream.

## Local-only extensions (not in upstream)

- `alphaRouter.ts` — lightweight local AlphaRouter surface
- `providers/localGraphRouteProvider.ts` — offline pool graph
- `MixedRouteTrade.bestTradeExactOut` — required by LocalGraph (upstream only ships ExactIn)

## Build

```bash
yarn workspace @laotl5342/router-sdk build
```
