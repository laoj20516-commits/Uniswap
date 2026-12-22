/**
 * rpc 单元测试（唯一数据源：rpcConfig.getOrderedRpcUrls）
 *
 * Jest 以 CommonJS 执行：顶层 `jest.mock` 先于 `import './rpc.js'`，无需 unstable_mockModule / vm-modules。
 *
 * 运行：yarn test --testPathPattern="rpc.test"
 */

/* eslint-disable @typescript-eslint/no-explicit-any */

import { createServer, type Server } from 'node:http'
import { Contract } from '@ethersproject/contracts'
import type { JsonRpcProvider } from '@ethersproject/providers'
import { afterAll, beforeAll, beforeEach, describe, expect, it, jest } from '@jest/globals'

jest.mock('./rpcConfig.js', () => ({
  checkQuickNodeConfig: () => ({ configured: false, message: 'QuickNode not configured' }),
  getOrderedRpcUrls: jest.fn(),
  getOrderedRpcUrlsForQuote: jest.fn(),
}))

import { getOrderedRpcUrls, getOrderedRpcUrlsForQuote } from './rpcConfig.js'

const mockGetOrderedRpcUrls = getOrderedRpcUrls as jest.MockedFunction<typeof getOrderedRpcUrls>
const mockGetOrderedRpcUrlsForQuote = getOrderedRpcUrlsForQuote as jest.MockedFunction<
  typeof getOrderedRpcUrlsForQuote
>
import {
  clearRpcProviderOverride,
  destroyAllRpcProviders,
  destroyCachedProviderForUrl,
  destroyHttpKeepAliveAgents,
  destroyHttpKeepAliveSocketsForUrl,
  destroyRpcProvidersForChain,
  getCachedRpcProviderCountForTests,
  getOrCreateCachedJsonRpcProvider,
  getRpcProviderByChainId,
  getRpcProviderByChainIdForQuote,
  getRpcUrl,
  hasRpcUrl,
  rotatePreferredQuoteRpcUrlAfterFailure,
  setRpcProviderOverride,
  withQuoteRpcFallback,
} from './rpc.js'

