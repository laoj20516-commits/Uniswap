'use strict'

/**
 * Shared Playwright E2E reuse / cleanup policy (CJS — safe from with-module-aliases.cjs).
 * ESM consumers import via resolve-e2e-urls.mjs re-exports.
 */

/** @param {string | undefined} raw */
function isTruthyEnv(raw) {
  return raw === '1' || raw === 'true'
}

/** @param {string | undefined} raw */
function isFalseEnv(raw) {
  return raw === '0' || raw === 'false'
}

/**
 * Local default reuses Anvil / backend / frontend when probes pass (Cypress parity).
 * CI cold-starts unless PLAYWRIGHT_REUSE_SERVERS=1. Opt out locally: PLAYWRIGHT_REUSE_SERVERS=0.
 * @returns {boolean}
 */
function shouldReusePlaywrightE2eServers() {
  if (isFalseEnv(process.env.PLAYWRIGHT_REUSE_SERVERS)) {
    return false
  }
  if (isTruthyEnv(process.env.PLAYWRIGHT_REUSE_SERVERS)) {
    return true
  }
  return process.env.CI !== 'true'
}

/**
 * Pre-run port cleanup kills warm manual stacks before Playwright can reuse them.
 * Skip when reusing servers locally; force with PLAYWRIGHT_FORCE_E2E_STACK_CLEANUP=1.
 * @returns {boolean}
 */
function shouldSkipPlaywrightE2eStackCleanup() {
  if (isTruthyEnv(process.env.PLAYWRIGHT_SKIP_E2E_STACK_CLEANUP)) {
    return true
  }
  if (isTruthyEnv(process.env.PLAYWRIGHT_FORCE_E2E_STACK_CLEANUP)) {
    return false
  }
  if (isTruthyEnv(process.env.PLAYWRIGHT_REUSE_SERVERS)) {
    return true
  }
  const skipWebServer =
    isTruthyEnv(process.env.PLAYWRIGHT_SKIP_WEB_SERVER)
  const skipBackend = isTruthyEnv(process.env.PLAYWRIGHT_SKIP_BACKEND)
  if (skipWebServer && skipBackend) {
    return true
  }
  if (isFalseEnv(process.env.PLAYWRIGHT_REUSE_SERVERS)) {
    return false
  }
  if (process.env.CI === 'true') {
    return false
  }
  // Local reuse default: do not kill a warm `playwright:e2e:stack` before probes run.
  return shouldReusePlaywrightE2eServers()
}

/**
 * Official production parity frontend (`start-frontend-production-e2e.mjs` — CRA build + static serve).
 * Explicit opt-in only; setupProxy smoke keeps `PLAYWRIGHT_PRODUCTION_BUILD=0`.
 * @returns {boolean}
 */
function shouldUsePlaywrightProductionFrontend() {
  return isTruthyEnv(process.env.PLAYWRIGHT_PRODUCTION_BUILD)
}

module.exports = {
  shouldReusePlaywrightE2eServers,
  shouldSkipPlaywrightE2eStackCleanup,
  shouldUsePlaywrightProductionFrontend,
}
