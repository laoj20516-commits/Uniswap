#!/usr/bin/env node
/**
 * Backend `yarn test` entry: forwards extra CLI args (e.g. `--runTestsByPath`, `--testPathPattern`) to the
 * **main** Jest run only. A trailing `&& jest redis.test.ts` would attach user args to the second command only
 * (Yarn/npm), so `yarn test --testPathPattern=foo` incorrectly ran the full suite first.
 *
 * Usage: node scripts/run-backend-tests.mjs [jest flags...]
 *
 * Default (no args): four chunks
 *   1) Parallel suite — excludes redis + native V4 classic + connectrpc real (memory / in-band isolation)
 *   2) connectrpc.real.integration — runInBand, frontend-aligned ConnectRPC SLA
 *   3) redis.test.ts — runInBand
 *   4) native V4 classic mainnet integration — runInBand, 240s, real RPC + V4 Quoter
 *
 * 传入具体 test 路径/模式时仅跑 chunk 1（除非路径包含 redis.test 或 nativeV4 集成文件）。
 *
 * 默认本地不传 `--forceExit`（依赖 globalTeardown 关闭 winston）；CI 或 `JEST_FORCE_EXIT=1` 时启用。
 * 排查未关闭句柄：`yarn test:open-handles`（勿依赖 forceExit）。
 */
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { transformTestPathPatternForLiteralPaths } from '../../config/jest-presets/jest/jestPathPatternTransform.mjs'
import { jestChildEnv } from './jestChildEnv.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const backendRoot = path.join(__dirname, '..')
const pkgJson = path.join(backendRoot, 'package.json')
const req = createRequire(pkgJson)
const jestPkgDir = path.dirname(req.resolve('jest/package.json'))
const jestBin = path.join(jestPkgDir, 'bin', 'jest.js')
if (!fs.existsSync(jestBin)) {
  console.error(`run-backend-tests: jest CLI not found at ${jestBin}`)
  process.exit(1)
}

/** Mainnet V4Quoter — aligned with nativeV4ClassicIntegrationGate / SOR integ shards. */
const MAINNET_V4_QUOTER_FOR_TESTS = '0x52f0e24d1c21c8a0cb1e5a5dd6198556bd9e1203'

const CONNECTRPC_REAL_INTEGRATION_TEST = 'connectrpc\\.real\\.integration\\.test\\.ts'

const NATIVE_V4_CLASSIC_INTEGRATION_TESTS = [
  'src/routes/routingApiClassicGetQuote.nativeV4.integration.test.ts',
  'src/routes/routingApiClassicGetQuote.nativeV4.onchain.integration.test.ts',
]

const PARALLEL_SUITE_IGNORE_PATTERNS = [
  'redis\\.test\\.ts',
  'routingApiClassicGetQuote\\.nativeV4\\..*\\.test\\.ts',
  CONNECTRPC_REAL_INTEGRATION_TEST,
]

/** Reuse run-jest.mjs logic for --testPathPattern rewriting */
function buildJestArgv(userArgs) {
  const out = []
  let useRawNextPattern = false
  let i = 0
  while (i < userArgs.length) {
    const a = userArgs[i]
    if (a === '--testPathRegex') {
      useRawNextPattern = true
      i += 1
      continue
    }
    if (a.startsWith('--testPathPattern=')) {
      const val = a.slice('--testPathPattern='.length)
      const next = useRawNextPattern ? val : transformTestPathPatternForLiteralPaths(val)
      useRawNextPattern = false
      out.push(`--testPathPattern=${next}`)
      i += 1
      continue
    }
    if (a === '--testPathPattern') {
      const val = userArgs[i + 1]
      if (val === undefined) {
        out.push(a)
        i += 1
        continue
      }
      const next = useRawNextPattern ? val : transformTestPathPatternForLiteralPaths(val)
      useRawNextPattern = false
      out.push('--testPathPattern', next)
      i += 2
      continue
    }
    out.push(a)
    i += 1
  }
  return out
}

