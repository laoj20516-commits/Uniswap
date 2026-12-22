/**
 * Shared E2E origin resolution for playwright.config.ts and playwright-global-setup.mjs.
 * Aligns with .env.defaults: REACT_APP_DOMAIN / DOMAIN on 127.0.0.1 + PORT.
 */
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const {
  shouldReusePlaywrightE2eServers,
  shouldSkipPlaywrightE2eStackCleanup,
  shouldUsePlaywrightProductionFrontend,
} = require('./playwright-e2e-reuse.cjs')

export { shouldReusePlaywrightE2eServers, shouldSkipPlaywrightE2eStackCleanup, shouldUsePlaywrightProductionFrontend }

/** Harness POST /api/v1/screen probe — must match backend `e2eHealthProbes.ts`. */
export const E2E_TRM_HEALTH_PROBE_ADDRESS = '0x0000000000000000000000000000000000000001'

/** @returns {number} */
export function resolvePlaywrightFrontendPort() {
  const raw = process.env.PLAYWRIGHT_WEB_PORT?.trim()
  if (raw) {
    const n = Number.parseInt(raw, 10)
    if (Number.isFinite(n) && n > 0 && n <= 65535) {
      return n
    }
  }
  const fromEnv = Number.parseInt(process.env.PORT || '3000', 10)
  if (Number.isFinite(fromEnv) && fromEnv > 0 && fromEnv <= 65535) {
    return fromEnv
  }
  return 3000
}

/**
 * @param {boolean} skipWebServer
 * @param {string} envBaseURL from REACT_APP_DOMAIN / DOMAIN (.env.defaults)
 * @returns {string}
 */
export function resolvePlaywrightFrontendBaseURL(skipWebServer, envBaseURL) {
  const port = resolvePlaywrightFrontendPort()
  // WebAuthn rpId must be a valid domain; Chromium rejects IP literals like 127.0.0.1 (see passkey E2E).
  const localhostOrigin = `http://localhost:${port}`
  if (!skipWebServer) {
    return localhostOrigin
  }
  // Manual dev server: honor PORT / PLAYWRIGHT_WEB_PORT; keep localhost (not 127.0.0.1) for WebAuthn parity.
  if (process.env.PLAYWRIGHT_WEB_PORT?.trim() || process.env.PORT?.trim()) {
    return localhostOrigin
  }
  try {
    const origin = new URL(envBaseURL).origin
    if (origin.includes('127.0.0.1')) {
      return localhostOrigin
    }
    return origin
  } catch {
    return localhostOrigin
  }
}

/** @returns {number} */
export function resolveBackendPort() {
  const raw = Number.parseInt(process.env.BACKEND_PORT || '4000', 10)
  return Number.isFinite(raw) && raw > 0 ? raw : 4000
}

/** @returns {string} */
export function resolveBackendHealthUrl() {
  return `http://127.0.0.1:${resolveBackendPort()}/health`
}

export { resolveAnvilE2eReadyUrl } from './anvil-e2e-ready-server.mjs'

/**
 * Frontend webServer readiness: webpack `/` can be 200 while setupProxy still hits ECONNREFUSED on :4000.
 * @param {string} baseURL Playwright browser origin (http://localhost:PORT)
 * @returns {string}
 */
export function resolvePlaywrightFrontendReadyUrl(baseURL) {
  if (shouldUsePlaywrightProductionFrontend()) {
    return `${String(baseURL || '').replace(/\/$/, '')}/`
  }
  return `${String(baseURL || '').replace(/\/$/, '')}/__dev/e2e-ready`
}

/** Production CRA inline build + serve in webServer (first cold compile on Windows). */
export const PLAYWRIGHT_E2E_PRODUCTION_FRONTEND_WEBSERVER_TIMEOUT_MS = 1_800_000
/** Pre-built `build/` + `serve` only — webServer should be ready in seconds. */
export const PLAYWRIGHT_E2E_PRODUCTION_SERVE_WEBSERVER_TIMEOUT_MS = 120_000
/** Dev server cold boot + warm/recompile wait (CI setupProxy smoke / explicit `playwright:test:cold`). */
export const PLAYWRIGHT_E2E_DEV_FRONTEND_WEBSERVER_TIMEOUT_MS = 600_000
export const PLAYWRIGHT_E2E_BACKEND_WEBSERVER_TIMEOUT_MS = 600_000
export const PLAYWRIGHT_E2E_ANVIL_WEBSERVER_TIMEOUT_MS = 300_000

