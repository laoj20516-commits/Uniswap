#!/usr/bin/env node
/**
 * Mobile `yarn test` entry (same contract as backend/scripts/run-backend-tests.mjs):
 *
 * - **With CLI args** — run only the matching Jest config(s); args are forwarded (including
 *   `--testPathPattern`, file paths). Does **not** run the full cross-package chain.
 * - **Without args** — full mobile unit suite: RN Jest + Node Jest + cross-workspace tests.
 *
 * Usage:
 *   yarn test
 *   yarn test src/app/migrations.test.ts
 *   yarn test --testPathPattern=src/app/migrations.test.ts
 */
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { runJestCli } from '../../../config/jest-presets/jest/run-jest.mjs'

const mobileRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const MOBILE_HEAP = 8912

const RN_JEST_FIXED = ['--config', 'jest.config.cjs', '--passWithNoTests', '--forceExit']
const NODE_JEST_FIXED = ['--config', 'jest.config.node.cjs', '--passWithNoTests', '--forceExit']

function runMobileJest(fixedArgs, userArgs) {
  return runJestCli([...fixedArgs, ...userArgs], {
    packageRoot: mobileRoot,
    maxOldSpaceSize: MOBILE_HEAP,
  })
}

function argTargetsNodeJest(args) {
  for (let i = 0; i < args.length; i++) {
    const a = args[i]
    if (/\.node\.test\.(ts|tsx)$/.test(a)) {
      return true
    }
    if (a.startsWith('--testPathPattern=') && a.includes('node.test')) {
      return true
    }
    if (a === '--testPathPattern' && args[i + 1]?.includes('node.test')) {
      return true
    }
  }
  return false
}

function runYarnWorkspaceTest(workspace, testArgs) {
  return spawnSync('yarn', ['workspace', workspace, 'test', ...testArgs], {
    cwd: mobileRoot,
    stdio: 'inherit',
    shell: true,
  })
}

const userArgs = process.argv.slice(2)

if (userArgs.length > 0) {
  const useNode = argTargetsNodeJest(userArgs)
  const result = useNode
    ? runMobileJest(NODE_JEST_FIXED, userArgs)
    : runMobileJest(RN_JEST_FIXED, userArgs)
  process.exit(result.status === null ? 1 : result.status)
}

const fullSuiteSteps = [
  () => runMobileJest(RN_JEST_FIXED, []),
  () => runMobileJest(NODE_JEST_FIXED, []),
  () => runYarnWorkspaceTest('uniswap', ['ContextMenuContent.native.test.tsx', '--forceExit']),
  () => runYarnWorkspaceTest('uniswap', ['PillMultiToggle.test.tsx', '--forceExit']),
  () => runYarnWorkspaceTest('ui', ['oneOffColors.test.ts', '--forceExit']),
  () => runYarnWorkspaceTest('ui', ['layoutAnimation.native.test.ts', '--forceExit']),
  () => runYarnWorkspaceTest('ui', ['staggerSpring200.test.ts', '--forceExit']),
]

for (const step of fullSuiteSteps) {
  const result = step()
  if (result.status !== 0) {
    process.exit(result.status === null ? 1 : result.status)
  }
}
