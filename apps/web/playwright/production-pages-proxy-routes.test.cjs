'use strict'

const { test } = require('node:test')
const assert = require('node:assert/strict')

test('shouldProxyPathnameToBackend matches Pages middleware routes', async () => {
  const routes = await import('./production-pages-proxy-routes.mjs')
  assert.equal(routes.shouldProxyPathnameToBackend('/api/trading/v1/quote'), true)
  assert.equal(routes.shouldProxyPathnameToBackend('/api/permit2/health'), true)
  assert.equal(routes.shouldProxyPathnameToBackend('/v1/graphql'), true)
  assert.equal(routes.shouldProxyPathnameToBackend('/v2/data.v1.DataApiService/GetStats'), true)
  assert.equal(routes.shouldProxyPathnameToBackend('/web/tokenlist.json'), true)
  assert.equal(routes.shouldProxyPathnameToBackend('/api/image/tokens/ethereum/0x0'), false)
  assert.equal(routes.shouldProxyPathnameToBackend('/api/config/diagnostics'), false)
  assert.equal(routes.shouldProxyPathnameToBackend('/swap'), false)

  const { createRequire } = require('node:module')
  const path = require('node:path')
  const requireFromHere = createRequire(__filename)
  const prefixesJson = requireFromHere(path.join(__dirname, '../src/shared-cloud/cloudFunctionApiPrefixes.json'))
  assert.deepEqual(prefixesJson.prefixes, ['/api/image/', '/api/config/'])
})

test('resolveBackendOrigin prefers BACKEND_ORIGIN', async () => {
  const routes = await import('./production-pages-proxy-routes.mjs')
  assert.equal(
    routes.resolveBackendOrigin({
      REACT_APP_BACKEND_BASE_URL: 'http://localhost:4000',
      BACKEND_ORIGIN: 'http://127.0.0.1:5000',
    }),
    'http://127.0.0.1:5000',
  )
})
