#!/usr/bin/env node
/**
 * Resolve newest failed Playwright trace.zip and run offline failure report.
 *
 * Usage:
 *   yarn workspace @uniswap/interface playwright:diagnose:trace-failure
 *   yarn workspace @uniswap/interface playwright:diagnose:trace-failure path/to/trace.zip
 */
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { findNewestTraceZip } from './trace-parse-utils.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const webAppRoot = path.resolve(__dirname, '..')
const parseFailureScript = path.join(__dirname, 'parse-trace-failure.mjs')

const explicit = process.argv[2]?.trim()
const traceZip =
  explicit ||
  findNewestTraceZip(path.join(webAppRoot, 'test-results')) ||
  findNewestTraceZip(process.env.PLAYWRIGHT_RUN_DIR?.trim() || '')

if (!traceZip) {
  console.error('[playwright/diagnose-trace-failure] No trace.zip found under test-results/ or PLAYWRIGHT_RUN_DIR.')
  console.error('Run a failing Playwright test with trace retained, or pass an explicit path.')
  process.exit(1)
}

console.log('[playwright/diagnose-trace-failure] Parsing', traceZip)
const result = spawnSync(process.execPath, [parseFailureScript, traceZip], {
  cwd: webAppRoot,
  stdio: 'inherit',
  windowsHide: true,
})
process.exit(result.status ?? 1)
