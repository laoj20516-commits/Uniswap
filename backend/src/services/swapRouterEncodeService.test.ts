/**
 * swapRouterEncodeService：链 ID 解析、methodParameters.to 补全、V3 单路径 Trade 与 SwapRouter02 编码。
 */

import { beforeEach, describe, expect, it, jest } from '@jest/globals'
import {
  buildTradeFromClassicQuote,
  encodeSwapRouter02FromClassicQuote,
  ensureClassicQuoteMethodParametersTo,
  resolveClassicQuoteChainId,
} from './swapRouterEncodeService.js'
import {
  baseClassic,
  CLASSIC_FIXTURE_USDC_MAINNET,
  CLASSIC_FIXTURE_USDT_MAINNET,
  deepMergeQuoteFixture,
  makeV3Hop,
} from './swapRouterEncodeService.testFixtures.js'

jest.mock('./quoteService.addresses.js', () => ({
  getWrappedNativeAddress: jest.fn(() => Promise.resolve('0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2')),
}))

describe('deepMergeQuoteFixture', () => {
  it('should lodash-merge nested plain objects; root undefined keys delete from result', () => {
    expect(
      deepMergeQuoteFixture(
        { a: 1, n: { x: 1, y: 2 } },
        { n: { y: 9 }, u: undefined } as Record<string, unknown>,
      ),
    ).toEqual({ a: 1, n: { x: 1, y: 9 } })
  })

  it('should merge arrays by index like lodash.merge', () => {
    expect(deepMergeQuoteFixture({ a: [1, 2, 3] }, { a: [10] })).toEqual({ a: [10, 2, 3] })
  })

  it('should replace root route when patch.route is an array (lodash.merge cannot clear route)', () => {
    expect(
      deepMergeQuoteFixture({ route: [[{ id: 1 }]], other: 1 }, { route: [] }, true),
    ).toEqual({ route: [], other: 1 })
  })
})

describe('resolveClassicQuoteChainId', () => {
  it('should prefer quote.chainId when valid', () => {
    expect(resolveClassicQuoteChainId(baseClassic({ chainId: 137 }))).toBe(137)
  })

  it('should ignore non-finite chainId on quote', () => {
    expect(resolveClassicQuoteChainId(baseClassic({ chainId: Number.NaN }))).toBe(1)
  })

  it('should use first hop tokenIn.chainId when quote.chainId missing', () => {
    const q = baseClassic({ chainId: undefined })
    expect(resolveClassicQuoteChainId(q)).toBe(1)
    const q2 = baseClassic({
      chainId: undefined,
      route: [
        [
          makeV3Hop(
            { address: CLASSIC_FIXTURE_USDC_MAINNET, chainId: 42161, symbol: 'USDC', decimals: '6' },
            { address: CLASSIC_FIXTURE_USDT_MAINNET, chainId: 42161, symbol: 'USDT', decimals: '6' },
          ),
        ],
      ],
    })
    expect(resolveClassicQuoteChainId(q2)).toBe(42161)
  })

  it('should default to 1 when no usable chain id', () => {
    expect(resolveClassicQuoteChainId({ ...baseClassic(), chainId: undefined, route: [[]] })).toBe(1)
  })
})

