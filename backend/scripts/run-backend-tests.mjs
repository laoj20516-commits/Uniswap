#!/usr/bin/env node
/**
 * Backend `yarn test` entry: forwards extra CLI args (e.g. `--runTestsByPath`, `--testPathPattern`) to the
 * **main** Jest run only. A trailing `&& jest redis.test.ts` would attach user args to the second command only
 * (Yarn/npm), so `yarn test --testPathPattern=foo` incorrectly ran the full suite first.
 *
 * Usage: node scripts/run-backend-tests.mjs [jest flags...]
 * Same as: node scripts/run-jest.mjs ... (first chunk) + redis isolation (second chunk, no user args).
 *
 * 两段均传 `--forceExit`（与 packages/utilities `yarn test` 一致），减轻 winston/Redis 等残留句柄导致 worker 挂死。
 * 排查未关闭句柄：`yarn test:open-handles`（勿依赖 forceExit）。
 */
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import path from 'node:path'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

import { transformTestPathPatternForLiteralPaths } from './jestPathPatternTransform.mjs'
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

function runChunk(extraFixed, includeUserArgs, options = { ignoreRedis: false }) {
  const argv = [
    jestBin,
    ...(options.ignoreRedis ? ['--testPathIgnorePatterns=redis\\.test\\.ts'] : []),
    '--passWithNoTests',
    // 与 packages/utilities `yarn test` 一致：避免 winston/Redis 等残留句柄导致 worker 无法退出
    '--forceExit',
    ...extraFixed,
    ...(includeUserArgs ? userJestArgs : []),
  ]
  return spawnSync(process.execPath, argv, { cwd: backendRoot, stdio: 'inherit', shell: false, env: jestChildEnv() })
}

const r1 = runChunk([], true, { ignoreRedis: true })
if (r1.status !== 0) {
  process.exit(r1.status === null ? 1 : r1.status)
}

// 与旧脚本一致：第二段仅跑 redis，且不带 ignore（否则会把 redis.test.ts 自己排除掉）
const r2 = runChunk(['src/graphql/utils/redis.test.ts', '--runInBand'], false, { ignoreRedis: false })
process.exit(r2.status === null ? 1 : r2.status)
