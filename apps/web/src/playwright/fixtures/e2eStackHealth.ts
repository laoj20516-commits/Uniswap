import { expect, type Page } from '@playwright/test'
import {
  E2E_DEV_STACK_RECOMPILE_TIMEOUT_MS,
  E2E_STACK_READY_PROBE_TIMEOUT_MS,
} from 'playwright/fixtures/e2eTimeouts'

function resolveE2eReadyPath(): string {
  const productionBuild =
    process.env.PLAYWRIGHT_PRODUCTION_BUILD === '1' || process.env.PLAYWRIGHT_PRODUCTION_BUILD === 'true'
  return productionBuild ? '/' : '/__dev/e2e-ready'
}

type E2eReadyProbe = {
  status: number | null
  bodyText: string
  /** Parsed JSON when available */
  body: Record<string, unknown> | null
}

async function fetchE2eReadyProbe(page: Page, readyPath: string): Promise<E2eReadyProbe> {
  try {
    // Bound each probe: webpack mid-recompile can park unbounded `page.request.get` until the
    // soft test timeout, while failure diagnostics (5s probe) still see e2e-ready 200 + about:blank.
    const response = await page.request.get(readyPath, { timeout: E2E_STACK_READY_PROBE_TIMEOUT_MS })
    const bodyText = await response.text()
    let body: Record<string, unknown> | null = null
    try {
      body = JSON.parse(bodyText) as Record<string, unknown>
    } catch {
      body = null
    }
    return { status: response.status(), bodyText, body }
  } catch {
    // Webpack dev server may reset idle connections mid-recompile (ECONNRESET) or exceed probe budget.
    return { status: null, bodyText: '', body: null }
  }
}

function readyStatusLabel(probe: E2eReadyProbe): string {
  if (probe.status === null) {
    return 'connection_reset'
  }
  if (probe.body && typeof probe.body.status === 'string') {
    return probe.body.status
  }
  return `http_${probe.status}`
}

/** Hard failure: sustained backend down or Anvil fork-state conformance broken — abort batch. */
function isFatalE2eReadyFailure(probe: E2eReadyProbe): boolean {
  const label = readyStatusLabel(probe)
  // Abort/timeout while probing backend is transient (recompile / GC / brief stall) — poll first.
  if (label === 'backend_unreachable' && /abort|timeout/i.test(probe.bodyText)) {
    return false
  }
  return (
    label === 'backend_not_ready' ||
    label === 'backend_unreachable' ||
    // Explicit prune/historical-state failure from Anvil /ready JSON — not a fetch abort.
    label === 'anvil_fork_state_not_ready'
  )
}

/** Transient: webpack recompile / connection reset / brief Anvil /ready abort — poll. */
function isTransientE2eReadyFailure(probe: E2eReadyProbe): boolean {
  if (probe.status === null) {
    return true
  }
  const label = readyStatusLabel(probe)
  return (
    label === 'webpack_not_ready' ||
    label === 'webpack_deep_route_not_ready' ||
    label === 'explore_warmup_pending' ||
    label === 'anvil_unreachable' ||
    label === 'anvil_not_ready' ||
    (label === 'backend_unreachable' && /abort|timeout/i.test(probe.bodyText))
  )
}

function formatE2eReadyFailure(readyPath: string, probe: E2eReadyProbe): string {
  return `E2E stack not ready (GET ${readyPath} → ${probe.status ?? 'reset'} / ${readyStatusLabel(probe)}): ${probe.bodyText}`
}

/** Poll until backend + webpack report ready (avoids flake after prior spec triggered recompile). */
export async function waitForPlaywrightE2eStackReady(page: Page, timeoutMs: number): Promise<void> {
  const readyPath = resolveE2eReadyPath()
  await expect
    .poll(async () => {
      const probe = await fetchE2eReadyProbe(page, readyPath)
      if (probe.status === 200) {
        return 200
      }
      if (isFatalE2eReadyFailure(probe)) {
        throw new Error(formatE2eReadyFailure(readyPath, probe))
      }
      return probe.status
    }, { timeout: timeoutMs })
    .toBe(200)
}

export function resolvePlaywrightE2eReadyPath(): string {
  return resolveE2eReadyPath()
}

/**
 * Fail fast when the Playwright backend (:4000) wedged or Anvil fork-state is broken.
 * Transient `webpack_not_ready` / connection resets poll with the recompile lifecycle budget.
 * Uses setupProxy `/__dev/e2e-ready` (backend /health + explore + webpack + Anvil /ready).
 */
export async function assertPlaywrightE2eStackReady(page: Page): Promise<void> {
  const readyPath = resolveE2eReadyPath()
  const first = await fetchE2eReadyProbe(page, readyPath)
  if (first.status === 200) {
    return
  }
  if (isFatalE2eReadyFailure(first)) {
    throw new Error(formatE2eReadyFailure(readyPath, first))
  }
  if (isTransientE2eReadyFailure(first) || first.status !== 200) {
    await waitForPlaywrightE2eStackReady(page, E2E_DEV_STACK_RECOMPILE_TIMEOUT_MS)
    return
  }
  throw new Error(formatE2eReadyFailure(readyPath, first))
}
