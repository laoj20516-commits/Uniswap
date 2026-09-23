/**
 * Run portfolio API unit + Anvil integration tests with AUTO_ANVIL=1 (Windows-safe).
 */
const { spawnSync } = require('node:child_process')
const path = require('node:path')

process.env.AUTO_ANVIL = '1'
process.env.JEST_REQUIRE_ANVIL_PORTFOLIO = '1'

const pkgRoot = path.join(__dirname, '..')
const jestBin = require.resolve('jest/bin/jest', { paths: [pkgRoot] })
const result = spawnSync(
  process.execPath,
  [
    jestBin,
    '--runInBand',
    '--passWithNoTests',
    'src/features/portfolio/api.test.ts',
    'src/features/portfolio/api.anvil.integration.test.ts',
  ],
  { cwd: pkgRoot, stdio: 'inherit', env: process.env },
)

process.exit(result.status ?? 1)
