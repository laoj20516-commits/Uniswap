/**
 * Run Jest with --detectOpenHandles (use after adding teardown in jest-setup-after-env.js).
 */
const { spawnSync } = require('node:child_process')
const jestBin = require.resolve('jest/bin/jest')
const extra = process.argv.slice(2)
const r = spawnSync(process.execPath, [jestBin, '--runInBand', '--detectOpenHandles', ...extra], {
  stdio: 'inherit',
  env: process.env,
})
process.exit(r.status ?? 1)