/**
 * Fixed budgets per official frontend mode — not env-tunable (avoid timeout inflation workarounds).
 * Local default: warm dev stack via `run-playwright-local.mjs` (no webServer boot).
 * @returns {number}
 */
export function resolvePlaywrightWebServerFrontendTimeoutMs() {
  if (!shouldUsePlaywrightProductionFrontend()) {
    return PLAYWRIGHT_E2E_DEV_FRONTEND_WEBSERVER_TIMEOUT_MS
  }
  const reuseBuild =
    process.env.PLAYWRIGHT_REUSE_PRODUCTION_BUILD === '1' ||
    process.env.PLAYWRIGHT_REUSE_PRODUCTION_BUILD === 'true'
  return reuseBuild
    ? PLAYWRIGHT_E2E_PRODUCTION_SERVE_WEBSERVER_TIMEOUT_MS
    : PLAYWRIGHT_E2E_PRODUCTION_FRONTEND_WEBSERVER_TIMEOUT_MS
}

/** @returns {number} */
export function resolvePlaywrightWebServerBackendTimeoutMs() {
  return PLAYWRIGHT_E2E_BACKEND_WEBSERVER_TIMEOUT_MS
}

/** @returns {number} */
export function resolvePlaywrightWebServerAnvilTimeoutMs() {
  return PLAYWRIGHT_E2E_ANVIL_WEBSERVER_TIMEOUT_MS
}

/**
 * `wait-e2e-ready` budget for **warm / recompile** dev stack (same as dev webServer — 10 min).
 * First Tamagui cold boot can exceed this on Windows; authoritative signal is Terminal 1
 * `[Frontend] stack readiness OK`. Do not raise the default — keep stack warm between runs.
 * Explicit first-cold automation only: `PLAYWRIGHT_E2E_STACK_WAIT_READY_MS`.
 * @returns {number}
 */
export function resolvePlaywrightE2eStackWaitReadyMs() {
  const raw = process.env.PLAYWRIGHT_E2E_STACK_WAIT_READY_MS?.trim()
  if (raw) {
    const n = Number.parseInt(raw, 10)
    if (Number.isFinite(n) && n > 0) {
      return n
    }
  }
  return PLAYWRIGHT_E2E_DEV_FRONTEND_WEBSERVER_TIMEOUT_MS
}

/**
 * Per-attempt fetch abort for readiness probes.
 * Default matches `E2E_OFFICIAL_PREFLIGHT_ATTEMPT_TIMEOUT_MS` (e2e-ready ≤3×3s upstream + body).
 * Hard-coding 3s here aborted healthy slow `/__dev/e2e-ready` responses mid-handler.
 */
export const E2E_PROBE_HTTP_ATTEMPT_TIMEOUT_MS = 3 * 3000 + 2000

/**
 * @param {string} url
 * @param {number} [timeoutMs] overall poll budget
 * @param {number} [attemptTimeoutMs] per-fetch abort (capped by remaining budget)
 * @returns {Promise<boolean>}
 */
export async function probeHttpOk(
  url,
  timeoutMs = 5000,
  attemptTimeoutMs = E2E_PROBE_HTTP_ATTEMPT_TIMEOUT_MS,
) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const remaining = deadline - Date.now()
    if (remaining < 250) {
      break
    }
    const attemptMs = Math.min(remaining, attemptTimeoutMs)
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(attemptMs) })
      if (res.ok) {
        return true
      }
    } catch {
      // retry until deadline
    }
    await new Promise((r) => setTimeout(r, 400))
  }
  return false
}

/**
 * Loose reachability (legacy manual probes). Prefer {@link probeHttpOk} for stack readiness.
 * @param {string} url
 * @param {number} [timeoutMs]
 * @param {number} [attemptTimeoutMs]
 * @returns {Promise<boolean>}
 */
export async function probeHttpReachable(
  url,
  timeoutMs = 5000,
  attemptTimeoutMs = E2E_PROBE_HTTP_ATTEMPT_TIMEOUT_MS,
) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const remaining = deadline - Date.now()
    if (remaining < 250) {
      break
    }
    const attemptMs = Math.min(remaining, attemptTimeoutMs)
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(attemptMs) })
      if (res.ok || res.status < 500) {
        return true
      }
    } catch {
      // retry until deadline
    }
    await new Promise((r) => setTimeout(r, 400))
  }
  return false
}