const userJestArgs = buildJestArgv(process.argv.slice(2))

/** User passed explicit test paths/patterns (yarn test foo.test.ts) — do not append redis / native V4 chunks unless requested. */
function isFilteredTestRun() {
  for (let i = 0; i < userJestArgs.length; i++) {
    const a = userJestArgs[i]
    if (a.endsWith('.test.ts') || a.endsWith('.integration.test.ts')) {
      return true
    }
    if (a === '--runTestsByPath' && userJestArgs[i + 1]) {
      return true
    }
    if (a.startsWith('--testPathPattern=') && a.length > '--testPathPattern='.length) {
      return true
    }
    if (a === '--testPathPattern' && userJestArgs[i + 1]) {
      return true
    }
  }
  return false
}

function filteredRunIncludes(re) {
  const blob = userJestArgs.join(' ')
  return re.test(blob)
}

const shouldForceExit = process.env.CI === 'true' || process.env.JEST_FORCE_EXIT === '1'

function runChunk(extraFixed, includeUserArgs, options = {}) {
  const { ignorePatterns = [], envOverrides = {} } = options
  const argv = [
    jestBin,
    ...ignorePatterns.flatMap((pattern) => ['--testPathIgnorePatterns', pattern]),
    '--passWithNoTests',
    ...(shouldForceExit ? ['--forceExit'] : []),
    ...extraFixed,
    ...(includeUserArgs ? userJestArgs : []),
  ]
  return spawnSync(process.execPath, argv, {
    cwd: backendRoot,
    stdio: 'inherit',
    shell: false,
    env: jestChildEnv(envOverrides),
  })
}

const r1 = runChunk([], true, { ignorePatterns: PARALLEL_SUITE_IGNORE_PATTERNS })
if (r1.status !== 0) {
  process.exit(r1.status === null ? 1 : r1.status)
}

const runConnectRpcRealChunk =
  !isFilteredTestRun() || filteredRunIncludes(/connectrpc\.real\.integration/)

if (runConnectRpcRealChunk) {
  console.log(
    '\n[run-backend-tests] chunk 2/4: ConnectRPC real integration (runInBand, frontend SLA)\n',
  )

  const rConnect = runChunk(
    [
      'src/routes/connectrpc/connectrpc.real.integration.test.ts',
      '--runInBand',
      '--testTimeout=360000',
    ],
    false,
  )
  if (rConnect.status !== 0) {
    process.exit(rConnect.status === null ? 1 : rConnect.status)
  }
}

const runRedisChunk = !isFilteredTestRun() || filteredRunIncludes(/redis\.test/)
const runNativeV4Chunk =
  !isFilteredTestRun() || filteredRunIncludes(/routingApiClassicGetQuote\.nativeV4\./)

if (runRedisChunk) {
  const r2 = runChunk(['src/graphql/utils/redis.test.ts', '--runInBand'], false)
  if (r2.status !== 0) {
    process.exit(r2.status === null ? 1 : r2.status)
  }
}

if (runNativeV4Chunk) {
  console.log(
    '\n[run-backend-tests] chunk 4/4: native V4 classic mainnet integration (real RPC + V4 Quoter)\n',
  )

  const r3 = runChunk(
    [...NATIVE_V4_CLASSIC_INTEGRATION_TESTS, '--runInBand', '--testTimeout=240000'],
    false,
    {
      envOverrides: {
        BACKEND_NATIVE_V4_CLASSIC_INTEGRATION: '1',
        V4_1_QUOTER: process.env.V4_1_QUOTER?.trim() || MAINNET_V4_QUOTER_FOR_TESTS,
        V4_QUOTER: process.env.V4_QUOTER?.trim() || MAINNET_V4_QUOTER_FOR_TESTS,
      },
    },
  )
  process.exit(r3.status === null ? 1 : r3.status)
}

process.exit(0)
