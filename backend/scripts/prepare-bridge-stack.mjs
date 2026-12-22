#!/usr/bin/env node
/**
 * Prepare local data required for cross-chain bridge quotes (bridgeInfo + token prices).
 *
 * 1. Merge apps/web/public/web → backend/src/web (if source exists)
 * 2. Build chainified tokenlist.json (extensions.bridgeInfo for L1↔L2 address resolution)
 *
 * Usage (repo root or backend/):
 *   yarn workspace backend prepare:bridge
 */

import { spawnSync } from 'child_process'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const backendRoot = path.resolve(__dirname, '..')
const repoRoot = path.resolve(backendRoot, '..')
const publicWeb = path.join(repoRoot, 'apps', 'web', 'public', 'web')
const backendWeb = path.join(backendRoot, 'src', 'web')

function log(msg) {
  console.log(`[prepare:bridge] ${msg}`)
}

function runYarn(script, cwd = backendRoot) {
  const result = spawnSync('yarn', [script], {
    cwd,
    stdio: 'inherit',
    shell: true,
    env: process.env,
  })
  if (result.status !== 0) {
    process.exit(result.status ?? 1)
  }
}

if (fs.existsSync(publicWeb)) {
  log('Syncing apps/web/public/web → backend/src/web …')
  runYarn('sync:public-web-to-backend-web')
} else {
  log(
    `Skip sync: ${publicWeb} not found. Run apps/web asset sync or copy public/web before bridge quotes.`,
  )
}

if (!fs.existsSync(backendWeb)) {
  fs.mkdirSync(backendWeb, { recursive: true })
  log(
    `Created empty ${backendWeb} (add unifiedDataSource.json / localTokens for local USD fallback).`,
  )
}

log('Building chainified tokenlist (bridgeInfo) …')
runYarn('build:tokenlist')

const acrossContractsRoot = path.join(repoRoot, 'packages', 'across-contracts')
if (fs.existsSync(path.join(acrossContractsRoot, 'scripts', 'sync-deployed-spoke-pools.mjs'))) {
  log('Syncing Across SpokePool deployments …')
  runYarn('sync:addresses', acrossContractsRoot)
  runYarn('build', acrossContractsRoot)
} else {
  log('Skip Across sync: packages/across-contracts not found.')
}

log(
  'Done. Set ACROSS_ENABLED=true, ACROSS_API_KEY, ACROSS_INTEGRATOR_ID in .env and restart backend.',
)
