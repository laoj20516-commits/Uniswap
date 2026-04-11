/* eslint-env node */
/**
 * Run web Jest from the monorepo root with stderr merged into stdout so PowerShell
 * does not treat Jest's stderr (PASS/FAIL lines, etc.) as NativeCommandError noise.
 */
const { spawnSync } = require('node:child_process')
const path = require('node:path')

const root = process.cwd()
const jestBin = path.join(root, 'node_modules/jest/bin/jest.js')
const config = path.join(root, 'config/jest-presets/jest/web-root.config.cjs')
const args = process.argv.slice(2)

const result = spawnSync(
  process.execPath,
  ['--max-old-space-size=8192', jestBin, '--config', config, ...args],
  {
    // Jest writes some output to stderr; merge onto stdout for calmer Windows shells.
    stdio: ['inherit', process.stdout, process.stdout],
  },
)

process.exit(result.status === null ? 1 : result.status)
