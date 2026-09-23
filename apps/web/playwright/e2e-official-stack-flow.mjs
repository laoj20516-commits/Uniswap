/**
 * Official Playwright E2E local stack workflow — single source for CLI messages.
 * Timeouts live in `resolve-e2e-urls.mjs` (dev 10m warm/recompile; production build 30m).
 */

import { formatAnvilRpcParityFailure } from './probe-anvil-rpc-parity.mjs'

/** Authoritative readiness suffix from `e2e-stack-readiness-reporter.mjs` — full line: `[Frontend] stack readiness OK`. */
export const E2E_OFFICIAL_STACK_READY_SIGNAL = 'stack readiness OK'

/** Full Terminal 1 line when Frontend probes pass. */
export const E2E_OFFICIAL_FRONTEND_READY_LINE = `[Frontend] ${E2E_OFFICIAL_STACK_READY_SIGNAL}`

/**
 * Warm-stack gate for `preflight` / `run-playwright-local` (not cold Tamagui boot).
 * Must exceed setupProxy `/__dev/e2e-ready` worst case (3×3s upstream fetches) plus a brief
 * webpack HMR `503(webpack_not_ready)` flap after Terminal 1 prints readiness OK.
 * Aligns with ConnectRPC short budget (`CONNECT_RPC_SEARCH_REQUEST_TIMEOUT_MS` = 30s).
 * Per-attempt abort: `E2E_PROBE_HTTP_ATTEMPT_TIMEOUT_MS` in `resolve-e2e-urls.mjs`.
 */
export const E2E_OFFICIAL_PREFLIGHT_PROBE_MS = 30_000

export const E2E_OFFICIAL_COMMANDS = {
  stack: 'yarn workspace @uniswap/interface playwright:e2e:stack',
  preflight: 'yarn workspace @uniswap/interface playwright:preflight:stack',
  test: 'yarn workspace @uniswap/interface playwright:test …',
  waitReadyOptional: 'yarn workspace @uniswap/interface playwright:e2e:stack:wait-ready',
  cold: 'yarn workspace @uniswap/interface playwright:test:cold',
  production: 'PLAYWRIGHT_PRODUCTION_BUILD=1',
}

/**
 * @param {NodeJS.WriteStream | { error: (...args: unknown[]) => void }} stream
 */
function writeError(stream, ...lines) {
  for (const line of lines) {
    stream.error(line)
  }
}

/**
 * Terminal 2: stack not reachable at `/__dev/e2e-ready`.
 * @param {string} readyUrl
 * @param {{ stream?: NodeJS.WriteStream | { error: (...args: unknown[]) => void } }} [options]
 */
export function printOfficialWarmStackNotReady(readyUrl, options = {}) {
  const stream = options.stream ?? console
  writeError(
    stream,
    '',
    `[playwright] No warm E2E dev stack at ${readyUrl}.`,
    '',
    'Official local path (do not inflate default timeouts):',
    `  Terminal 1: ${E2E_OFFICIAL_COMMANDS.stack}`,
    `            → wait for ${E2E_OFFICIAL_FRONTEND_READY_LINE}`,
    `  Terminal 2: ${E2E_OFFICIAL_COMMANDS.preflight}`,
    `            ${E2E_OFFICIAL_COMMANDS.test}`,
    '',
    `Optional (warm/recompile only, 10 min): ${E2E_OFFICIAL_COMMANDS.waitReadyOptional}`,
    '  First Tamagui cold boot may exceed 10 min — use Terminal 1 signal + preflight instead.',
    '',
    'Other official paths:',
    `  ${E2E_OFFICIAL_COMMANDS.cold}          — explicit dev cold boot (diagnostics only)`,
    `  ${E2E_OFFICIAL_COMMANDS.production}      — CI production parity (CRA build + wrangler)`,
    '',
  )
}

/**
 * `wait-e2e-ready` timed out (warm/recompile budget only).
 * @param {string} readyUrl
 * @param {number} timeoutMs
 * @param {{ stream?: NodeJS.WriteStream | { error: (...args: unknown[]) => void }; showOverrideHint?: boolean }} [options]
 */
export function printOfficialWaitReadyTimeout(readyUrl, timeoutMs, options = {}) {
  const stream = options.stream ?? console
  const showOverrideHint = options.showOverrideHint !== false
  writeError(
    stream,
    `[wait-e2e-ready] Timeout after ${timeoutMs}ms: ${readyUrl}`,
    '',
    'Official path (do not inflate the default timeout):',
    `  1. Keep Terminal 1 \`playwright:e2e:stack\` running until you see \`${E2E_OFFICIAL_FRONTEND_READY_LINE}\``,
    `  2. Then: ${E2E_OFFICIAL_COMMANDS.preflight}`,
    `  3. Then: ${E2E_OFFICIAL_COMMANDS.test}`,
    '',
    'First Tamagui cold compile may exceed 10 min. Re-runs with warm stack are ~seconds.',
    'CI / smoke without dev compile: PLAYWRIGHT_PRODUCTION_BUILD=1',
  )
  if (showOverrideHint) {
    writeError(stream, '', 'Explicit first-cold automation only: PLAYWRIGHT_E2E_STACK_WAIT_READY_MS=<ms>')
  }
}

/**
 * Terminal 2: backend /api/rpc serves live mainnet instead of Anvil fork.
 * @param {import('./probe-anvil-rpc-parity.mjs').probeAnvilRpcParity extends (...args: any) => Promise<infer R> ? R : never} result
 * @param {{ stream?: NodeJS.WriteStream | { error: (...args: unknown[]) => void } }} [options]
 */
export function printOfficialAnvilRpcParityFailure(result, options = {}) {
  const stream = options.stream ?? console
  writeError(stream, '', '[playwright] Anvil RPC parity check failed.', '', formatAnvilRpcParityFailure(result), '')
}

/** Recommended commands appended to failure diagnostics JSON. */
export function buildOfficialFailureDiagnoseCommands(traceZip) {
  const commands = [
    E2E_OFFICIAL_COMMANDS.preflight,
    E2E_OFFICIAL_COMMANDS.stack,
    'yarn workspace @uniswap/interface playwright:diagnose:stack',
    'yarn workspace @uniswap/interface playwright:diagnose:traces',
  ]
  if (traceZip) {
    commands.unshift(`yarn workspace @uniswap/interface playwright:diagnose:trace-failure "${traceZip}"`)
  } else {
    commands.unshift('yarn workspace @uniswap/interface playwright:diagnose:trace-failure')
  }
  return commands
}
