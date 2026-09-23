#!/usr/bin/env node
/**
 * Verify warm dev E2E stack before `playwright:test` (same probe as run-playwright-local.mjs).
 */
import { ensurePlaywrightLoopbackBypassesProxy } from './e2e-local-proxy-bypass.mjs'
import {
  E2E_OFFICIAL_PREFLIGHT_PROBE_MS,
  printOfficialAnvilRpcParityFailure,
  printOfficialWarmStackNotReady,
} from './e2e-official-stack-flow.mjs'
import { probeAnvilRpcParity } from './probe-anvil-rpc-parity.mjs'
import {
  probeHttpOk,
  resolvePlaywrightFrontendBaseURL,
  resolvePlaywrightFrontendReadyUrl,
  resolvePlaywrightFrontendPort,
} from './resolve-e2e-urls.mjs'

ensurePlaywrightLoopbackBypassesProxy()

const envBaseURL = (
  process.env.REACT_APP_DOMAIN ||
  process.env.DOMAIN ||
  `http://localhost:${resolvePlaywrightFrontendPort()}`
).replace(/\/$/, '')
const baseURL = resolvePlaywrightFrontendBaseURL(false, envBaseURL)
const readyUrl = resolvePlaywrightFrontendReadyUrl(baseURL)

const stackReady = await probeHttpOk(readyUrl, E2E_OFFICIAL_PREFLIGHT_PROBE_MS)

if (!stackReady) {
  printOfficialWarmStackNotReady(readyUrl)
  process.exit(1)
}

const rpcParity = await probeAnvilRpcParity({ timeoutMs: E2E_OFFICIAL_PREFLIGHT_PROBE_MS })
if (!rpcParity.ok) {
  printOfficialAnvilRpcParityFailure(rpcParity)
  process.exit(1)
}

console.log('[playwright/preflight-e2e-stack] Ready: %s (Anvil RPC parity OK)', readyUrl)
