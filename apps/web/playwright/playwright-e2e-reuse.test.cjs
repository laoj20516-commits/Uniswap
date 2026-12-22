'use strict'

const { test, afterEach } = require('node:test')
const assert = require('node:assert/strict')

const REUSE_KEYS = [
  'CI',
  'PLAYWRIGHT_REUSE_SERVERS',
  'PLAYWRIGHT_SKIP_E2E_STACK_CLEANUP',
  'PLAYWRIGHT_FORCE_E2E_STACK_CLEANUP',
  'PLAYWRIGHT_SKIP_WEB_SERVER',
  'PLAYWRIGHT_SKIP_BACKEND',
  'PLAYWRIGHT_PRODUCTION_BUILD',
]

/** @type {NodeJS.ProcessEnv} */
const saved = {}

afterEach(() => {
  for (const key of REUSE_KEYS) {
    if (saved[key] === undefined) {
      delete process.env[key]
    } else {
      process.env[key] = saved[key]
    }
  }
  delete require.cache[require.resolve('./playwright-e2e-reuse.cjs')]
})

/** @param {Record<string, string | undefined>} patch */
function loadWithEnv(patch) {
  for (const key of REUSE_KEYS) {
    saved[key] = process.env[key]
  }
  for (const key of REUSE_KEYS) {
    delete process.env[key]
  }
  Object.assign(process.env, patch)
  delete require.cache[require.resolve('./playwright-e2e-reuse.cjs')]
  return require('./playwright-e2e-reuse.cjs')
}

test('shouldReusePlaywrightE2eServers: local default true, CI false', () => {
  const local = loadWithEnv({})
  assert.equal(local.shouldReusePlaywrightE2eServers(), true)

  const ci = loadWithEnv({ CI: 'true' })
  assert.equal(ci.shouldReusePlaywrightE2eServers(), false)

  const explicitCold = loadWithEnv({ PLAYWRIGHT_REUSE_SERVERS: '0' })
  assert.equal(explicitCold.shouldReusePlaywrightE2eServers(), false)

  const explicitWarm = loadWithEnv({ CI: 'true', PLAYWRIGHT_REUSE_SERVERS: '1' })
  assert.equal(explicitWarm.shouldReusePlaywrightE2eServers(), true)
})

test('shouldSkipPlaywrightE2eStackCleanup: local reuse skips, CI and cold run cleanup', () => {
  const local = loadWithEnv({})
  assert.equal(local.shouldSkipPlaywrightE2eStackCleanup(), true)

  const ci = loadWithEnv({ CI: 'true' })
  assert.equal(ci.shouldSkipPlaywrightE2eStackCleanup(), false)

  const cold = loadWithEnv({ PLAYWRIGHT_REUSE_SERVERS: '0' })
  assert.equal(cold.shouldSkipPlaywrightE2eStackCleanup(), false)

  const forced = loadWithEnv({ PLAYWRIGHT_FORCE_E2E_STACK_CLEANUP: '1' })
  assert.equal(forced.shouldSkipPlaywrightE2eStackCleanup(), false)
})

test('shouldUsePlaywrightProductionFrontend: explicit opt-in only', () => {
  const local = loadWithEnv({})
  assert.equal(local.shouldUsePlaywrightProductionFrontend(), false)

  const ci = loadWithEnv({ CI: 'true' })
  assert.equal(ci.shouldUsePlaywrightProductionFrontend(), false)

  const production = loadWithEnv({ PLAYWRIGHT_PRODUCTION_BUILD: '1' })
  assert.equal(production.shouldUsePlaywrightProductionFrontend(), true)
})
