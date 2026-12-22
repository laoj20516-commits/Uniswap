/**
 * Leak detection: `--detectOpenHandles` + `--runInBand` + dedicated config
 * (`jest.open-handles.config.cjs`: no forceExit, long openHandlesTimeout).
 * For parallel workers (repro worker exit warnings): `test:open-handles:workers`.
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
