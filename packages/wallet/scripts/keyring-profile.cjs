'use strict'

/**
 * Sets WALLET_KEYRING_PROFILE=1 and runs Keyring perf tests (HD + flow).
 * Usage (from repo root): `yarn workspace wallet test:keyring:profile`
 * Usage (from packages/wallet): `yarn test:keyring:profile`
 */
const { spawnSync } = require('child_process')
const path = require('path')

const pkgRoot = path.join(__dirname, '..')
const jestBin = require.resolve('jest/bin/jest')

process.env.WALLET_INCLUDE_PERF_TESTS = '1'

const r = spawnSync(
  process.execPath,
  [
    jestBin,
    'src/features/wallet/Keyring/Keyring.hdDerivation.perf.test.ts',
    'src/features/wallet/Keyring/Keyring.webFlow.perf.test.ts',
    '--runInBand',
  ],
  {
    cwd: pkgRoot,
    stdio: 'inherit',
    env: process.env,
  },
)

process.exit(r.status === null ? 1 : r.status)
