import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  FORK_STATE_BASE_ERC20_PROBE_ADDRESS,
  FORK_STATE_ERC20_PROBE_ADDRESS,
  isHistoricalStateUnavailableError,
  probeAnvilForkStateConformance,
  probeForkArchiveStateCapability,
  resolveForkStateProbeAddresses,
} from './forkArchiveStateProbe.mjs'

test('resolveForkStateProbeAddresses is chain-native', () => {
  assert.equal(resolveForkStateProbeAddresses('mainnet').erc20Address, FORK_STATE_ERC20_PROBE_ADDRESS)
  assert.equal(resolveForkStateProbeAddresses('base').erc20Address, FORK_STATE_BASE_ERC20_PROBE_ADDRESS)
  assert.equal(resolveForkStateProbeAddresses(8453).erc20Address, FORK_STATE_BASE_ERC20_PROBE_ADDRESS)
  assert.notEqual(
    resolveForkStateProbeAddresses('base').erc20Address,
    resolveForkStateProbeAddresses('mainnet').erc20Address,
  )
})

test('probeForkArchiveStateCapability uses Base USDC when mode=base', async () => {
  const originalFetch = globalThis.fetch
  /** @type {string[]} */
  const codeTargets = []
  globalThis.fetch = async (_url, init) => {
    const body = JSON.parse(String(init?.body ?? '{}'))
    if (body.method === 'eth_getCode') {
      codeTargets.push(String(body.params?.[0] ?? '').toLowerCase())
      return { ok: true, json: async () => ({ result: '0x60806040' }) }
    }
    if (body.method === 'eth_getStorageAt') {
      return { ok: true, json: async () => ({ result: `0x${'ab'.repeat(32)}` }) }
    }
    if (body.method === 'eth_call') {
      return { ok: true, json: async () => ({ result: `0x${'00'.repeat(31)}01` }) }
    }
    return { ok: false, json: async () => ({}) }
  }
  try {
    const result = await probeForkArchiveStateCapability('http://127.0.0.1:8546', {
      blockTag: 'latest',
      signal: AbortSignal.timeout(2000),
      mode: 'base',
    })
    assert.equal(result.ok, true)
    assert.equal(codeTargets[0], FORK_STATE_BASE_ERC20_PROBE_ADDRESS.toLowerCase())
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('isHistoricalStateUnavailableError matches diary messages', () => {
  assert.equal(
    isHistoricalStateUnavailableError({ message: 'historical state for 0x1 is not available' }),
    true,
  )
  assert.equal(isHistoricalStateUnavailableError({ message: 'state pruned at tip' }), true)
  assert.equal(isHistoricalStateUnavailableError({ message: 'execution reverted' }), false)
})

test('probeForkArchiveStateCapability rejects historical-state getCode', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async (_url, init) => {
    const body = JSON.parse(String(init?.body ?? '{}'))
    if (body.method === 'eth_getCode') {
      return {
        ok: true,
        json: async () => ({
          error: { code: -32000, message: 'historical state is not available' },
        }),
      }
    }
    return { ok: false, json: async () => ({}) }
  }
  try {
    const result = await probeForkArchiveStateCapability('http://127.0.0.1:8545', {
      blockTag: '0x1',
      signal: AbortSignal.timeout(2000),
    })
    assert.equal(result.ok, false)
    assert.equal(result.reason, 'historical_state_unavailable_getCode')
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('probeForkArchiveStateCapability accepts code + storage + balanceOf', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async (_url, init) => {
    const body = JSON.parse(String(init?.body ?? '{}'))
    if (body.method === 'eth_getCode') {
      return { ok: true, json: async () => ({ result: '0x60806040' }) }
    }
    if (body.method === 'eth_getStorageAt') {
      return { ok: true, json: async () => ({ result: `0x${'ab'.repeat(32)}` }) }
    }
    if (body.method === 'eth_call') {
      return { ok: true, json: async () => ({ result: `0x${'00'.repeat(31)}01` }) }
    }
    return { ok: false, json: async () => ({}) }
  }
  try {
    const result = await probeForkArchiveStateCapability('http://127.0.0.1:8545', {
      blockTag: 'latest',
      signal: AbortSignal.timeout(2000),
    })
    assert.equal(result.ok, true)
    assert.equal(result.details?.codeBytes, 4)
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('probeAnvilForkStateConformance surfaces unreachable as reason', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () => {
    throw new Error('connect ECONNREFUSED')
  }
  try {
    const result = await probeAnvilForkStateConformance('http://127.0.0.1:9', { timeoutMs: 500 })
    assert.equal(result.ok, false)
    assert.equal(result.reason, 'conformance_unreachable')
  } finally {
    globalThis.fetch = originalFetch
  }
})
