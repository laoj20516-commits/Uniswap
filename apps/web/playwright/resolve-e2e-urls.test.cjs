'use strict'

const { test, afterEach } = require('node:test')
const assert = require('node:assert/strict')

const KEYS = ['PLAYWRIGHT_PRODUCTION_BUILD', 'PLAYWRIGHT_E2E_STACK_WAIT_READY_MS', 'PLAYWRIGHT_REUSE_PRODUCTION_BUILD']

/** @type {NodeJS.ProcessEnv} */
const saved = {}

afterEach(() => {
  for (const key of KEYS) {
    if (saved[key] === undefined) {
      delete process.env[key]
    } else {
      process.env[key] = saved[key]
    }
  }
  delete require.cache[require.resolve('./playwright-e2e-reuse.cjs')]
  delete require.cache[require.resolve('./resolve-e2e-urls.mjs')]
})

/** @param {Record<string, string | undefined>} patch */
async function loadResolveE2eUrls(patch) {
  for (const key of KEYS) {
    saved[key] = process.env[key]
  }
  for (const key of KEYS) {
    delete process.env[key]
  }
  Object.assign(process.env, patch)
  delete require.cache[require.resolve('./playwright-e2e-reuse.cjs')]
  delete require.cache[require.resolve('./resolve-e2e-urls.mjs')]
  return import('./resolve-e2e-urls.mjs')
}

test('resolvePlaywrightWebServerFrontendTimeoutMs: production vs dev fixed budgets', async () => {
  const dev = await loadResolveE2eUrls({})
  assert.equal(dev.resolvePlaywrightWebServerFrontendTimeoutMs(), 600_000)
  assert.equal(dev.PLAYWRIGHT_E2E_DEV_FRONTEND_WEBSERVER_TIMEOUT_MS, 600_000)

  const production = await loadResolveE2eUrls({ PLAYWRIGHT_PRODUCTION_BUILD: '1' })
  assert.equal(production.resolvePlaywrightWebServerFrontendTimeoutMs(), 1_800_000)
  assert.equal(production.PLAYWRIGHT_E2E_PRODUCTION_FRONTEND_WEBSERVER_TIMEOUT_MS, 1_800_000)

  const productionServe = await loadResolveE2eUrls({
    PLAYWRIGHT_PRODUCTION_BUILD: '1',
    PLAYWRIGHT_REUSE_PRODUCTION_BUILD: '1',
  })
  assert.equal(
    productionServe.resolvePlaywrightWebServerFrontendTimeoutMs(),
    productionServe.PLAYWRIGHT_E2E_PRODUCTION_SERVE_WEBSERVER_TIMEOUT_MS,
  )
  assert.equal(productionServe.PLAYWRIGHT_E2E_PRODUCTION_SERVE_WEBSERVER_TIMEOUT_MS, 120_000)
})

test('resolvePlaywrightE2eStackWaitReadyMs: matches dev webServer budget', async () => {
  const dev = await loadResolveE2eUrls({})
  assert.equal(dev.resolvePlaywrightE2eStackWaitReadyMs(), dev.PLAYWRIGHT_E2E_DEV_FRONTEND_WEBSERVER_TIMEOUT_MS)

  const override = await loadResolveE2eUrls({ PLAYWRIGHT_E2E_STACK_WAIT_READY_MS: '900000' })
  assert.equal(override.resolvePlaywrightE2eStackWaitReadyMs(), 900_000)
})

test('resolvePlaywrightFrontendReadyUrl: production uses /, dev uses e2e-ready', async () => {
  const dev = await loadResolveE2eUrls({})
  assert.equal(dev.resolvePlaywrightFrontendReadyUrl('http://localhost:3000'), 'http://localhost:3000/__dev/e2e-ready')

  const production = await loadResolveE2eUrls({ PLAYWRIGHT_PRODUCTION_BUILD: '1' })
  assert.equal(production.resolvePlaywrightFrontendReadyUrl('http://localhost:3000'), 'http://localhost:3000/')
})

test('E2E_PROBE_HTTP_ATTEMPT_TIMEOUT_MS exceeds setupProxy e2e-ready upstream chain', async () => {
  const urls = await loadResolveE2eUrls({})
  const { DEV_E2E_READY_UPSTREAM_FETCH_TIMEOUT_MS } = require('../src/setupProxy.utils.js')
  assert.equal(DEV_E2E_READY_UPSTREAM_FETCH_TIMEOUT_MS, 3000)
  assert.ok(urls.E2E_PROBE_HTTP_ATTEMPT_TIMEOUT_MS > 3 * DEV_E2E_READY_UPSTREAM_FETCH_TIMEOUT_MS)
})
