#!/usr/bin/env node
/**
 * Playwright E2E ExploreStats warmup worker (isolated process).
 * Mode (PLAYWRIGHT_EXPLORE_WARMUP_MODE): fixtures | compute | auto.
 * - fixtures: verify connect-rest-fixtures only (fast).
 * - compute: cold getExploreStats → cache + fixture write (isolated from HTTP event loop).
 * - auto: fixtures when complete, else cold compute (production closed loop).
 */
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const backendRoot = path.resolve(__dirname, '..')
const repoRoot = path.resolve(backendRoot, '..')

function resolveTsxCli() {
  const searchRoots = [backendRoot, repoRoot]
  for (const root of searchRoots) {
    const scriptPath = path.join(root, 'node_modules', 'tsx', 'dist', 'cli.mjs')
    if (fs.existsSync(scriptPath)) {
      return scriptPath
    }
  }
  throw new Error('[playwrightExploreStatsWarmupWorker] Could not resolve tsx/dist/cli.mjs')
}

process.chdir(backendRoot)

const childEnv = {
  ...process.env,
  UNISWAP_MONOREPO_ROOT: repoRoot,
  PLAYWRIGHT_E2E: '1',
  CONNECT_RPC_USE_GENERATED_FIXTURES_EXPLORE: '1',
}

const result = spawnSync(
  process.execPath,
  [
    resolveTsxCli(),
    path.join(backendRoot, 'src/services/playwrightExploreWarmup/runWorkerEntry.ts'),
  ],
  {
    cwd: backendRoot,
    env: childEnv,
    stdio: 'inherit',
    windowsHide: true,
  },
)

process.exit(result.status ?? 1)
