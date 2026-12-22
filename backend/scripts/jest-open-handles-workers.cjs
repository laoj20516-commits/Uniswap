/**
 * 与 jest-open-handles.cjs 相同泄漏向配置，但使用默认 Jest worker 池（无 --runInBand）。
 * 用于复现「A worker process has failed to exit gracefully」并按 worker 排查 teardown。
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
