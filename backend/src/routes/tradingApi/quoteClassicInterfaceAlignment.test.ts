import { describe, expect, it } from '@jest/globals'
import type { TokenInRoute, TradingApiRoutePool } from '@uniswap/trading-api-route-types'
import type { ClassicQuote } from '../../types/tradingApi.js'
import { Routing } from '../../types/tradingApi.js'
import {
  analyzeClassicQuoteInterfaceAlignment,
  narrowToClassicQuoteWithRoute,
} from './quoteClassicInterfaceAlignment.js'
import { INTERFACE_CANONICAL_TOKENS } from '../../config/interfaceTokenExpectations.js'

const USDC_OP = INTERFACE_CANONICAL_TOKENS.optimism.usdc
const USDC_E_OP = INTERFACE_CANONICAL_TOKENS.optimism.usdcBridgedLegacy

type ClassicRouteGrid = NonNullable<ClassicQuote['route']>

function singleHopRoute(tokenIn: TokenInRoute, tokenOut: TokenInRoute): ClassicRouteGrid {
  const hop: TradingApiRoutePool = {
    type: 'v3-pool',
    tokenIn,
    tokenOut,
    sqrtRatioX96: '0',
    liquidity: '0',
    tickCurrent: '0',
    fee: '3000',
  }
  return [[hop]]
}

describe('analyzeClassicQuoteInterfaceAlignment', () => {
  it('ok when route ends with requested tokenOut', () => {
    const r = analyzeClassicQuoteInterfaceAlignment({
      tokenInChainId: 10,
      tokenOutChainId: 10,
      tokenIn: '0x0000000000000000000000000000000000000000',
      tokenOut: USDC_OP,
      route: singleHopRoute(
        { address: '0x4200000000000000000000000000000000000006', chainId: 10, decimals: '18', symbol: 'WETH' },
        { address: USDC_OP, chainId: 10, decimals: '6', symbol: 'USDC' },
      ),
    })
    expect(r.ok).toBe(true)
    expect(r.issues).toHaveLength(0)
  })

  it('accepts Optimism USDC.e on route when request uses canonical USDC (validateTrade parity)', () => {
    const r = analyzeClassicQuoteInterfaceAlignment({
      tokenInChainId: 10,
      tokenOutChainId: 10,
      tokenIn: '0x0000000000000000000000000000000000000000',
      tokenOut: USDC_OP,
      route: singleHopRoute(
        { address: '0x4200000000000000000000000000000000000006', chainId: 10, decimals: '18', symbol: 'WETH' },
        { address: USDC_E_OP, chainId: 10, decimals: '6', symbol: 'USDC' },
      ),
    })
    expect(r.ok).toBe(true)
    expect(r.issues).toHaveLength(0)
  })

  it('ignores tokenIn mismatch when request uses Trading API native placeholder', () => {
    const r = analyzeClassicQuoteInterfaceAlignment({
      tokenInChainId: 10,
      tokenOutChainId: 10,
      tokenIn: '0x0000000000000000000000000000000000000000',
      tokenOut: USDC_OP,
      route: singleHopRoute(
        { address: '0x4200000000000000000000000000000000000006', chainId: 10, decimals: '18', symbol: 'WETH' },
        { address: USDC_OP, chainId: 10, decimals: '6', symbol: 'USDC' },
      ),
    })
    expect(r.ok).toBe(true)
  })
})

describe('narrowToClassicQuoteWithRoute', () => {
  it('returns null when routing is not CLASSIC', () => {
    const body = {
      route: singleHopRoute(
        { address: '0x4200000000000000000000000000000000000006', chainId: 10, decimals: '18', symbol: 'WETH' },
        { address: USDC_OP, chainId: 10, decimals: '6', symbol: 'USDC' },
      ),
    } as ClassicQuote
    expect(narrowToClassicQuoteWithRoute(body, Routing.BRIDGE)).toBeNull()
    expect(narrowToClassicQuoteWithRoute(body, Routing.DUTCH_V3)).toBeNull()
  })

  it('returns null when CLASSIC-shaped body has no usable route array', () => {
    expect(narrowToClassicQuoteWithRoute({}, Routing.CLASSIC)).toBeNull()
    expect(narrowToClassicQuoteWithRoute({ route: undefined }, Routing.CLASSIC)).toBeNull()
    expect(narrowToClassicQuoteWithRoute({ route: 'not-an-array' }, Routing.CLASSIC)).toBeNull()
  })
})
