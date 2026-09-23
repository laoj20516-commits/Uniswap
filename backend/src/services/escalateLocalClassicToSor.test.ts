import { afterEach, describe, expect, it } from '@jest/globals'

import {
  classicQuoteDataHasExecutableCalldata,
  classicUraResponseHasNoRoute,
  classicUraResponseLacksExecutableCalldata,
  isV4OnlyClassicRequest,
  shouldEscalateEmptyLocalClassicToSor,
  shouldPropagateSorFailureWithoutLocalFallback,
} from './escalateLocalClassicToSor.js'
import type { ClassicQuoteData, QuoteRequest, URAQuoteResponse } from './quoteService.types.js'
import { isClassicUraResponse } from './uraQuoteGuards.js'

const APXUSD = '0x98a878b1cd98131b271883b390f68d2c90674665'

function makeRequest(overrides?: Partial<QuoteRequest> & { protocols?: string[] }): QuoteRequest {
  const protocols = overrides?.protocols
  const { protocols: _p, ...rest } = overrides ?? {}
  return {
    tokenIn: 'ETH',
    tokenInChainId: 1,
    tokenOut: APXUSD,
    tokenOutChainId: 1,
    amount: '1000000000000000000',
    type: 'EXACT_INPUT',
    configs: [
      {
        routingType: 'CLASSIC',
        protocols: protocols ?? ['V2', 'V3', 'V4', 'MIXED'],
        enableFeeOnTransferFeeFetching: true,
      },
    ],
    ...rest,
  }
}

function emptyClassic(): URAQuoteResponse {
  const quote: ClassicQuoteData = {
    requestId: 'r',
    quoteId: 'q',
    blockNumber: '1',
    amount: '1',
    amountDecimals: '18',
    quote: '0',
    quoteDecimals: '18',
    quoteGasAdjusted: '0',
    quoteGasAdjustedDecimals: '18',
    gasUseEstimate: '0',
    gasUseEstimateUSD: '0',
    gasPriceWei: '0',
    gasUseEstimateQuote: '0',
    gasUseEstimateQuoteDecimals: '18',
    route: [],
    routeString: '',
  }
  return {
    routing: 'CLASSIC',
    quote,
    allQuotes: [],
  }
}

