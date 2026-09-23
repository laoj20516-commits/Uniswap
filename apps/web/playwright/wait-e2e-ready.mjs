#!/usr/bin/env node
/**
 * Poll `GET /__dev/e2e-ready` for **warm / recompile** dev stack (10 min default).
 *
 * Official first-cold boot: run `playwright:e2e:stack` in Terminal 1 and wait for
 * `[Frontend] stack readiness OK` (can exceed 10 min on Windows). Then use
 * `playwright:preflight:stack` or `playwright:test` in Terminal 2.
 *
 * Optional longer wait (diagnostics only): PLAYWRIGHT_E2E_STACK_WAIT_READY_MS
 */
import { ensurePlaywrightLoopbackBypassesProxy } from './e2e-local-proxy-bypass.mjs'
import { printOfficialWaitReadyTimeout } from './e2e-official-stack-flow.mjs'
import {
  probeHttpOk,
  resolvePlaywrightE2eStackWaitReadyMs,
  resolvePlaywrightFrontendBaseURL,
  resolvePlaywrightFrontendReadyUrl,
  resolvePlaywrightFrontendPort,
} from './resolve-e2e-urls.mjs'

ensurePlaywrightLoopbackBypassesProxy()

const timeoutMs = resolvePlaywrightE2eStackWaitReadyMs()
const port = resolvePlaywrightFrontendPort()
const baseURL = resolvePlaywrightFrontendBaseURL(
  false,
  (process.env.REACT_APP_DOMAIN || process.env.DOMAIN || `http://localhost:${port}`).replace(/\/$/, ''),
)
const readyUrl = resolvePlaywrightFrontendReadyUrl(baseURL)

console.log(`[wait-e2e-ready] Polling ${readyUrl} (timeout ${timeoutMs}ms — warm/recompile budget)`)
const ready = await probeHttpOk(readyUrl, timeoutMs)

if (!ready) {
  printOfficialWaitReadyTimeout(readyUrl, timeoutMs, {
    showOverrideHint: !process.env.PLAYWRIGHT_E2E_STACK_WAIT_READY_MS?.trim(),
  })
  process.exit(1)
}

console.log(`[wait-e2e-ready] Ready: ${readyUrl}`)
