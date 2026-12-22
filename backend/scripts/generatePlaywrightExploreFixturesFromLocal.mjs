#!/usr/bin/env node
/**
 * Generate Playwright ExploreStats fixtures from local backend (chains 1/10/42161/ALL_NETWORKS).
 * Skips existing files unless PLAYWRIGHT_EXPLORE_FIXTURE_FORCE=1.
 */
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const backendRoot = path.resolve(__dirname, '..')

function resolveTsxCli() {
  const searchRoots = [
    backendRoot,
    path.join(backendRoot, '..'),
    path.join(backendRoot, '..', '..'),
  ]
  for (const root of searchRoots) {
    const scriptPath = path.join(root, 'node_modules', 'tsx', 'dist', 'cli.mjs')
    if (fs.existsSync(scriptPath)) {
      return scriptPath
    }
  }
  throw new Error('[generatePlaywrightExploreFixturesFromLocal] Could not resolve tsx/dist/cli.mjs')
}

const result = spawnSync(
  process.execPath,
  [
    resolveTsxCli(),
    path.join(backendRoot, 'src/services/playwrightExploreWarmup/generateLocalFixtures.ts'),
  ],
  {
    cwd: backendRoot,
    env: process.env,
    stdio: 'inherit',
    windowsHide: true,
  },
)

process.exit(result.status ?? 1)
