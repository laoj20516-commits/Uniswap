'use strict'

/**
 * Minimal setup for `jest.config.node.cjs` only.
 * Loads `ui/jest-package-mocks` so `chainInfo` → `ui/src/assets` resolves to repo paths under
 * `packages/ui/src/assets/` (same as RN Jest), without pulling the full mobile `jest-setup.js` tree.
 */
require('ui/jest-package-mocks.cjs')
