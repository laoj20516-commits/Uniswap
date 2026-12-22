import { describe, expect, it } from '@jest/globals'
import type { ClassicQuote } from '../../types/tradingApi.js'
import { Routing } from '../../types/tradingApi.js'
import {
  analyzeClassicQuoteInterfaceAlignment,
  narrowToClassicQuoteWithRoute,
  type ClassicRouteHop,
} from './quoteClassicInterfaceAlignment.js'
import { INTERFACE_CANONICAL_TOKENS } from '../../config/interfaceTokenExpectations.js'

const USDC_OP = INTERFACE_CANONICAL_TOKENS.optimism.usdc
const USDC_E_OP = INTERFACE_CANONICAL_TOKENS.optimism.usdcBridgedLegacy

type ClassicRouteGrid = NonNullable<ClassicQuote['route']>

function singleHopRoute(tokenIn: ClassicRouteHop['tokenIn'], tokenOut: ClassicRouteHop['tokenOut']): ClassicRouteGrid {
  // 最小 hop 结构；与 OpenAPI `V3PoolInRoute` 的 tokenIn/tokenOut 字段对齐即可参与对齐检测
  return [[{ tokenIn, tokenOut }]] as ClassicRouteGrid
}

describe('analyzeClassicQuoteInterfaceAlignment', () => {
  it('ok when route ends with requested tokenOut', () => {
    const r = analyzeClassicQuoteInterfaceAlignment({
      tokenInChainId: 10,
      tokenOutChainId: 10,
      tokenIn: '0x0000000000000000000000000000000000000000',
      tokenOut: USDC_OP,
      route: singleHopRoute(
        { address: '0x4200000000000000000000000000000000000006', chainId: 10, decimals: 18, symbol: 'WETH' },
        { address: USDC_OP, chainId: 10, decimals: 6, symbol: 'USDC' },
      ),
    })
    expect(r.ok).toBe(true)
    expect(r.issues).toHaveLength(0)
  })

  it('flags token_out_mismatch when route ends with different USDC deployment on Optimism', () => {
    const r = analyzeClassicQuoteInterfaceAlignment({
      tokenInChainId: 10,
      tokenOutChainId: 10,
      tokenIn: '0x0000000000000000000000000000000000000000',
      tokenOut: USDC_OP,
      route: singleHopRoute(
        { address: '0x4200000000000000000000000000000000000006', chainId: 10, decimals: 18, symbol: 'WETH' },
        { address: USDC_E_OP, chainId: 10, decimals: 6, symbol: 'USDC' },
      ),
    })
    expect(r.ok).toBe(false)
    expect(r.issues.some((i) => i.kind === 'token_out_mismatch')).toBe(true)
    expect(r.issues.some((i) => i.kind === 'optimism_usdc_alias_mismatch')).toBe(true)
  })

  it('ignores tokenIn mismatch when request uses Trading API native placeholder', () => {
    const r = analyzeClassicQuoteInterfaceAlignment({
      tokenInChainId: 10,
      tokenOutChainId: 10,
      tokenIn: '0x0000000000000000000000000000000000000000',
      tokenOut: USDC_OP,
      route: singleHopRoute(
        { address: '0x4200000000000000000000000000000000000006', chainId: 10, decimals: 18, symbol: 'WETH' },
        { address: USDC_OP, chainId: 10, decimals: 6, symbol: 'USDC' },
      ),
    })
    expect(r.ok).toBe(true)
  })
})

describe('narrowToClassicQuoteWithRoute', () => {
  it('returns null when routing is not CLASSIC', () => {
    const body = {
      route: singleHopRoute(
        { address: '0x4200000000000000000000000000000000000006', chainId: 10, decimals: 18, symbol: 'WETH' },
        { address: USDC_OP, chainId: 10, decimals: 6, symbol: 'USDC' },
      ),
    } as ClassicQuote
    expect(narrowToClassicQuoteWithRoute(body, Routing.BRIDGE)).toBeNull()
    expect(narrowToClassicQuoteWithRoute(body, Routing.DUTCH_V3)).toBeNull()
  })

  it('returns null when CLASSIC-shaped body has no usable route array', () => {
    expect(narrowToClassicQuoteWithRoute({} as ClassicQuote, Routing.CLASSIC)).toBeNull()
    expect(narrowToClassicQuoteWithRoute({ route: undefined } as ClassicQuote, Routing.CLASSIC)).toBeNull()
    expect(narrowToClassicQuoteWithRoute({ route: 'not-an-array' as unknown as ClassicQuote['route'] }, Routing.CLASSIC)).toBeNull()
  })
})