describe('rpc (single source: getOrderedRpcUrls)', () => {
  const CHAIN_1 = 1
  const CHAIN_137 = 137

  beforeEach(() => {
    mockGetOrderedRpcUrls.mockReset()
    mockGetOrderedRpcUrlsForQuote.mockReset()
    mockGetOrderedRpcUrlsForQuote.mockImplementation((chainId) => mockGetOrderedRpcUrls(chainId))
    clearRpcProviderOverride()
    destroyAllRpcProviders()
  })

  describe('getRpcUrl', () => {
    it('should return first URL from getOrderedRpcUrls', () => {
      mockGetOrderedRpcUrls.mockReturnValue(['https://first.example.com', 'https://second.example.com'])
      expect(getRpcUrl(CHAIN_1)).toBe('https://first.example.com')
      expect(mockGetOrderedRpcUrls).toHaveBeenCalledWith(CHAIN_1)
    })

    it('should return null when getOrderedRpcUrls returns empty array', () => {
      mockGetOrderedRpcUrls.mockReturnValue([])
      expect(getRpcUrl(CHAIN_137)).toBeNull()
    })
  })

  describe('hasRpcUrl', () => {
    it('should return true when getOrderedRpcUrls has at least one URL', () => {
      mockGetOrderedRpcUrls.mockReturnValue(['https://rpc.example.com'])
      expect(hasRpcUrl(CHAIN_1)).toBeTruthy()
    })

    it('should return false when getOrderedRpcUrls is empty', () => {
      mockGetOrderedRpcUrls.mockReturnValue([])
      expect(hasRpcUrl(CHAIN_137)).toBeFalsy()
    })

    it('should return true when provider override is set (non-null)', () => {
      mockGetOrderedRpcUrls.mockReturnValue([])
      const mockProvider = { getNetwork: () => Promise.resolve({ chainId: CHAIN_1 }) }
      setRpcProviderOverride(CHAIN_137, mockProvider as any)
      expect(hasRpcUrl(CHAIN_137)).toBeTruthy()
    })

    it('should return false when provider override is set to null', () => {
      mockGetOrderedRpcUrls.mockReturnValue([])
      setRpcProviderOverride(CHAIN_137, null)
      expect(hasRpcUrl(CHAIN_137)).toBeFalsy()
    })
  })

  describe('getRpcProviderByChainId', () => {
    it('should use override when set', () => {
      mockGetOrderedRpcUrls.mockReturnValue(['https://rpc.example.com'])
      const mockProvider = { getNetwork: () => Promise.resolve({ chainId: CHAIN_1 }) }
      setRpcProviderOverride(CHAIN_1, mockProvider as any)
      const provider = getRpcProviderByChainId(CHAIN_1)
      expect(provider).toBe(mockProvider)
      expect(mockGetOrderedRpcUrls).not.toHaveBeenCalled()
    })

    it('should create JsonRpcProvider from getOrderedRpcUrls[0] when no override', () => {
      mockGetOrderedRpcUrls.mockReturnValue(['https://mainnet.example.com'])
      const provider = getRpcProviderByChainId(CHAIN_1)
      expect(provider).toBeTruthy()
      expect(mockGetOrderedRpcUrls).toHaveBeenCalledWith(CHAIN_1)
    })

    it('should reuse cached JsonRpcProvider for the same chainId and RPC URL', () => {
      mockGetOrderedRpcUrls.mockReturnValue(['https://mainnet.example.com'])
      const first = getRpcProviderByChainId(CHAIN_1)
      const second = getRpcProviderByChainId(CHAIN_1)
      expect(first).toBe(second)
      expect(mockGetOrderedRpcUrls).toHaveBeenCalledTimes(2)
    })

    it('should replace cached provider when RPC URL changes for the same chainId', () => {
      mockGetOrderedRpcUrls.mockReturnValueOnce(['https://mainnet-a.example.com'])
      const first = getRpcProviderByChainId(CHAIN_1)
      mockGetOrderedRpcUrls.mockReturnValueOnce(['https://mainnet-b.example.com'])
      const second = getRpcProviderByChainId(CHAIN_1)
      expect(first).not.toBe(second)
    })

    it('should return null when no override and getOrderedRpcUrls empty', () => {
      mockGetOrderedRpcUrls.mockReturnValue([])
      expect(getRpcProviderByChainId(CHAIN_137)).toBeNull()
    })
  })

  describe('getOrCreateCachedJsonRpcProvider', () => {
    it('should reuse the same provider for identical chainId+url+timeout', () => {
      const url = 'https://approval.example.com'
      const first = getOrCreateCachedJsonRpcProvider(CHAIN_1, url, { httpTimeoutMs: 8000 })
      const second = getOrCreateCachedJsonRpcProvider(CHAIN_1, url, { httpTimeoutMs: 8000 })
      expect(first).toBe(second)
      expect(getCachedRpcProviderCountForTests()).toBe(1)
    })

    it('should share the default (no timeout) entry between approval and quote for the same URL', () => {
      const url = 'https://shared.example.com'
      const approval = getOrCreateCachedJsonRpcProvider(CHAIN_1, url)
      const quoteDefault = getOrCreateCachedJsonRpcProvider(CHAIN_1, url)
      expect(approval).toBe(quoteDefault)
      expect(getCachedRpcProviderCountForTests()).toBe(1)
    })

    it('should keep separate cache entries for different httpTimeoutMs on the same URL', () => {
      const url = 'https://budget-split.example.com'
      const approval = getOrCreateCachedJsonRpcProvider(CHAIN_1, url, { httpTimeoutMs: 8000 })
      const quoteDefault = getOrCreateCachedJsonRpcProvider(CHAIN_1, url)
      expect(approval).not.toBe(quoteDefault)
      expect(getCachedRpcProviderCountForTests()).toBe(2)
    })

    it('should destroy timeout-suffixed entries when destroyCachedProviderForUrl is called', () => {
      const url = 'https://destroy-me.example.com'
      getOrCreateCachedJsonRpcProvider(CHAIN_1, url, { httpTimeoutMs: 8000 })
      getOrCreateCachedJsonRpcProvider(CHAIN_1, url)
      expect(getCachedRpcProviderCountForTests()).toBe(2)
      destroyCachedProviderForUrl(CHAIN_1, url)
      expect(getCachedRpcProviderCountForTests()).toBe(0)
    })

    it('should share the default (no timeout) entry between quote and getRpcProviderByChainId', () => {
      mockGetOrderedRpcUrls.mockReturnValue(['https://shared-default.example.com'])
      mockGetOrderedRpcUrlsForQuote.mockReturnValue(['https://shared-default.example.com'])
      const quote = getRpcProviderByChainIdForQuote(CHAIN_1)
      const general = getRpcProviderByChainId(CHAIN_1)
      const viaHelper = getOrCreateCachedJsonRpcProvider(CHAIN_1, 'https://shared-default.example.com')
      expect(quote).toBe(general)
      expect(quote).toBe(viaHelper)
      expect(getCachedRpcProviderCountForTests()).toBe(1)
    })

    it('should clear approval timeout variants when quote failover destroys the URL', async () => {
      const primary = 'https://primary-shared.example.com'
      const fallback = 'https://fallback-shared.example.com'
      mockGetOrderedRpcUrls.mockReturnValue([primary, fallback])
      mockGetOrderedRpcUrlsForQuote.mockReturnValue([primary, fallback])

      const approvalPrimary = getOrCreateCachedJsonRpcProvider(CHAIN_1, primary, { httpTimeoutMs: 8000 })
      const approvalAltBudget = getOrCreateCachedJsonRpcProvider(CHAIN_1, primary, { httpTimeoutMs: 12_000 })
      expect(getCachedRpcProviderCountForTests()).toBe(2)

      let call = 0
      await withQuoteRpcFallback(CHAIN_1, async (provider) => {
        call += 1
        if (call === 1) {
          // Same URL as approval variants — destroy must clear :t8000 and :t12000 too.
          expect(provider).not.toBe(approvalPrimary)
          expect(provider).not.toBe(approvalAltBudget)
          throw new Error('SERVER_ERROR missing response')
        }
        return 'ok'
      })

      expect(getCachedRpcProviderCountForTests()).toBe(1)
      // Recreating approval budget for primary yields a new Connection (previous destroyed).
      const approvalAgain = getOrCreateCachedJsonRpcProvider(CHAIN_1, primary, { httpTimeoutMs: 8000 })
      expect(approvalAgain).not.toBe(approvalPrimary)
    })

    it('should clear quote default entry when approval destroys the same URL', () => {
      const url = 'https://approval-destroys-quote.example.com'
      mockGetOrderedRpcUrls.mockReturnValue([url])
      mockGetOrderedRpcUrlsForQuote.mockReturnValue([url])

      const quote = getRpcProviderByChainIdForQuote(CHAIN_1)
      getOrCreateCachedJsonRpcProvider(CHAIN_1, url, { httpTimeoutMs: 8000 })
      expect(getCachedRpcProviderCountForTests()).toBe(2)

      destroyCachedProviderForUrl(CHAIN_1, url)
      expect(getCachedRpcProviderCountForTests()).toBe(0)

      const quoteAgain = getRpcProviderByChainIdForQuote(CHAIN_1)
      expect(quoteAgain).not.toBe(quote)
    })
  })

  describe('quote RPC provider lifecycle', () => {
    it('should destroy cached provider for URL so the next get creates a new instance', () => {
      mockGetOrderedRpcUrls.mockReturnValue(['https://mainnet.example.com'])
      mockGetOrderedRpcUrlsForQuote.mockReturnValue(['https://mainnet.example.com'])
      const first = getRpcProviderByChainIdForQuote(CHAIN_1)
      destroyCachedProviderForUrl(CHAIN_1, 'https://mainnet.example.com')
      const second = getRpcProviderByChainIdForQuote(CHAIN_1)
      expect(first).toBeTruthy()
      expect(second).toBeTruthy()
      expect(first).not.toBe(second)
    })

    it('should destroy all providers for a chain on destroyRpcProvidersForChain', () => {
      mockGetOrderedRpcUrls.mockReturnValue(['https://mainnet.example.com'])
      mockGetOrderedRpcUrlsForQuote.mockReturnValue(['https://mainnet.example.com'])
      const first = getRpcProviderByChainIdForQuote(CHAIN_1)
      destroyRpcProvidersForChain(CHAIN_1)
      const second = getRpcProviderByChainIdForQuote(CHAIN_1)
      expect(first).not.toBe(second)
    })

    it('should destroy failed URL provider when withQuoteRpcFallback rotates on transport error', async () => {
      mockGetOrderedRpcUrls.mockReturnValue([
        'https://primary-fail.example.com',
        'https://fallback-ok.example.com',
      ])
      mockGetOrderedRpcUrlsForQuote.mockReturnValue([
        'https://primary-fail.example.com',
        'https://fallback-ok.example.com',
      ])

      let call = 0
      const seenProviders: unknown[] = []
      const result = await withQuoteRpcFallback(CHAIN_1, async (provider) => {
        seenProviders.push(provider)
        call += 1
        if (call === 1) {
          throw new Error('SERVER_ERROR missing response')
        }
        return 'ok'
      })

      expect(result).toBe('ok')
      expect(seenProviders).toHaveLength(2)
      expect(seenProviders[0]).not.toBe(seenProviders[1])

      // Primary was destroyed on failover; recreating primary URL yields a new instance.
      const primaryAgain = getRpcProviderByChainIdForQuote(CHAIN_1)
      // Sticky preferred is fallback — forQuote returns fallback sticky first via orderQuoteRpcUrls
      expect(primaryAgain).toBe(seenProviders[1])
    })

    it('should not rotate quote RPC URLs when eth_call reverts (CALL_EXCEPTION)', async () => {
      mockGetOrderedRpcUrls.mockReturnValue([
        'https://primary-revert.example.com',
        'https://fallback-ok.example.com',
      ])
      mockGetOrderedRpcUrlsForQuote.mockReturnValue([
        'https://primary-revert.example.com',
        'https://fallback-ok.example.com',
      ])

      let calls = 0
      await expect(
        withQuoteRpcFallback(CHAIN_1, async () => {
          calls += 1
          const err = Object.assign(new Error('execution reverted: custom error 0x86fc9278'), {
            code: 'CALL_EXCEPTION',
          })
          throw err
        }),
      ).rejects.toThrow(/execution reverted/)
      expect(calls).toBe(1)
    })

    it('should not destroy provider when operation fails with non-retryable empty pool', async () => {
      mockGetOrderedRpcUrls.mockReturnValue(['https://mainnet.example.com'])
      mockGetOrderedRpcUrlsForQuote.mockReturnValue(['https://mainnet.example.com'])

      const before = getRpcProviderByChainIdForQuote(CHAIN_1)
      await expect(
        withQuoteRpcFallback(CHAIN_1, async () => {
          throw new Error('StateView getSlot0 returned empty/uninitialized')
        }),
      ).rejects.toThrow(/empty\/uninitialized/)

      const after = getRpcProviderByChainIdForQuote(CHAIN_1)
      expect(after).toBe(before)
    })

    it('should rotate preferred quote RPC to the next URL after failure', async () => {
      const primary = 'https://primary-rotate.example.com'
      const fallback = 'https://fallback-rotate.example.com'
      mockGetOrderedRpcUrls.mockReturnValue([primary, fallback])
      mockGetOrderedRpcUrlsForQuote.mockReturnValue([primary, fallback])

      await withQuoteRpcFallback(CHAIN_1, async () => 'stick-primary')
      expect(getRpcProviderByChainIdForQuote(CHAIN_1)).toBe(
        getOrCreateCachedJsonRpcProvider(CHAIN_1, primary),
      )

      const next = rotatePreferredQuoteRpcUrlAfterFailure(CHAIN_1)
      expect(next).toBe(fallback)
      expect(getRpcProviderByChainIdForQuote(CHAIN_1)).toBe(
        getOrCreateCachedJsonRpcProvider(CHAIN_1, fallback),
      )
      // Config order is [primary, fallback]; already at last → no further rotation.
      expect(rotatePreferredQuoteRpcUrlAfterFailure(CHAIN_1)).toBeNull()
    })
  })

  describe('cached provider RPC traffic', () => {
    const SEPOLIA = 11155111
    const DECIMALS_CALL = { to: '0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238', data: '0x313ce567' }
    const SIX = `0x${'6'.padStart(64, '0')}`
    let server: Server
    let origin: string
    const requests: { path: string; method: string }[] = []

    beforeAll(async () => {
      server = createServer((req, res) => {
        let raw = ''
        req.on('data', (chunk) => {
          raw += chunk
        })
        req.on('end', () => {
          const body = JSON.parse(raw) as { id: number; method: string }
          const path = req.url ?? '/'
          requests.push({ path, method: body.method })
          if (path === '/dead') {
            res.statusCode = 404
            res.end('not found')
            return
          }
          if (path === '/slow') {
            setTimeout(() => {
              res.setHeader('content-type', 'application/json')
              res.end(JSON.stringify({ jsonrpc: '2.0', id: body.id, result: SIX }))
            }, 300)
            return
          }
          res.setHeader('content-type', 'application/json')
          if (path === '/revert' && body.method === 'eth_call') {
            res.end(
              JSON.stringify({
                jsonrpc: '2.0',
                id: body.id,
                error: { code: 3, message: 'execution reverted: custom error 0x86fc9278', data: '0x86fc9278' },
              }),
            )
            return
          }
          if (path === '/revert-no-data' && body.method === 'eth_call') {
            res.end(
              JSON.stringify({ jsonrpc: '2.0', id: body.id, error: { code: -32000, message: 'execution reverted' } }),
            )
            return
          }
          const result = body.method === 'eth_chainId' ? '0xaa36a7' : SIX
          res.end(JSON.stringify({ jsonrpc: '2.0', id: body.id, result }))
        })
      })
      await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
      const address = server.address()
      if (address === null || typeof address === 'string') {
        throw new Error('stub RPC server has no TCP address')
      }
      origin = `http://127.0.0.1:${address.port}`
    })

    beforeEach(() => {
      requests.length = 0
    })

    afterAll(async () => {
      destroyAllRpcProviders()
      await new Promise<void>((resolve) => server.close(() => resolve()))
    })

    it('should send only the eth_calls, never a network probe, for the configured chain', async () => {
      const provider = getOrCreateCachedJsonRpcProvider(SEPOLIA, `${origin}/ok`)

      await provider.call(DECIMALS_CALL)
      await provider.call(DECIMALS_CALL)

      expect(requests.map((r) => r.method)).toEqual(['eth_call', 'eth_call'])
    })

    const readDecimals = (provider: JsonRpcProvider): Promise<number> =>
      new Contract(DECIMALS_CALL.to, ['function decimals() view returns (uint8)'], provider).decimals()

    it('should move a quote call to the next URL when the first endpoint is down', async () => {
      mockGetOrderedRpcUrlsForQuote.mockReturnValue([`${origin}/dead`, `${origin}/ok`])

      const result = await withQuoteRpcFallback(SEPOLIA, readDecimals)

      expect(result).toBe(6)
      expect(requests.map((r) => r.path)).toEqual(['/dead', '/ok'])
    })

    it.each([
      ['another caller drops the same URL', (): void => destroyCachedProviderForUrl(SEPOLIA, `${origin}/slow`)],
      ['another caller opens a different URL on the chain', (): void => {
        getOrCreateCachedJsonRpcProvider(SEPOLIA, `${origin}/ok`)
      }],
    ])('should let an in-flight call finish when %s', async (_label, interfere) => {
      const inFlight = getOrCreateCachedJsonRpcProvider(SEPOLIA, `${origin}/slow`).call(DECIMALS_CALL)
      await new Promise((resolve) => setTimeout(resolve, 100))

      interfere()

      await expect(inFlight).resolves.toBe(SIX)
    })

    it.each(['/revert', '/revert-no-data'])(
      'should surface a contract revert (%s) without asking the next URL',
      async (path) => {
        mockGetOrderedRpcUrlsForQuote.mockReturnValue([`${origin}${path}`, `${origin}/ok`])

        await expect(withQuoteRpcFallback(SEPOLIA, readDecimals)).rejects.toMatchObject({
          code: 'CALL_EXCEPTION',
        })
        expect(requests.map((r) => r.path)).toEqual([path])
      },
    )
  })

  describe('destroyHttpKeepAliveAgents', () => {
    it('is exported and callable (AlphaRouter / worker shutdown contract)', () => {
      expect(typeof destroyHttpKeepAliveAgents).toBe('function')
      expect(() => destroyHttpKeepAliveAgents()).not.toThrow()
    })
  })

  describe('destroyHttpKeepAliveSocketsForUrl', () => {
    it('should be safe for invalid URLs and free sockets for a host after destroyCachedProviderForUrl', () => {
      expect(() => destroyHttpKeepAliveSocketsForUrl('not-a-url')).not.toThrow()
      mockGetOrderedRpcUrls.mockReturnValue(['http://127.0.0.1:18545'])
      getOrCreateCachedJsonRpcProvider(CHAIN_1, 'http://127.0.0.1:18545')
      expect(getCachedRpcProviderCountForTests()).toBe(1)
      destroyCachedProviderForUrl(CHAIN_1, 'http://127.0.0.1:18545')
      expect(getCachedRpcProviderCountForTests()).toBe(0)
      expect(() => destroyHttpKeepAliveSocketsForUrl('http://127.0.0.1:18545')).not.toThrow()
    })
  })
})