function routedClassic(executable = true): URAQuoteResponse {
  const base = emptyClassic()
  if (!isClassicUraResponse(base)) {
    throw new Error('expected classic URA fixture')
  }
  base.quote.quote = '1000'
  base.quote.route = [
    [
      {
        type: 'v3-pool',
        address: '0x88e6a0c2ddd26feeb64f039a2c41296fcb3f5640',
        tokenIn: { address: 'ETH', chainId: 1, symbol: 'ETH', decimals: '18' },
        tokenOut: { address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48', chainId: 1, symbol: 'USDC', decimals: '6' },
        fee: '500',
        liquidity: '1',
        sqrtRatioX96: '1',
        tickCurrent: '1',
        amountIn: '1',
        amountOut: '1',
      },
    ],
  ]
  if (executable) {
    base.quote.methodParameters = {
      calldata: '0x1234',
      value: '0',
      to: '0x68b3465833fb72A7100000000000000000000000',
    }
  }
  return base
}

describe('escalateLocalClassicToSor', () => {
  const env = process.env

  afterEach(() => {
    process.env = { ...env }
  })

  it('should detect empty classic routes', () => {
    expect(classicUraResponseHasNoRoute(emptyClassic())).toBe(true)
    expect(classicUraResponseHasNoRoute(routedClassic())).toBe(false)
  })

  it('should detect missing executable calldata on routed classics', () => {
    expect(classicQuoteDataHasExecutableCalldata(routedClassic(true).quote as ClassicQuoteData)).toBe(true)
    expect(classicUraResponseLacksExecutableCalldata(routedClassic(false))).toBe(true)
    expect(classicUraResponseLacksExecutableCalldata(routedClassic(true))).toBe(false)
  })

  it('should escalate empty V4/MIXED classic to SOR when not Anvil local-first', () => {
    delete process.env.REACT_APP_LOCAL_ANVIL_FORK
    delete process.env.RPC_LOCAL_NODE_EXCLUSIVE
    process.env.USE_LOCAL_ONLY = 'false'
    process.env.QUOTE_USE_SUBGRAPH_FIRST = 'true'
    expect(shouldEscalateEmptyLocalClassicToSor(makeRequest(), emptyClassic())).toBe(true)
  })

  it('should not escalate when local already found an executable route', () => {
    process.env.USE_LOCAL_ONLY = 'false'
    process.env.QUOTE_USE_SUBGRAPH_FIRST = 'true'
    expect(shouldEscalateEmptyLocalClassicToSor(makeRequest(), routedClassic(true))).toBe(false)
  })

  it('should escalate non-executable routed classics (mixed V4 encode gap)', () => {
    delete process.env.REACT_APP_LOCAL_ANVIL_FORK
    delete process.env.RPC_LOCAL_NODE_EXCLUSIVE
    process.env.USE_LOCAL_ONLY = 'false'
    process.env.QUOTE_USE_SUBGRAPH_FIRST = 'true'
    expect(shouldEscalateEmptyLocalClassicToSor(makeRequest(), routedClassic(false))).toBe(true)
  })

  it('should not escalate non-executable classics when requireExecutableCalldata is false', () => {
    delete process.env.REACT_APP_LOCAL_ANVIL_FORK
    delete process.env.RPC_LOCAL_NODE_EXCLUSIVE
    process.env.USE_LOCAL_ONLY = 'false'
    process.env.QUOTE_USE_SUBGRAPH_FIRST = 'true'
    expect(
      shouldEscalateEmptyLocalClassicToSor(makeRequest(), routedClassic(false), {
        requireExecutableCalldata: false,
      }),
    ).toBe(false)
  })

  it('should escalate non-executable classics on Anvil exclusive local-first', () => {
    process.env.REACT_APP_LOCAL_ANVIL_FORK = 'true'
    process.env.RPC_LOCAL_NODE_EXCLUSIVE = '1'
    delete process.env.QUOTE_ANVIL_LOCAL_FIRST
    delete process.env.QUOTE_ANVIL_E2E_FAST_PATH
    expect(shouldEscalateEmptyLocalClassicToSor(makeRequest(), routedClassic(false))).toBe(true)
  })

  it('should not escalate when protocols omit V4 and MIXED', () => {
    process.env.USE_LOCAL_ONLY = 'false'
    process.env.QUOTE_USE_SUBGRAPH_FIRST = 'false'
    expect(
      shouldEscalateEmptyLocalClassicToSor(makeRequest({ protocols: ['V2', 'V3'] }), emptyClassic()),
    ).toBe(false)
  })

  it('should not escalate USD spot classics (empty route is expected)', () => {
    process.env.USE_LOCAL_ONLY = 'false'
    process.env.QUOTE_USE_SUBGRAPH_FIRST = 'true'
    delete process.env.REACT_APP_LOCAL_ANVIL_FORK
    delete process.env.RPC_LOCAL_NODE_EXCLUSIVE
    expect(
      shouldEscalateEmptyLocalClassicToSor(makeRequest({ isUSDQuote: true }), emptyClassic()),
    ).toBe(false)
  })

  it('should not escalate empty routes on Anvil exclusive local-first', () => {
    process.env.REACT_APP_LOCAL_ANVIL_FORK = 'true'
    process.env.RPC_LOCAL_NODE_EXCLUSIVE = '1'
    delete process.env.QUOTE_ANVIL_LOCAL_FIRST
    delete process.env.QUOTE_ANVIL_E2E_FAST_PATH
    expect(shouldEscalateEmptyLocalClassicToSor(makeRequest(), emptyClassic())).toBe(false)
  })

  it('does not escalate cross-chain CLASSIC configs (aligned to BRIDGE in generateQuote)', () => {
    expect(
      shouldEscalateEmptyLocalClassicToSor(
        makeRequest({ tokenInChainId: 1, tokenOutChainId: 42161 }),
        emptyClassic(),
      ),
    ).toBe(false)
  })

  it('should detect V4-only classic requests', () => {
    expect(isV4OnlyClassicRequest(makeRequest({ protocols: ['V4'] }))).toBe(true)
    expect(isV4OnlyClassicRequest(makeRequest({ protocols: ['V2', 'V3', 'V4'] }))).toBe(false)
  })

  it('should propagate SOR failure without local fallback for V4-only and cross-chain', () => {
    expect(shouldPropagateSorFailureWithoutLocalFallback(makeRequest({ protocols: ['V4'] }))).toBe(true)
    expect(
      shouldPropagateSorFailureWithoutLocalFallback(makeRequest({ tokenInChainId: 1, tokenOutChainId: 10 })),
    ).toBe(true)
    expect(shouldPropagateSorFailureWithoutLocalFallback(makeRequest({ protocols: ['V2', 'V3'] }))).toBe(false)
  })
})
