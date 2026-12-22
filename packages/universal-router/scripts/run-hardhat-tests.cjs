#!/usr/bin/env node
/**
 * Run Hardhat/Mocha tests (monorepo).
 *
 * - Env: resolve-hardhat-env.cjs + scripts/load-env-defaults.cjs (see apps/web/hardhat.config.js).
 * - TS: --import tsx (extensionless ./shared/* imports + enums); mocha.require → hardhat-test-setup.cjs.
 * - Package has no "type":"module" so `import { ethers } from 'hardhat'` works via tsx + ts-node paths.
 */
const fs = require('fs')
const path = require('path')
const { pathToFileURL } = require('node:url')
const { spawnSync } = require('child_process')
const { applyHardhatEnv } = require('./resolve-hardhat-env.cjs')
const { ensurePermit2SdkDist } = require('./ensure-permit2-sdk-dist.cjs')

const ROOT = path.resolve(__dirname, '..')
const RESOLVE_PATHS = [ROOT, path.join(ROOT, '../..')]

try {
  require('dotenv').config({ path: path.join(ROOT, '.env'), override: false })
} catch {
  // optional packages/universal-router/.env
}

applyHardhatEnv()
ensurePermit2SdkDist()

const argv = process.argv.slice(2)
const hardhatFlags = []
for (let i = 0; i < argv.length; i++) {
  const arg = argv[i]
  if (arg.endsWith('.test.ts')) continue
  hardhatFlags.push(arg)
  if (arg === '--grep' && argv[i + 1]) {
    hardhatFlags.push(argv[i + 1])
    i++
  }
}
const explicitTests = argv.filter((a) => a.endsWith('.test.ts')).sort()

function collectTestFiles(dir, acc = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      collectTestFiles(full, acc)
    } else if (entry.name.endsWith('.test.ts')) {
      acc.push(path.relative(ROOT, full).split(path.sep).join('/'))
    }
  }
  return acc
}

const testFiles = (
  explicitTests.length > 0 ? explicitTests : collectTestFiles(path.join(ROOT, 'test'))
).sort()

const specEnv = {
  ...process.env,
  TS_NODE_PROJECT: path.join(ROOT, 'tsconfig.test.json'),
  TS_NODE_TRANSPILE_ONLY: 'true',
  UR_HARDHAT_SPEC_LIST: testFiles.join(','),
  // Parent already probed + installed ProxyAgent dispatcher for this process tree intent;
  // child hardhat.config should reuse FORK_URL without a second multi-RPC probe.
  UR_FORK_SKIP_PROBE: '1',
}

const hardhatBootstrap = require.resolve('hardhat/internal/cli/bootstrap', {
  paths: RESOLVE_PATHS,
})
const tsxImport = pathToFileURL(require.resolve('tsx', { paths: RESOLVE_PATHS })).href

const result = spawnSync(
  process.execPath,
  [
    '--no-experimental-strip-types',
    `--import=${tsxImport}`,
    hardhatBootstrap,
    'test',
    '--config',
    'hardhat.config.cjs',
    ...hardhatFlags,
    ...testFiles,
  ],
  { cwd: ROOT, stdio: 'inherit', env: specEnv },
)

if (result.error) {
  console.error('run-hardhat-tests: failed to start hardhat:', result.error.message)
  process.exit(1)
}
process.exit(result.status ?? 1)
