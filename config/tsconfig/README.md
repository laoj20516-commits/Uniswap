# `tsconfig`

These are base shared `tsconfig.json`s from which all other `tsconfig.json`'s inherit from.

- **`workspace-packages.json`** — canonical `compilerOptions.paths` when **`baseUrl` is the repository root** (`packages/*` via `config/tsconfig/base.json` → `baseUrl: "../../"`). **Policy:** path aliases point at **package source** (`packages/<name>/src/...` or the listed file) so the whole app package graph typechecks against one implementation. **Exception:** `@laotl5342/default-token-list` uses the checked-in JSON under `packages/default-token-list/build/`. **Backend `backend/tsconfig.json` does not extend this file:** mapping every alias to `src` would pull sibling packages into the same program and break `rootDir: "src"`. Backend production typecheck resolves `workspace:*` deps via each package’s `package.json` / `exports` (types usually under `dist/`). **Jest** uses `backend/tsconfig.jest.json`, which extends `tsconfig.json` then `workspace-packages.json` (later wins for `paths`) and sets `rootDir: ".."` so ts-jest can compile against sources. **apps/web** (`baseUrl: "src"`) keeps its own `paths` layout but should mirror the same **prefer `src` over `dist` in path mappings** rule for shared aliases.

Other shared tooling under `config/` (Jest presets, etc.): see [`../README.md`](../README.md).
