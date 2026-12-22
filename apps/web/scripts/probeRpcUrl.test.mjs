import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  isFlakyPublicForkRpcUrl,
  isCuratedArchiveForkUrl,
  isAnvilRuntimeUnsafeForkUrl,
  isQuickNodeBaseForkUrl,
  isQuickNodeNetworkMismatchMessage,
  isAnvilTlsHandshakeEofMessage,
  excludeQuickNodeBaseNetworkMismatchUrls,
  reorderForkUrlsByProbe,
  probeRpcUrl,
} from './probeRpcUrl.mjs'

test('isFlakyPublicForkRpcUrl marks meowrpc and other public fallbacks', () => {
  assert.equal(isFlakyPublicForkRpcUrl('https://ethereum.meowrpc.com'), true)
  assert.equal(isFlakyPublicForkRpcUrl('https://gateway.tenderly.co/public/mainnet'), true)
  assert.equal(isFlakyPublicForkRpcUrl('https://ethereum-rpc.publicnode.com'), true)
  assert.equal(isFlakyPublicForkRpcUrl('https://ethereum-public.nodies.app'), true)
  assert.equal(isFlakyPublicForkRpcUrl('https://eth-mainnet.public.blastapi.io'), true)
  assert.equal(isFlakyPublicForkRpcUrl('https://rpc.ankr.com/eth'), true)
  assert.equal(isFlakyPublicForkRpcUrl('https://eth.drpc.org'), true)
  assert.equal(isFlakyPublicForkRpcUrl('https://ethereum.public.blockpi.network/v1/rpc/public'), true)
  assert.equal(isFlakyPublicForkRpcUrl('https://ethereum.publicnode.com'), true)
  assert.equal(isFlakyPublicForkRpcUrl('https://cloudflare-eth.com'), false)
})

test('isAnvilRuntimeUnsafeForkUrl rejects Tenderly public, blastapi, and gateway.fm (Anvil TLS eof)', () => {
  assert.equal(isAnvilRuntimeUnsafeForkUrl('https://gateway.tenderly.co/public/mainnet'), true)
  assert.equal(isAnvilRuntimeUnsafeForkUrl('https://eth-mainnet.public.blastapi.io'), true)
  assert.equal(isAnvilRuntimeUnsafeForkUrl('https://rpc.eth.gateway.fm'), true)
  assert.equal(isAnvilRuntimeUnsafeForkUrl('https://eth.llamarpc.com'), false)
  assert.equal(isAnvilRuntimeUnsafeForkUrl('https://cloudflare-eth.com'), false)
})

test('QuickNode Base Network mismatch helpers', () => {
  assert.equal(isQuickNodeBaseForkUrl('https://name.base-mainnet.quiknode.pro/token'), true)
  assert.equal(isQuickNodeBaseForkUrl('https://name.quiknode.pro/token'), false)
  assert.equal(isQuickNodeNetworkMismatchMessage('HTTP error 401 Network mismatch. ChainPrism'), true)
  assert.equal(isAnvilTlsHandshakeEofMessage('client error tls handshake eof'), true)
})

