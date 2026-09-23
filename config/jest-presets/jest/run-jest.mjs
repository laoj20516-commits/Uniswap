#!/usr/bin/env node
/**
 * Shared monorepo Jest CLI wrapper. Run from a package root (process.cwd() or options.packageRoot).
 *
 * - Forwards argv to Jest after rewriting --testPathPattern (see jestPathPatternTransform.mjs).
 * - Prefer exact files: `node .../run-jest.mjs src/foo.test.ts` or `--runTestsByPath src/foo.test.ts`.
 * - Opt out of dot escaping: `--testPathRegex` immediately before `--testPathPattern`.
 *
 * Usage (from package.json, cwd = package root):
 *   node ../../config/jest-presets/jest/run-jest.mjs --config jest.config.cjs --passWithNoTests --forceExit [jest args...]
 */
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { transformTestPathPatternForLiteralPaths } from './jestPathPatternTransform.mjs'

/**
 * Insert --testPathRegex / transform --testPathPattern before passing argv to Jest.
 */
export function buildJestArgv(userArgs) {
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

export function resolveJestBin(packageRoot) {
  const pkgJson = path.join(packageRoot, 'package.json')
  const req = createRequire(pkgJson)
  const jestPkgDir = path.dirname(req.resolve('jest/package.json'))
  const jestBin = path.join(jestPkgDir, 'bin', 'jest.js')
  if (!fs.existsSync(jestBin)) {
    throw new Error(`run-jest: jest CLI not found at ${jestBin} (install devDependencies / run yarn from repo root)`)
  }
  return jestBin
}

/**
 * @param {string[]} userArgs argv after node run-jest.mjs
 * @param {{ packageRoot?: string, env?: NodeJS.ProcessEnv, maxOldSpaceSize?: number }} [options]
 */
export function runJestCli(userArgs, options = {}) {
  const packageRoot = options.packageRoot ?? process.cwd()
  const jestBin = resolveJestBin(packageRoot)
  const args = buildJestArgv(userArgs)

  const execArgv = []
  if (options.maxOldSpaceSize != null) {
    execArgv.push(`--max-old-space-size=${options.maxOldSpaceSize}`)
  }

  return spawnSync(process.execPath, [...execArgv, jestBin, ...args], {
    cwd: packageRoot,
    stdio: 'inherit',
    env: options.env ?? process.env,
    shell: false,
  })
}

const isMain =
  process.argv[1] != null &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))

if (isMain) {
  const heap = Number(process.env.JEST_RUNNER_HEAP)
  const result = runJestCli(process.argv.slice(2), {
    maxOldSpaceSize: Number.isFinite(heap) && heap > 0 ? heap : undefined,
  })
  process.exit(result.status === null ? 1 : result.status)
}
