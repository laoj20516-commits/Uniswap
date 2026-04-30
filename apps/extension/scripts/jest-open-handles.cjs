/**
 * `--detectOpenHandles` + `--runInBand` + jest.open-handles.config.cjs.
 * Parallel: `yarn test:open-handles:workers`.
 */
const { spawnSync } = require('node:child_process')
const path = require('path')
const extensionRoot = path.join(__dirname, '..')
const jestBin = require.resolve('jest/bin/jest', { paths: [extensionRoot] })
const extra = process.argv.slice(2)
const configPath = path.join(extensionRoot, 'jest.open-handles.config.cjs')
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
    cwd: extensionRoot,
  },
)
process.exit(r.status ?? 1)