describe('ensureClassicQuoteMethodParametersTo', () => {
  it('should no-op when methodParameters missing', () => {
    const q = baseClassic({ methodParameters: undefined })
    ensureClassicQuoteMethodParametersTo(q)
    expect(q.methodParameters).toBeUndefined()
  })

  it('should no-op when calldata or value is not a string', () => {
    const q = baseClassic({
      methodParameters: { calldata: null, value: '0' },
    })
    ensureClassicQuoteMethodParametersTo(q)
    expect(q.methodParameters).toEqual({ calldata: null, value: '0' })
  })

  it('should no-op when to is already non-empty', () => {
    const mp = { calldata: '0xab', value: '0', to: '0x1111111111111111111111111111111111111111' }
    const q = baseClassic({ methodParameters: mp })
    ensureClassicQuoteMethodParametersTo(q)
    expect(q.methodParameters?.to).toBe('0x1111111111111111111111111111111111111111')
  })

  it('should prefer v4Router address over universal and SwapRouter02', () => {
    const q = baseClassic({
      methodParameters: { calldata: '0xabc', value: '0' },
      v4Router: { calldata: '0x', value: '0', routerAddress: ' 0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa ' },
      universalRouter: {
        routerAddress: '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
        commands: '0x',
        inputs: ['0x'],
        deadline: 2000000000,
      },
      chainId: 1,
    })
    ensureClassicQuoteMethodParametersTo(q)
    expect(q.methodParameters?.to).toBe('0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa')
  })

  it('should use universalRouter when v4 missing', () => {
    const q = baseClassic({
      methodParameters: { calldata: '0x', value: '0' },
      universalRouter: {
        routerAddress: '0xcccccccccccccccccccccccccccccccccccccccc',
        commands: '0x',
        inputs: ['0x'],
        deadline: 2000000000,
      },
    })
    ensureClassicQuoteMethodParametersTo(q)
    expect(q.methodParameters?.to).toBe('0xcccccccccccccccccccccccccccccccccccccccc')
  })

  it('should fill SwapRouter02 address for chain when no router hints', () => {
    const q = baseClassic({
      methodParameters: { calldata: '0x01', value: '0' },
      chainId: 1,
      v4Router: undefined,
      universalRouter: undefined,
    })
    ensureClassicQuoteMethodParametersTo(q)
    expect(q.methodParameters?.to).toMatch(/^0x[a-fA-F0-9]{40}$/)
  })
})

describe('buildTradeFromClassicQuote', () => {
  it('should return null for empty route', async () => {
    expect(await buildTradeFromClassicQuote(baseClassic({ route: [] }))).toBeNull()
  })

  it('should return null for mixed v2/v3 path', async () => {
    const tokenIn = { address: CLASSIC_FIXTURE_USDC_MAINNET, chainId: 1, symbol: 'USDC', decimals: '6' }
    const tokenMid = { address: CLASSIC_FIXTURE_USDT_MAINNET, chainId: 1, symbol: 'USDT', decimals: '6' }
    const tokenOut = { address: '0x2260fac5e5542a773aa44fbcfedf7c193bc2c599', chainId: 1, symbol: 'WBTC', decimals: '8' }
    const v2hop = {
      type: 'v2-pool' as const,
      tokenIn,
      tokenOut: tokenMid,
      reserve0: { token: tokenIn, quotient: '1000000000000000000' },
      reserve1: { token: tokenMid, quotient: '1000000000' },
    }
    const q = baseClassic({
      route: [[v2hop, makeV3Hop(tokenMid, tokenOut)]],
    })
    expect(await buildTradeFromClassicQuote(q)).toBeNull()
  })

  it('should build V3 trade for single v3 path', async () => {
    const out = await buildTradeFromClassicQuote(baseClassic())
    expect(out).not.toBeNull()
    expect(out?.chainId).toBe(1)
    expect(out?.trade).toBeDefined()
  })
})

describe('encodeSwapRouter02FromClassicQuote', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('should return calldata value and to for valid v3 classic quote', async () => {
    const params = await encodeSwapRouter02FromClassicQuote(baseClassic())
    expect(params).not.toBeNull()
    expect(params?.calldata).toMatch(/^0x[0-9a-f]+$/i)
    expect(params?.value).toBeDefined()
    expect(params?.to).toMatch(/^0x[a-fA-F0-9]{40}$/)

    const { parseSwapRouter02Calldata } = await import('../routes/tradingApi/contracts/swapContractEncoding.js')
    const parsed = parseSwapRouter02Calldata(params!.calldata)
    expect(parsed?.functionName.startsWith('multicall')).toBe(true)
    expect(parsed?.innerCalls?.length).toBeGreaterThan(0)
  })
})
