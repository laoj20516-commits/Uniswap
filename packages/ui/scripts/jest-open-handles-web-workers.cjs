/**
 * Same as `jest-open-handles.web.cjs` but default Jest worker pool (no `--runInBand`).
 */
const { spawnSync } = require('node:child_process')
const path = require('path')
const jestBin = require.resolve('jest/bin/jest')
const extra = process.argv.slice(2)
const configPath = path.join(__dirname, '../jest.open-handles.web.config.cjs')
const r = spawnSync(
  process.execPath,
  [jestBin, '--detectOpenHandles', '--passWithNoTests', '--config', configPath, ...extra],
  { stdio: 'inherit', env: process.env },
)
process.exit(r.status ?? 1)
