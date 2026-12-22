/**
 * Leak detection: `--detectOpenHandles` + `--runInBand` + jest.open-handles.config.cjs
 * (no forceExit, long openHandlesTimeout). Survives `CI=true` / JEST_FORCE_EXIT from jest.config.cjs.
 * Parallel pool: `yarn test:open-handles:workers`.
 */
const { spawnSync } = require('node:child_process')
const path = require('path')
const jestBin = require.resolve('jest/bin/jest')
const extra = process.argv.slice(2)
const configPath = path.join(__dirname, '../jest.open-handles.config.cjs')
const r = spawnSync(
  process.execPath,
  [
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
  },
)
process.exit(r.status ?? 1)
