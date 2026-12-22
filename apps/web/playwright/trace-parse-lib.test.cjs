'use strict'

const { test } = require('node:test')
const assert = require('node:assert/strict')

test('trace parse lib', async () => {
  const {
    compareSnapshotTestIds,
    parseConsoleHits,
    parseDomSnapshotHits,
    parseNetworkHits,
    probeNamedSnapshot,
    probeSnapshotStrings,
    resolveDomPresetPattern,
    TRACE_DOM_PRESETS,
  } = await import('./trace-parse-lib.mjs')

  const consoleLines = [
    JSON.stringify({ type: 'console', time: 1, messageType: 'error', text: 'GraphQL SearchTokens failed' }),
    JSON.stringify({ type: 'console', time: 2, messageType: 'log', text: 'routine log' }),
  ]
  const consoleHits = parseConsoleHits(consoleLines)
  assert.equal(consoleHits.length, 1)
  assert.match(consoleHits[0].text, /GraphQL/)

  const networkLines = [
    JSON.stringify({
      snapshot: {
        _monotonicTime: 10,
        request: {
          url: 'http://localhost:3000/v1/graphql',
          method: 'POST',
          postData: JSON.stringify({
            operationName: 'SearchTokensWeb',
            variables: { searchQuery: 'uni', chains: [1] },
          }),
        },
        response: { status: 200, content: { size: 42 } },
      },
    }),
  ]
  const networkHits = parseNetworkHits(networkLines)
  assert.equal(networkHits.length, 1)
  assert.equal(networkHits[0].operation, 'SearchTokensWeb')
  assert.equal(networkHits[0].searchQuery, 'uni')

  const domLines = [
    JSON.stringify({
      type: 'frame-snapshot',
      snapshot: {
        snapshotName: 'after@call@130',
        html: '<div data-testid="searchbar-token-row-ETHEREUM-0xabc"></div>',
      },
    }),
  ]
  const domHits = parseDomSnapshotHits(domLines, { preset: 'search' })
  assert.equal(domHits.length, 1)
  assert.deepEqual(domHits[0].matchedTestIds, ['searchbar-token-row-ETHEREUM-0xabc'])

  const compareLines = [
    JSON.stringify({
      type: 'frame-snapshot',
      snapshot: {
        snapshotName: 'after@call@124',
        html: '<div data-testid="searchbar-token-row-A"></div>',
      },
    }),
    JSON.stringify({
      type: 'frame-snapshot',
      snapshot: {
        snapshotName: 'after@call@130',
        html: '<div data-testid="searchbar-token-row-B"></div>',
      },
    }),
  ]
  const compared = compareSnapshotTestIds(compareLines, 'after@call@124', 'after@call@130')
  assert.deepEqual(compared.left.testIds, ['searchbar-token-row-A'])
  assert.deepEqual(compared.right.testIds, ['searchbar-token-row-B'])

  assert.match('searchbar-token-row-X', resolveDomPresetPattern('search'))
  assert.doesNotMatch('unrelated-id', resolveDomPresetPattern('search'))
  for (const token of TRACE_DOM_PRESETS.search.testIdTokens) {
    assert.match(`prefix-${token}-suffix`, TRACE_DOM_PRESETS.search.testIdPattern)
  }
  for (const token of TRACE_DOM_PRESETS.wallet.testIdTokens) {
    assert.match(`prefix-${token}-suffix`, TRACE_DOM_PRESETS.wallet.testIdPattern)
  }
  for (const token of TRACE_DOM_PRESETS.swap.testIdTokens) {
    assert.match(`prefix-${token}-suffix`, TRACE_DOM_PRESETS.swap.testIdPattern)
  }

  const swapNetworkLines = [
    JSON.stringify({
      snapshot: {
        _monotonicTime: 11,
        request: {
          url: 'http://localhost:3000/api/trading/v1/swap',
          method: 'POST',
          postData: JSON.stringify({ simulateTransaction: false }),
        },
        response: { status: 200, content: { size: 120 } },
      },
    }),
    JSON.stringify({
      snapshot: {
        _monotonicTime: 12,
        request: {
          url: 'http://localhost:3000/api/rpc?chainId=1',
          method: 'POST',
          postData: JSON.stringify({ method: 'eth_sendTransaction', params: [] }),
        },
        response: { status: 200, content: { size: 80 } },
      },
    }),
  ]
  const swapNetworkHits = parseNetworkHits(swapNetworkLines, {
    urlPattern: /\/api\/trading\/|\/v1\/quote|\/v1\/swap|\/api\/rpc|graphql/i,
  })
  assert.equal(swapNetworkHits.length, 2)
  assert.equal(swapNetworkHits[0].kind, 'trading-api')
  assert.equal(swapNetworkHits[1].kind, 'wallet-rpc')
  assert.equal(swapNetworkHits[1].operation, 'eth_sendTransaction')

  const probeLines = [
    JSON.stringify({
      type: 'frame-snapshot',
      snapshot: { snapshotName: 'final', html: '<div>searchbar-dropdown</div>' },
    }),
  ]
  const probes = probeSnapshotStrings(probeLines, ['searchbar-dropdown', 'missing'])
  assert.equal(probes.snapshotName, 'final')
  assert.equal(probes.probes['searchbar-dropdown'], true)
  assert.equal(probes.probes.missing, false)

  const named = probeNamedSnapshot(
    [
      JSON.stringify({
        type: 'frame-snapshot',
        snapshot: {
          snapshotName: 'after@call@124',
          html: '<div data-testid="searchbar-dropdown"><span data-testid="searchbar-token-row-A"></span></div>',
        },
      }),
    ],
    'after@call@124',
  )
  assert.equal(named.found, true)
  assert.equal(named.probes['searchbar-dropdown'], true)
  assert.deepEqual(named.testIds, ['searchbar-dropdown', 'searchbar-token-row-A'])
})
