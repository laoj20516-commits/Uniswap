- `tsconfig` for specific TypeScript configuration for each package
- `jest-presets` for shared Jest helpers (e.g. `jest/web-app-jest.cjs`, `jest/web-root.config.cjs` for root `yarn web:test:jest`)
- `toolchain` for unified ESLint over `config/**` (`yarn g:lint:config` / `yarn workspace config-toolchain lint`)
- `eslint/toolchain.eslintrc.cjs` — Node/CJS preset for that surface; `eslint/sdk-package.eslintrc.cjs` — small SDK packages under `packages/`

