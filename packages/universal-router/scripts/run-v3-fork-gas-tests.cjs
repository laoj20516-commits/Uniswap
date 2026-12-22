#!/usr/bin/env node
/**
 * Run V3 fork-pool gas tests (Trade.fromRoute + mainnet fork slot0/liquidity).
 * These are also included in the default Hardhat suite.
 *
 * Usage:
 *   node scripts/run-v3-fork-gas-tests.cjs [--no-compile]
 *   UPDATE_SNAPSHOT=1 node scripts/run-v3-fork-gas-tests.cjs --no-compile
 */
const path = require('path')
const { spawnSync } = require('child_process')

const ROOT = path.resolve(__dirname, '..')
const testFile = 'test/integration-tests/gas-tests/UniswapV3.fork-gas.test.ts'
const extraArgs = process.argv.slice(2).filter((a) => a !== '--')
// Load smoke + expect snapshot plugin (same as full run-hardhat-tests suite order).
const runHardhat = path.join(__dirname, 'run-hardhat-tests.cjs')
const hardhatArgs = [
  runHardhat,
  ...extraArgs.filter((a) => a !== '--no-compile'),
  '--no-compile',
  'test/smoke.test.ts',
  testFile,
]

const env = { ...process.env }

const result = spawnSync(process.execPath, hardhatArgs, {
  cwd: ROOT,
  stdio: 'inherit',
  env,
})

process.exit(result.status ?? 1)
