'use strict'

const { test } = require('node:test')
const assert = require('node:assert/strict')

test('buildProductionE2eEnv keeps same-origin relative API paths (Pages middleware parity)', async () => {
  const { buildProductionE2eEnv } = await import('./production-e2e-build-env.mjs')
  const env = buildProductionE2eEnv({
    BACKEND_PORT: '4000',
    ANVIL_PORT: '8545',
    PORT: '3000',
  })

  assert.equal(env.REACT_APP_BACKEND_BASE_URL, 'http://127.0.0.1:4000')
  assert.equal(env.BACKEND_ORIGIN, 'http://127.0.0.1:4000')
  assert.equal(env.REACT_APP_STATSIG_PROXY_URL_OVERRIDE, '/v1/statsig-proxy')
  assert.equal(env.REACT_APP_AMPLITUDE_PROXY_URL_OVERRIDE, '/v1/amplitude-proxy')
  assert.equal(env.AMPLITUDE_PROXY_URL_OVERRIDE, '/v1/amplitude-proxy')
  assert.equal(env.REACT_APP_TRADING_API_CLIENT_TIMEOUT_MS, '20000')
  assert.equal(env.REACT_APP_TRADING_API_URL_OVERRIDE, undefined)
  assert.equal(env.REACT_APP_GRAPHQL_URL_OVERRIDE, undefined)
  assert.equal(env.REACT_APP_PLAYWRIGHT_E2E, '1')
  assert.equal(env.REACT_APP_LOCAL_ANVIL_FORK, 'true')
  assert.equal(env.REACT_APP_LOCAL_ANVIL_RPC_1, 'http://127.0.0.1:8545')
  assert.equal(env.REACT_APP_RPC_USE_BACKEND_PROXY, 'false')
  assert.equal(env.NODE_ENV, 'production')
})
