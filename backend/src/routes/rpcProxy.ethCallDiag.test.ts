import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'

jest.mock('../services/config/quoteDataSourceConfig.js', () => ({
  isLocalAnvilForkExclusiveQuoteMode: jest.fn(() => false),
}))

import { isLocalAnvilForkExclusiveQuoteMode } from '../services/config/quoteDataSourceConfig.js'
import {
  extractEthCallDiag,
  getRpcProxyFetchTimeoutMs,
  isLightweightAnvilRpcMethod,
  preferKeylessPublicBeforeQuickNode,
  preferPublicnodeRpcUrlsFirst,
} from './rpcProxy.js'

const mockExclusive = isLocalAnvilForkExclusiveQuoteMode as jest.MockedFunction<
  typeof isLocalAnvilForkExclusiveQuoteMode
>

describe('getRpcProxyFetchTimeoutMs', () => {
  const saved: Record<string, string | undefined> = {}

  beforeEach(() => {
    for (const key of [
      'RPC_PROXY_FETCH_TIMEOUT_MS',
      'RPC_PROXY_ANVIL_FETCH_TIMEOUT_MS',
      'RPC_PROXY_REMOTE_FETCH_TIMEOUT_MS',
    ]) {
      saved[key] = process.env[key]
      delete process.env[key]
    }
    mockExclusive.mockReturnValue(false)
  })

  afterEach(() => {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) {
        delete process.env[key]
      } else {
        process.env[key] = value
      }
    }
  })

  it('should not inherit production RPC_PROXY_FETCH_TIMEOUT_MS=30000 onto exclusive Anvil', () => {
    mockExclusive.mockReturnValue(true)
    process.env.RPC_PROXY_FETCH_TIMEOUT_MS = '30000'
    expect(getRpcProxyFetchTimeoutMs('http://127.0.0.1:8545')).toBe(8000)
    expect(getRpcProxyFetchTimeoutMs('https://base-rpc.publicnode.com')).toBe(2500)
  })

  it('should use production RPC_PROXY_FETCH_TIMEOUT_MS when not exclusive', () => {
    process.env.RPC_PROXY_FETCH_TIMEOUT_MS = '30000'
    expect(getRpcProxyFetchTimeoutMs('http://127.0.0.1:8545')).toBe(30000)
  })
})

describe('preferPublicnodeRpcUrlsFirst', () => {
  it('should move publicnode ahead of QuickNode without indexing FALLBACK maps', () => {
    expect(
      preferPublicnodeRpcUrlsFirst([
        'https://solitary-hidden-voice.quiknode.pro/abc',
        'https://ethereum.publicnode.com',
      ]),
    ).toEqual(['https://ethereum.publicnode.com', 'https://solitary-hidden-voice.quiknode.pro/abc'])
  })

  it('should leave order unchanged when publicnode is absent', () => {
    const urls = ['https://cloudflare-eth.com', 'https://eth.llamarpc.com']
    expect(preferPublicnodeRpcUrlsFirst(urls)).toEqual(urls)
  })
})

describe('preferKeylessPublicBeforeQuickNode', () => {
  it('should move QuickNode after public Zora endpoints', () => {
    expect(
      preferKeylessPublicBeforeQuickNode([
        'https://rpc.zora.energy/',
        'https://solitary-hidden-voice.zora-mainnet.quiknode.pro/abc',
        'https://zora.drpc.org',
      ]),
    ).toEqual([
      'https://rpc.zora.energy/',
      'https://zora.drpc.org',
      'https://solitary-hidden-voice.zora-mainnet.quiknode.pro/abc',
    ])
  })

  it('should leave order unchanged when QuickNode is absent', () => {
    const urls = ['https://rpc.zora.energy/', 'https://zora.drpc.org']
    expect(preferKeylessPublicBeforeQuickNode(urls)).toEqual(urls)
  })
})

describe('extractEthCallDiag', () => {
  it('should return ethCallTo and 4-byte selector for eth_call', () => {
    const body = JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'eth_call',
      params: [
        {
          to: '0xcA11bde05977b3631167028862bE2a173976CA11',
          data: '0x82ad56cb0000000000000000000000000000000000000000000000000000000000000020',
        },
        'latest',
      ],
    })
    expect(extractEthCallDiag(body)).toEqual({
      ethCallTo: '0xca11bde05977b3631167028862be2a173976ca11',
      ethCallSelector: '0x82ad56cb',
    })
  })

  it('should count batch eth_call targets', () => {
    const body = JSON.stringify([
      {
        jsonrpc: '2.0',
        id: 1,
        method: 'eth_call',
        params: [{ to: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48', data: '0x70a08231' }, 'latest'],
      },
      {
        jsonrpc: '2.0',
        id: 2,
        method: 'eth_call',
        params: [{ to: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2', data: '0x70a08231' }, 'latest'],
      },
    ])
    expect(extractEthCallDiag(body)).toEqual({
      ethCallTo: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
      ethCallToCount: 2,
      ethCallSelector: '0x70a08231',
    })
  })

  it('should return empty object for non-eth_call methods', () => {
    const body = JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'eth_blockNumber',
      params: [],
    })
    expect(extractEthCallDiag(body)).toEqual({})
  })
})

describe('isLightweightAnvilRpcMethod', () => {
  it('should treat chain probes and eth_getBalance as lightweight, eth_call as gated', () => {
    expect(isLightweightAnvilRpcMethod('web3_clientVersion')).toBe(true)
    expect(isLightweightAnvilRpcMethod('eth_blockNumber')).toBe(true)
    expect(isLightweightAnvilRpcMethod('eth_getBalance')).toBe(true)
    expect(isLightweightAnvilRpcMethod('eth_call')).toBe(false)
    expect(isLightweightAnvilRpcMethod(undefined)).toBe(false)
  })
})
