'use strict'

/**
 * Run Jest with Node's `--experimental-vm-modules` (Jest 29 has no config for this).
 *
 * Use via `yarn test:jest-esm` when a suite needs VM modules. Most tests should stay on
 * plain `yarn test`: CJS tests still cannot freely `import()` every ESM package — prefer
 * `require()` + babel-jest allowlist (see `react-native-skia-jest-transpile.test.ts`).
 */
// Test runner: spawn the local Jest binary, not a shell string from outside this script.
// eslint-disable-next-line security/detect-child-process
const { spawnSync } = require('child_process')
const path = require('path')

const packageRoot = path.join(__dirname, '..')
const jestBin = require.resolve('jest/bin/jest', { paths: [packageRoot] })
const args = process.argv.slice(2)

if (process.env.AUTO_ANVIL === undefined) {
  process.env.AUTO_ANVIL = '0'
}

const result = spawnSync(process.execPath, ['--experimental-vm-modules', jestBin, ...args], {
  cwd: packageRoot,
  env: process.env,
  stdio: 'inherit',
})

if (result.signal) {
  process.exit(1)
}
process.exit(result.status ?? 1)
