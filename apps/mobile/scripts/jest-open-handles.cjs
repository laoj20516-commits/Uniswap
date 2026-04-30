/**
 * `--detectOpenHandles` + `--runInBand` + jest.open-handles.config.cjs.
 * Parallel: `yarn test:open-handles:workers`.
 */
const { spawnSync } = require('node:child_process')
const path = require('path')
const mobileRoot = path.join(__dirname, '..')
const jestBin = require.resolve('jest/bin/jest', { paths: [mobileRoot] })
const extra = process.argv.slice(2)
const configPath = path.join(mobileRoot, 'jest.open-handles.config.cjs')
const r = spawnSync(
  process.execPath,
  [
    '--max-old-space-size=8912',
    jestBin,
    '--runInBand',
    '--detectOpenHandles',
    '--passWithNoTests',
    '--config',
    configPath,
    ...extra,
  ],
  {
    stdio: 'inherit',
    env: process.env,
    cwd: mobileRoot,
  },
)
process.exit(r.status ?? 1)