test('excludeQuickNodeBaseNetworkMismatchUrls drops 401 Network mismatch', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async (url) => {
    if (String(url).includes('base-mainnet.quiknode.pro')) {
      return {
        status: 401,
        text: async () => JSON.stringify({ error: 'Network mismatch. Consider adding the ChainPrism add-on' }),
      }
    }
    return { status: 200, text: async () => '{"jsonrpc":"2.0","result":"0x2105","id":1}' }
  }
  try {
    const urls = await excludeQuickNodeBaseNetworkMismatchUrls([
      'https://mainnet.base.org',
      'https://name.base-mainnet.quiknode.pro/token',
    ])
    assert.deepEqual(urls, ['https://mainnet.base.org'])
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('probeRpcUrl rejects Tenderly without calling fetch', async () => {
  const originalFetch = globalThis.fetch
  let called = false
  globalThis.fetch = async () => {
    called = true
    return { ok: true, json: async () => ({ result: '0x1' }) }
  }
  try {
    await expectProbeFalse('https://gateway.tenderly.co/public/mainnet')
    assert.equal(called, false)
  } finally {
    globalThis.fetch = originalFetch
  }
})

async function expectProbeFalse(url) {
  assert.equal(await probeRpcUrl(url, { expectedChainIdHex: '0x1', blockNumberHex: '0x1' }), false)
}

/** Respond to archive-state probes (getStorageAt + eth_call balanceOf) after code/balance. */
function archiveStateOkResponse(body) {
  if (body.method === 'eth_getStorageAt') {
    return { ok: true, json: async () => ({ result: '0x' + '0'.repeat(64) }) }
  }
  if (body.method === 'eth_call') {
    return { ok: true, json: async () => ({ result: '0x' + '0'.repeat(64) }) }
  }
  return null
}

test('probeRpcUrl requireForkBootstrap rejects historical-state getStorageAt', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async (_url, init) => {
    const body = JSON.parse(String(init?.body ?? '{}'))
    if (body.method === 'eth_chainId') {
      return { ok: true, json: async () => ({ result: '0x1' }) }
    }
    if (body.method === 'eth_getBlockByNumber') {
      return { ok: true, json: async () => ({ result: { number: '0x1' } }) }
    }
    if (body.method === 'eth_getBalance') {
      return { ok: true, json: async () => ({ result: '0x0' }) }
    }
    if (body.method === 'eth_getCode') {
      return { ok: true, json: async () => ({ result: '0x60806040' }) }
    }
    if (body.method === 'eth_getStorageAt') {
      return {
        ok: true,
        json: async () => ({
          error: { code: -32000, message: 'historical state 0x1 is not available' },
        }),
      }
    }
    return { ok: false, json: async () => ({}) }
  }
  try {
    assert.equal(
      await probeRpcUrl('https://cloudflare-eth.com', {
        expectedChainIdHex: '0x1',
        blockNumberHex: '0x1',
        requireForkBootstrap: true,
      }),
      false,
    )
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('isCuratedArchiveForkUrl matches E2E hand-curated archive hosts', () => {
  assert.equal(isCuratedArchiveForkUrl('https://cloudflare-eth.com'), true)
  assert.equal(isCuratedArchiveForkUrl('https://eth-mainnet.g.alchemy.com/v2/demo'), true)
  assert.equal(isCuratedArchiveForkUrl('https://1rpc.io/eth'), true)
  assert.equal(isCuratedArchiveForkUrl('https://rpc.eth.gateway.fm'), false)
  assert.equal(isCuratedArchiveForkUrl('https://ethereum-public.nodies.app'), false)
  // publicnode / blastapi: chainId OK but archive often 403 or pruned — must not skip balance probe
  assert.equal(isCuratedArchiveForkUrl('https://ethereum-rpc.publicnode.com'), false)
  assert.equal(isCuratedArchiveForkUrl('https://eth-mainnet.public.blastapi.io'), false)
})

test('reorderForkUrlsByProbe demotes publicnode when archive genesis balances fail', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async (url, init) => {
    const body = JSON.parse(String(init?.body ?? '{}'))
    const u = String(url)
    if (body.method === 'eth_chainId') {
      return { ok: true, json: async () => ({ result: '0x1' }) }
    }
    if (body.method === 'eth_getBlockByNumber') {
      return { ok: true, json: async () => ({ result: { number: '0x1784ca2' } }) }
    }
    if (body.method === 'eth_getBalance') {
      if (u.includes('publicnode')) {
        return {
          ok: true,
          json: async () => ({
            error: { code: -32602, message: 'Archive requests require a personal token' },
          }),
        }
      }
      return { ok: true, json: async () => ({ result: '0x0' }) }
    }
    if (body.method === 'eth_getCode') {
      return { ok: true, json: async () => ({ result: '0x60806040' }) }
    }
    const archive = archiveStateOkResponse(body)
    if (archive) {
      return archive
    }
    return { ok: false, json: async () => ({}) }
  }
  try {
    const ordered = await reorderForkUrlsByProbe(
      [
        'https://mainnet.infura.io/v3/abc',
        'https://ethereum-rpc.publicnode.com',
        'https://eth-mainnet.public.blastapi.io',
      ],
      {
        expectedChainIdHex: '0x1',
        blockNumberHex: '0x1784ca2',
        requireForkBootstrap: true,
        preserveFirstUrls: ['https://mainnet.infura.io/v3/abc'],
      },
    )
    assert.equal(ordered[0], 'https://mainnet.infura.io/v3/abc')
    // Both publicnode and blastapi are flaky; among flaky peers keep candidate input order.
    assert.equal(ordered[1], 'https://ethereum-rpc.publicnode.com')
    assert.equal(ordered.at(-1), 'https://eth-mainnet.public.blastapi.io')
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('reorderForkUrlsByProbe preserveCandidateOrder keeps list order among working URLs', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async (url, init) => {
    const body = JSON.parse(String(init?.body ?? '{}'))
    const u = String(url)
    const ok = u.includes('1rpc.io') || u.includes('cloudflare-eth.com')
    if (!ok) {
      return { ok: false, json: async () => ({}) }
    }
    if (body.method === 'eth_chainId') {
      return { ok: true, json: async () => ({ result: '0x1' }) }
    }
    if (body.method === 'eth_getBlockByNumber') {
      return { ok: true, json: async () => ({ result: { number: '0x1' } }) }
    }
    if (body.method === 'eth_getBalance') {
      return { ok: true, json: async () => ({ result: '0x0' }) }
    }
    if (body.method === 'eth_getCode') {
      return { ok: true, json: async () => ({ result: '0x60806040' }) }
    }
    const archive = archiveStateOkResponse(body)
    if (archive) {
      return archive
    }
    return { ok: false, json: async () => ({}) }
  }
  try {
    const ordered = await reorderForkUrlsByProbe(
      ['https://cloudflare-eth.com', 'https://1rpc.io/eth', 'https://eth.llamarpc.com'],
      { expectedChainIdHex: '0x1', blockNumberHex: '0x1', preserveCandidateOrder: true },
    )
    assert.equal(ordered[0], 'https://cloudflare-eth.com')
    assert.equal(ordered[1], 'https://1rpc.io/eth')
    // Non-working candidates stay after working ones (preserveCandidateOrder).
    assert.equal(ordered[2], 'https://eth.llamarpc.com')
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('reorderForkUrlsByProbe requireForkBootstrap demotes URLs that fail genesis balance probe', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async (url, init) => {
    const body = JSON.parse(String(init?.body ?? '{}'))
    const u = String(url)
    if (!u.includes('1rpc.io') && !u.includes('cloudflare-eth.com')) {
      return { ok: false, json: async () => ({}) }
    }
    if (body.method === 'eth_chainId') {
      return { ok: true, json: async () => ({ result: '0x1' }) }
    }
    if (body.method === 'eth_getBlockByNumber') {
      return { ok: true, json: async () => ({ result: { number: '0x1' } }) }
    }
    if (body.method === 'eth_getBalance') {
      if (u.includes('1rpc.io')) {
        return body.params?.[0] === '0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f'
          ? { ok: true, json: async () => ({ error: { code: -32603, message: 'state pruned' } }) }
          : { ok: true, json: async () => ({ result: '0x0' }) }
      }
      return { ok: true, json: async () => ({ result: '0x0' }) }
    }
    if (body.method === 'eth_getCode') {
      return { ok: true, json: async () => ({ result: '0x60806040' }) }
    }
    const archive = archiveStateOkResponse(body)
    if (archive) {
      return archive
    }
    return { ok: false, json: async () => ({}) }
  }
  try {
    const ordered = await reorderForkUrlsByProbe(
      ['https://1rpc.io/eth', 'https://cloudflare-eth.com'],
      {
        expectedChainIdHex: '0x1',
        blockNumberHex: '0x1784ca2',
        preserveCandidateOrder: true,
        requireForkBootstrap: true,
      },
    )
    assert.equal(ordered[0], 'https://cloudflare-eth.com')
    assert.equal(ordered[1], 'https://1rpc.io/eth')
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('reorderForkUrlsByProbe prefers stable preserved URLs over flaky preserved URLs', async () => {
  const originalFetch = globalThis.fetch
  const responses = new Map([
    ['https://1rpc.io/eth', true],
    ['https://ethereum-rpc.publicnode.com', true],
    ['https://cloudflare-eth.com', true],
  ])
  globalThis.fetch = async (url, init) => {
    const body = JSON.parse(String(init?.body ?? '{}'))
    const ok = responses.get(String(url)) ?? false
    if (!ok) {
      return { ok: false, json: async () => ({}) }
    }
    if (body.method === 'eth_chainId') {
      return { ok: true, json: async () => ({ result: '0x1' }) }
    }
    if (body.method === 'eth_getBlockByNumber') {
      return { ok: true, json: async () => ({ result: { number: '0x1' } }) }
    }
    if (body.method === 'eth_getBalance') {
      return { ok: true, json: async () => ({ result: '0x0' }) }
    }
    if (body.method === 'eth_getCode') {
      return { ok: true, json: async () => ({ result: '0x60806040' }) }
    }
    const archive = archiveStateOkResponse(body)
    if (archive) {
      return archive
    }
    return { ok: false, json: async () => ({}) }
  }
  try {
    const ordered = await reorderForkUrlsByProbe(
      [
        'https://ethereum-rpc.publicnode.com',
        'https://1rpc.io/eth',
        'https://cloudflare-eth.com',
      ],
      {
        expectedChainIdHex: '0x1',
        blockNumberHex: '0x1',
        preserveFirstUrls: [
          'https://ethereum-rpc.publicnode.com',
          'https://1rpc.io/eth',
          'https://cloudflare-eth.com',
        ],
      },
    )
    assert.equal(ordered[0], 'https://1rpc.io/eth')
    assert.equal(ordered[1], 'https://cloudflare-eth.com')
    assert.equal(ordered[2], 'https://ethereum-rpc.publicnode.com')
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('probeRpcUrl rejects gateway.fm without calling fetch (Anvil TLS unsafe)', async () => {
  const originalFetch = globalThis.fetch
  let called = false
  globalThis.fetch = async () => {
    called = true
    return { ok: true, json: async () => ({ result: '0x1' }) }
  }
  try {
    await expectProbeFalse('https://rpc.eth.gateway.fm')
    assert.equal(called, false)
  } finally {
    globalThis.fetch = originalFetch
  }
})
