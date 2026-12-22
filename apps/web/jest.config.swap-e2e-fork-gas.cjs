/* eslint-env node */
/**
 * Optional Swap E2E / fork-warmup gas snapshots on a **running** local Anvil mainnet fork.
 *
 * Prerequisite: `yarn anvil:mainnet:pinned` (or equivalent `ANVIL_FORK_URL` on `127.0.0.1:8545`).
 *
 * Run:
 *   yarn test:swap-e2e-fork-gas
 * Update snapshots (fork block / liquidity may change gas):
 *   yarn test:swap-e2e-fork-gas:update-snapshots
 *
 * Excluded from default `craco test` via `testPathIgnorePatterns`.
 */
process.env.RUN_SWAP_E2E_FORK_GAS = '1'
process.env.REACT_APP_LOCAL_ANVIL_FORK = 'true'
process.env.REACT_APP_RPC_USE_BACKEND_PROXY = 'false'
process.env.JEST_ANVIL_RPC_ONLY = '1'

const base = require('./jest.config.cjs')
const setupFilesAfterEnv = Array.isArray(base.setupFilesAfterEnv) ? base.setupFilesAfterEnv : []

module.exports = {
  ...base,
  testPathIgnorePatterns: ['e2e'],
  testMatch: ['<rootDir>/src/test-fixtures/anvil/swapE2eForkGas.integration.test.ts'],
}
