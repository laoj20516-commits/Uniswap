/**
 * 句柄泄漏排查：`--detectOpenHandles` + `--runInBand` + jest.open-handles.config.mjs
 * （无 forceExit、长 openHandlesTimeout）。与 packages/wallet、utilities、uniswap 同源策略。
 * 多 worker 复现「worker 未优雅退出」：yarn test:open-handles:workers
 */
'use strict'

const { spawnSync } = require('node:child_process')
const path = require('node:path')

const backendRoot = path.join(__dirname, '..')
const runJest = path.join(__dirname, 'run-jest.mjs')
const extra = process.argv.slice(2)

const r = spawnSync(
  process.execPath,
  [
    runJest,
    '--config',
    'jest.open-handles.config.mjs',
    '--runInBand',
    '--detectOpenHandles',
    '--passWithNoTests',
    ...extra,
  ],
  {
    cwd: backendRoot,
    stdio: 'inherit',
    env: process.env,
    shell: false,
  },
)

process.exit(r.status ?? 1)
