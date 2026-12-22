import { describe, expect, it } from '@jest/globals'
import {
  alignInvalidWrapUnwrapToClassic,
  alignRoutingTypeForCrossChainSwap,
  alignUnavailableDutchV3ToClassic,
  isClassicCapableRoutingForPoolFetch,
  isCrossChainQuote,
  needsClassicPoolDataForRouting,
  resolveSameOrCrossChainRoutingType,
  resolveTradingApiQuoteRoutingType,
  uraQuoteResponseRouting,
} from './resolveCrossChainQuoteRouting.js'

describe('resolveCrossChainQuoteRouting', () => {
  it('detects cross-chain by chain id inequality', () => {
    expect(isCrossChainQuote(1, 1)).toBe(false)
    expect(isCrossChainQuote(1, 42161)).toBe(true)
  })

  it('resolves same-chain CLASSIC and cross-chain BRIDGE (Trading API BEST_PRICE parity)', () => {
    expect(resolveSameOrCrossChainRoutingType(1, 1)).toBe('CLASSIC')
    expect(resolveSameOrCrossChainRoutingType(1, 10)).toBe('BRIDGE')
  })

  it('aligns non-BRIDGE cross-chain requests to BRIDGE', () => {
    expect(alignRoutingTypeForCrossChainSwap('CLASSIC', 1, 42161)).toBe('BRIDGE')
    expect(alignRoutingTypeForCrossChainSwap('DUTCH_V2', 1, 10)).toBe('BRIDGE')
    expect(alignRoutingTypeForCrossChainSwap('BRIDGE', 1, 42161)).toBe('BRIDGE')
    expect(alignRoutingTypeForCrossChainSwap('CLASSIC', 1, 1)).toBe('CLASSIC')
  })

  it('Trading API routing: WRAP/UNWRAP, cross-chain BRIDGE, same-chain preferences', () => {
    expect(
      resolveTradingApiQuoteRoutingType({
        tokenInChainId: 1,
        tokenOutChainId: 1,
        isWrap: true,
        isUnwrap: false,
      }),
    ).toBe('WRAP')
    expect(
      resolveTradingApiQuoteRoutingType({
        tokenInChainId: 1,
        tokenOutChainId: 1,
        isWrap: false,
        isUnwrap: true,
      }),
    ).toBe('UNWRAP')
    expect(
      resolveTradingApiQuoteRoutingType({
        tokenInChainId: 1,
        tokenOutChainId: 42161,
        isWrap: false,
        isUnwrap: false,
        routingPreference: 'FASTEST',
      }),
    ).toBe('BRIDGE')
    expect(
      resolveTradingApiQuoteRoutingType({
        tokenInChainId: 1,
        tokenOutChainId: 42161,
        isWrap: false,
        isUnwrap: false,
        routingPreference: 'UNISWAPX',
      }),
    ).toBe('BRIDGE')
    expect(
      resolveTradingApiQuoteRoutingType({
        tokenInChainId: 1,
        tokenOutChainId: 1,
        isWrap: false,
        isUnwrap: false,
        routingPreference: 'FASTEST',
      }),
    ).toBe('CLASSIC')
    expect(
      resolveTradingApiQuoteRoutingType({
        tokenInChainId: 1,
        tokenOutChainId: 1,
        isWrap: false,
        isUnwrap: false,
        routingPreference: 'UNISWAPX',
      }),
    ).toBe('DUTCH_V3')
    expect(
      resolveTradingApiQuoteRoutingType({
        tokenInChainId: 1,
        tokenOutChainId: 1,
        isWrap: false,
        isUnwrap: false,
        routingPreference: 'BEST_PRICE',
      }),
    ).toBe('CLASSIC')
    // Production web: BEST_PRICE + protocols include UNISWAPX_V2 → DUTCH_V2 (official: X considered under BEST_PRICE)
    expect(
      resolveTradingApiQuoteRoutingType({
        tokenInChainId: 1,
        tokenOutChainId: 1,
        isWrap: false,
        isUnwrap: false,
        protocols: ['V2', 'V3', 'V4', 'UNISWAPX_V2'],
      }),
    ).toBe('DUTCH_V2')
    expect(
      resolveTradingApiQuoteRoutingType({
        tokenInChainId: 1,
        tokenOutChainId: 1,
        isWrap: false,
        isUnwrap: false,
        routingPreference: 'BEST_PRICE',
        protocols: ['UNISWAPX_V2', 'V3'],
      }),
    ).toBe('DUTCH_V2')
    // FASTEST never considers UniswapX even if protocols include it
    expect(
      resolveTradingApiQuoteRoutingType({
        tokenInChainId: 1,
        tokenOutChainId: 1,
        isWrap: false,
        isUnwrap: false,
        routingPreference: 'FASTEST',
        protocols: ['UNISWAPX_V2', 'V3'],
      }),
    ).toBe('CLASSIC')
    expect(
      resolveTradingApiQuoteRoutingType({
        tokenInChainId: 1,
        tokenOutChainId: 1,
        isWrap: false,
        isUnwrap: false,
        routingPreference: 'BEST_PRICE',
        protocols: ['V2', 'V3', 'V4'],
      }),
    ).toBe('CLASSIC')
  })

  it('URA response.routing uses finalRoutingType (WRAP/UNWRAP closed loop)', () => {
    expect(uraQuoteResponseRouting('WRAP')).toBe('WRAP')
    expect(uraQuoteResponseRouting('UNWRAP')).toBe('UNWRAP')
    expect(uraQuoteResponseRouting('CLASSIC')).toBe('CLASSIC')
    const requested = 'CLASSIC' as const
    const finalAligned = 'WRAP' as const
    expect(uraQuoteResponseRouting(finalAligned)).toBe('WRAP')
    expect(uraQuoteResponseRouting(finalAligned)).not.toBe(requested)
  })

  it('aligns invalid WRAP/UNWRAP to CLASSIC for fallthrough', () => {
    expect(alignInvalidWrapUnwrapToClassic('WRAP')).toBe('CLASSIC')
    expect(alignInvalidWrapUnwrapToClassic('UNWRAP')).toBe('CLASSIC')
    expect(alignInvalidWrapUnwrapToClassic('CLASSIC')).toBe('CLASSIC')
    expect(alignInvalidWrapUnwrapToClassic('BRIDGE')).toBe('BRIDGE')
  })

  it('aligns unavailable DUTCH_V3 to CLASSIC', () => {
    expect(alignUnavailableDutchV3ToClassic('DUTCH_V3', false)).toBe('CLASSIC')
    expect(alignUnavailableDutchV3ToClassic('DUTCH_V3', true)).toBe('DUTCH_V3')
    expect(alignUnavailableDutchV3ToClassic('CLASSIC', false)).toBe('CLASSIC')
  })

  it('loads classic/V4 pool data for fallthrough-capable routing types', () => {
    expect(needsClassicPoolDataForRouting('BRIDGE')).toBe(false)
    expect(needsClassicPoolDataForRouting('CLASSIC')).toBe(true)
    expect(needsClassicPoolDataForRouting('WRAP')).toBe(true)
    expect(needsClassicPoolDataForRouting('DUTCH_V3')).toBe(true)
    expect(isClassicCapableRoutingForPoolFetch('BRIDGE')).toBe(false)
    expect(isClassicCapableRoutingForPoolFetch('WRAP')).toBe(true)
    expect(isClassicCapableRoutingForPoolFetch('DUTCH_V3')).toBe(true)
    expect(isClassicCapableRoutingForPoolFetch('CLASSIC')).toBe(true)
  })
})
