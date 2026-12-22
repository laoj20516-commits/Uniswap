import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildProductionE2eEnv } from './production-e2e-build-env.mjs'

test('buildProductionE2eEnv bakes absolute backend URLs for static serve (no setupProxy)', () => {
  const env = buildProductionE2eEnv({
    BACKEND_PORT: '4000',
    ANVIL_PORT: '8545',
    REACT_APP_DOMAIN: 'http://localhost:3000',
  })
  assert.equal(env.REACT_APP_TRADING_API_URL_OVERRIDE, 'http://127.0.0.1:4000/api/trading')
  assert.equal(env.REACT_APP_GRAPHQL_URL_OVERRIDE, 'http://127.0.0.1:4000/v1/graphql')
  assert.equal(env.REACT_APP_STATSIG_PROXY_URL_OVERRIDE, 'http://127.0.0.1:4000/v1/statsig-proxy')
  assert.equal(env.REACT_APP_LOCAL_ANVIL_RPC_1, 'http://127.0.0.1:8545')
  assert.equal(env.REACT_APP_RPC_USE_BACKEND_PROXY, 'false')
})
