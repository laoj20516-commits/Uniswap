# config-toolchain

Workspace that owns **static checks for `config/**`** (Jest presets, babel helpers, hardhat helpers, clash-verge tools, webpack aliases, shared eslint presets).

## Commands

```bash
yarn workspace config-toolchain lint
yarn workspace config-toolchain lint:fix
# or from repo root:
yarn g:lint:config
```

## Layout

| Path | Role |
|------|------|
| [`config/.eslintrc.cjs`](../.eslintrc.cjs) | ESLint root for the `config/` directory (also used by lint-staged when files under `config/` change) |
| [`config/eslint/toolchain.eslintrc.cjs`](../eslint/toolchain.eslintrc.cjs) | Shared Node/CJS preset (`@uniswap/eslint-config/node` + espree overrides) |
| [`config/eslint/sdk-package.eslintrc.cjs`](../eslint/sdk-package.eslintrc.cjs) | Separate preset for small **packages/** SDKs (unchanged) |

Turbo `lint` / `lint:fix` pick up this workspace automatically via `package.json` scripts.
