#!/usr/bin/env node
/**
 * Backend 测试以 ts-jest CommonJS 执行，无需 --experimental-vm-modules。
 * Use this instead of setting NODE_OPTIONS in every package.json script.
 *
 * Resolves `jest` from the backend workspace (works when Yarn hoists deps to repo root).
 *
 * Usage: node scripts/run-jest.mjs [jest argv...]
 * Example: node scripts/run-jest.mjs --runInBand src/foo.test.ts
 *
 * 句柄泄漏排查：`yarn test:open-handles` / `test:open-handles:workers`（见 scripts/jest-open-handles*.cjs）。
 *
 * Prefer --runTestsByPath <file> [...] when you mean exact files (no ambiguity).
 *
 * --testPathPattern (Jest): RegExp over paths. A bare "foo.test" matches "fooXtest" because "." is any char.
 * This wrapper rewrites --testPathPattern values so dots behave like filenames unless you opt out:
 *   - Auto: escape unescaped "." in each | branch (skip if the pattern contains "(" or ")" — treat as raw regex).
 *   - Opt out: pass --testPathRegex immediately before --testPathPattern to forward the value unchanged.
 * On Windows PowerShell, "|" in unquoted args is still a shell pipeline — quote the whole argument, e.g.
 *   node scripts/run-jest.mjs '--testPathPattern=rpcConfig.test|applyLocalDataTier'
 */
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import fs from 'node:fs'

import { transformTestPathPatternForLiteralPaths } from './jestPathPatternTransform.mjs'
import { jestChildEnv } from './jestChildEnv.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const backendRoot = path.join(__dirname, '..')
const pkgJson = path.join(backendRoot, 'package.json')
const req = createRequire(pkgJson)
const jestPkgDir = path.dirname(req.resolve('jest/package.json'))
const jestBin = path.join(jestPkgDir, 'bin', 'jest.js')
if (!fs.existsSync(jestBin)) {
  console.error(`run-jest: jest CLI not found at ${jestBin} (install backend devDependencies / run yarn from repo root)`)
  process.exit(1)
}

/**
 * Insert --testPathRegex / transform --testPathPattern before passing argv to Jest.
 */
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

const args = buildJestArgv(process.argv.slice(2))

const result = spawnSync(process.execPath, [jestBin, ...args], {
  cwd: backendRoot,
  stdio: 'inherit',
  env: jestChildEnv(),
  shell: false,
})

process.exit(result.status === null ? 1 : result.status)
