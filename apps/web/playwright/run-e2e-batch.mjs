#!/usr/bin/env node
/**
 * Run one Playwright E2E batch (or all default closed-loop batches).
 *
 *   node playwright/run-e2e-batch.mjs redirects
 *   node playwright/run-e2e-batch.mjs --all-default
 *   node playwright/run-e2e-batch.mjs --list
 *
 * Sets PLAYWRIGHT_RUN_TYPE=<batch-id> so diaries land in
 * `.tmp/playwright/<batch-id>/<timestamp>/`.
 *
 * Warm stack: prefer Terminal 1 `playwright:e2e:stack:start` then this script with
 * PLAYWRIGHT_REUSE_SERVERS=1 (or yarn playwright:test:batch:* which probes via run-playwright-local when --reuse).
 */
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { ensurePlaywrightLoopbackBypassesProxy } from './e2e-local-proxy-bypass.mjs'

ensurePlaywrightLoopbackBypassesProxy()

const require = createRequire(import.meta.url)
const {
  getE2eBatch,
  listDefaultClosedLoopBatchIds,
  listE2eBatches,
} = require('./e2e-batches.cjs')

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const webAppRoot = path.resolve(__dirname, '..')
const withModuleAliases = path.join(__dirname, 'with-module-aliases.cjs')

function printHelp() {
  const batches = listE2eBatches()
  console.log(`Usage:
  node playwright/run-e2e-batch.mjs <batch-id> [--reuse] [-- workers Playwright args…]
  node playwright/run-e2e-batch.mjs --all-default [--reuse]
  node playwright/run-e2e-batch.mjs --list

Batches:`)
  for (const batch of batches) {
    const flags = [
      batch.defaultClosedLoop ? 'default' : null,
      batch.special ? 'special' : null,
    ]
      .filter(Boolean)
      .join(',')
    console.log(`  - ${batch.id.padEnd(18)} ${batch.title}${flags ? ` [${flags}]` : ''}`)
    console.log(`      specs (${batch.specs.length}): ${batch.specs.join(' ')}`)
  }
}

function parseArgs(argv) {
  const out = {
    batchId: null,
    allDefault: false,
    list: false,
    reuse: false,
    playwrightArgs: [],
  }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--help' || arg === '-h') {
      printHelp()
      process.exit(0)
    }
    if (arg === '--list') {
      out.list = true
      continue
    }
    if (arg === '--all-default') {
      out.allDefault = true
      continue
    }
    if (arg === '--reuse') {
      out.reuse = true
      continue
    }
    if (arg === '--') {
      out.playwrightArgs.push(...argv.slice(i + 1))
      break
    }
    if (arg.startsWith('-')) {
      out.playwrightArgs.push(arg)
      continue
    }
    if (!out.batchId) {
      out.batchId = arg
      continue
    }
    out.playwrightArgs.push(arg)
  }
  return out
}

/**
 * @param {string} batchId
 * @param {{ reuse: boolean, playwrightArgs: string[] }} options
 * @returns {number}
 */
function runBatch(batchId, options) {
  const batch = getE2eBatch(batchId)
  if (!batch) {
    console.error(`[run-e2e-batch] Unknown batch "${batchId}". Use --list.`)
    return 1
  }
  for (const spec of batch.specs) {
    const abs = path.join(webAppRoot, spec)
    if (!fs.existsSync(abs)) {
      console.error(`[run-e2e-batch] Missing spec file: ${spec}`)
      return 1
    }
  }

  const env = {
    ...process.env,
    PLAYWRIGHT_RUN_TYPE: batch.id,
  }
  if (batch.id === 'production-smoke') {
    env.PLAYWRIGHT_PRODUCTION_BUILD = '1'
  }
  if (batch.id === 'uniswapx-live-fill') {
    // Gated spec reads this; backend cosigner/fill already on via start-backend-e2e.
    env.UNISWAPX_E2E_LIVE_FILL = '1'
  }
  if (options.reuse) {
    env.PLAYWRIGHT_REUSE_SERVERS = '1'
    env.PLAYWRIGHT_SKIP_E2E_STACK_CLEANUP = '1'
    env.PLAYWRIGHT_SKIP_ANVIL = '1'
    env.PLAYWRIGHT_SKIP_BACKEND = '1'
    env.PLAYWRIGHT_SKIP_WEB_SERVER = '1'
    const monorepoRoot = path.resolve(webAppRoot, '..', '..')
    const runDiaryPathUtil = require(path.join(monorepoRoot, 'packages/utilities/src/e2e/runDiaryPath.cjs'))
    const warmDiary = runDiaryPathUtil.resolveWarmStackPlaywrightRunDir(env, monorepoRoot)
    if (!warmDiary) {
      console.error(
        '[run-e2e-batch] --reuse requires stack run diary (PLAYWRIGHT_RUN_DIR / .current-run-dir). ' +
          'Start `yarn playwright:e2e:stack` first — refuse to create a second diary.',
      )
      return 1
    }
    if (warmDiary.ignoredStaleEnv) {
      console.warn(
        '[run-e2e-batch] Ignoring stale PLAYWRIGHT_RUN_DIR (%s); using stack pointer %s',
        warmDiary.ignoredStaleEnv,
        warmDiary.runDir,
      )
    }
    env.PLAYWRIGHT_RUN_DIR = warmDiary.runDir
  }

  const args = [
    withModuleAliases,
    'test',
    '--workers=1',
    ...options.playwrightArgs,
    ...batch.specs,
  ]

  const diaryLabel = options.reuse
    ? env.PLAYWRIGHT_RUN_DIR
    : `.tmp/playwright/${batch.id}/`
  console.log(`[run-e2e-batch] batch=${batch.id} diary=${diaryLabel} … specs=${batch.specs.length}`)
  const result = spawnSync(process.execPath, args, {
    cwd: webAppRoot,
    env,
    stdio: 'inherit',
    windowsHide: true,
  })
  return result.status ?? 1
}

function main() {
  const parsed = parseArgs(process.argv.slice(2))
  if (parsed.list) {
    printHelp()
    process.exit(0)
  }

  if (parsed.allDefault) {
    const ids = listDefaultClosedLoopBatchIds()
    let failed = 0
    for (const id of ids) {
      const code = runBatch(id, parsed)
      if (code !== 0) {
        failed += 1
        console.error(`[run-e2e-batch] batch ${id} failed with exit ${code}`)
        if (process.env.PLAYWRIGHT_BATCHES_CONTINUE !== '1') {
          process.exit(code)
        }
      }
    }
    process.exit(failed === 0 ? 0 : 1)
  }

  if (!parsed.batchId) {
    printHelp()
    process.exit(1)
  }

  process.exit(runBatch(parsed.batchId, parsed))
}

main()