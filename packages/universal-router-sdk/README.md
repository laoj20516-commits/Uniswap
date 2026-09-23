# `@laotl5342/universal-router-sdk`

Workspace fork of **`@uniswap/universal-router-sdk@5.11.3`** (source: [Uniswap/sdks](https://github.com/Uniswap/sdks) tag `@uniswap/universal-router-sdk@5.11.3`).

## Why this fork exists

- Edit **address tables** (`src/utils/constants.ts` `CHAIN_CONFIGS`) and **command encoding** without waiting on npm publishes
- **Offline / closed-loop** builds: source + vendored `UniversalRouter.json` live in-repo; root Yarn resolution maps `@uniswap/universal-router-sdk` → this workspace package

## Import path (consumers)

Keep importing the upstream name — resolution rewrites it:

```ts
import { UNIVERSAL_ROUTER_ADDRESS, UniversalRouterVersion } from '@uniswap/universal-router-sdk'
```

Root `package.json`:

```json
"@uniswap/universal-router-sdk": "npm:@laotl5342/universal-router-sdk@workspace:*"
```

## Local edits checklist

1. Change addresses / commands under `src/`
2. `yarn workspace @laotl5342/universal-router-sdk build`
3. Restart apps that resolve the package (web / backend)

## Parity with monorepo SDKs (closed-loop)

This package builds against workspace forks (not weakened APIs):

| Gap | Local fix (upstream-aligned) |
|-----|------------------------------|
| `IRoute` + `pathInput`/`pathOutput`/`getPathToken`/`TPool` | `@laotl5342/router-sdk@2.11.2` (full sync from Uniswap/sdks) |
| `Multicall.decodeMulticall` | `@laotl5342/v3-sdk` ↔ Uniswap/sdks v3-sdk |
| `URVersion` / V4 planner | `@laotl5342/v4-sdk@1.29.3` (src byte-identical to upstream tag) |

### Intentional local-only deltas (UR SDK `src/`)

Verified against tag `@uniswap/universal-router-sdk@5.11.3`:

- **Only** `swapRouter.ts` + `utils/commandParser.ts` import `./abis/UniversalRouter.json` (offline) instead of `@uniswap/universal-router/artifacts/...`
- `entities/actions/uniswap.ts` wrap/unwrap getters use `IRoute.pathInput` / `pathOutput` directly (same behavior as upstream; avoids upstream's leftover `as unknown as V4Route` now that router-sdk@2.11.x types those fields on `IRoute`)
- All other `.ts` files match upstream content

## Build

```bash
yarn workspace @laotl5342/universal-router-sdk build
```

Forge / Hardhat contract tests under `test/forge` reuse **`packages/universal-router/lib`** (+ contracts) via remappings (no nested `forge install`). Interop fixtures are encoded for **UR V2.1.1+** (`minHopPriceX36`) to match the local router bytecode Forge etches.

Dual publish layout: `dist/cjs` + `dist/esm` (not root `"type":"module"`). Build writes `dist/esm/package.json` (`"type":"module"`) and `dist/cjs/package.json` (`"type":"commonjs"`) so Node resolves ESM without `MODULE_TYPELESS_PACKAGE_JSON`.

```bash
# Hardhat: encode fixtures → test/forge/interop.json (+ unit tests)
yarn workspace @laotl5342/universal-router-sdk test:unit

# Foundry: fork mainnet @ 16075500 and execute interop calldata
yarn workspace @laotl5342/universal-router-sdk test:forge
```

Requires Foundry (`forge`) and a reachable archive `FORK_URL` (resolved from monorepo env the same way as Hardhat).

## Upstream pin

| Field | Value |
|-------|--------|
| Upstream package | `@uniswap/universal-router-sdk` |
| Upstream version | `5.11.3` |
| Git tag | `@uniswap/universal-router-sdk@5.11.3` |
| Commit (tag^{}) | `209da9f4bf93c08a449393261dd328931bd0be75` |
