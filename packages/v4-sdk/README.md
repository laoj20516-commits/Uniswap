# `@laotl5342/v4-sdk`

Workspace fork of **`@uniswap/v4-sdk@1.29.3`** (Uniswap/sdks tag `@uniswap/v4-sdk@1.29.3`).

Includes **`URVersion`** / `V4Planner` used by `@laotl5342/universal-router-sdk`.

## Consumers

Keep importing `@uniswap/v4-sdk` — root Yarn resolution rewrites to this package:

```json
"@uniswap/v4-sdk": "npm:@laotl5342/v4-sdk@workspace:*"
```

## Local remaps (type-identity with router-sdk)

Upstream sources import `@uniswap/sdk-core` / `@uniswap/v3-sdk`. This fork uses **`@laotl5342/sdk-core`** and **`@laotl5342/v3-sdk`** so `Price` / `Currency` are a single TypeScript identity across `router-sdk`’s `RouteV4 implements IRoute` (no omit-implements / `as unknown` workarounds).

## Build / test

```bash
yarn workspace @laotl5342/v4-sdk build
yarn workspace @laotl5342/v4-sdk test
```

## Upstream pin

| Field | Value |
|-------|--------|
| Upstream | `@uniswap/v4-sdk@1.29.3` |
| Tag | `@uniswap/v4-sdk@1.29.3` |
| Commit (tag^{}) | `d66f2f36fac14c83ebf05a8508e5d0c9cc34a46a` |
