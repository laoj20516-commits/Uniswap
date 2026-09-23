/**
 * Playwright-side wrapper for Universal Search live-backend pre-flight gate.
 * Runs after webServer stack is up (globalSetup runs before webServer — do not call from there).
 */
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { resolveNodePackageScript } from './e2e-process-utils.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const monorepoRoot = path.resolve(__dirname, '../../..')
const gateScript = path.join(monorepoRoot, 'backend/scripts/gate-universal-search-live.ts')

/** @returns {void} */
export function runUniversalSearchLiveBackendGate() {
  const { command, args: tsxArgs } = resolveNodePackageScript(monorepoRoot, 'tsx', 'dist/cli.mjs')
  const result = spawnSync(command, [...tsxArgs, gateScript], {
    cwd: monorepoRoot,
    env: process.env,
    stdio: 'inherit',
    shell: false,
    windowsHide: true,
  })
  if (result.status !== 0) {
    throw new Error('[gate-universal-search-live] backend gate failed')
  }
}

const isDirectExecution = process.argv[1]?.includes('gate-universal-search-live.mjs')

if (isDirectExecution) {
  try {
    runUniversalSearchLiveBackendGate()
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    process.exit(1)
  }
}
