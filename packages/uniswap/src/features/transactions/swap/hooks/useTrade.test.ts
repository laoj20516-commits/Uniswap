import { waitFor } from '@testing-library/react-native'
import { CurrencyAmount, TradeType, WETH9 } from '@uniswap/sdk-core'
import { encodeSqrtRatioX96 } from '@laotl5342/v3-sdk'
import { USDC_MAINNET } from 'uniswap/src/constants/tokens'
import { SharedQueryClient } from 'uniswap/src/data/apiClients/SharedQueryClient'
import type {
  ClassicQuoteResponse,
  DiscriminatedQuoteResponse,
} from 'uniswap/src/data/apiClients/tradingApi/TradingApiClient'
import * as TradingApiClient from 'uniswap/src/data/apiClients/tradingApi/TradingApiClient'
import {
  ChainId,
  ProtocolItems,
  Routing,
  TradeType as TradingApiTradeType,
} from 'uniswap/src/data/tradingApi/__generated__/index'
import type { V3PoolInRoute } from 'uniswap/src/data/tradingApi/__generated__/models/V3PoolInRoute'
import { FeeType, type GasEstimateEip1559 } from 'uniswap/src/data/tradingApi/types'
import type { TradingApiClassicQuote } from 'uniswap/src/data/tradingApi/types/tradingApiClassicQuote'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { DEFAULT_GAS_STRATEGY } from 'uniswap/src/features/gas/hooks'
import { NativeCurrency } from 'uniswap/src/features/tokens/NativeCurrency'
import { STABLECOIN_AMOUNT_OUT } from 'uniswap/src/features/transactions/hooks/spotPrice'
import { useTrade } from 'uniswap/src/features/transactions/swap/hooks/useTrade'
import { ClassicTrade } from 'uniswap/src/features/transactions/swap/types/trade'
import { isClassic } from 'uniswap/src/features/transactions/swap/utils/routing'
import { NATIVE_ADDRESS_FOR_TRADING_API } from 'uniswap/src/features/transactions/swap/utils/tradingApi'
import { renderHook } from 'uniswap/src/test/test-utils'

const CHAIN = UniverseChainId.Mainnet
const ETH = NativeCurrency.onChain(CHAIN)
const USDC = USDC_MAINNET
const WETH = WETH9[1]!

const INPUT_RAW = '1000000000000000000'
const OUTPUT_RAW = '2000000000'
/** Matches {@link createMockClassicEthUsdcPriceTrade} / USD spot API legs (1 ETH → 3000 USDC). */
const USD_SPOT_ETH_IN_RAW = '1000000000000000000'
const USD_SPOT_USDC_OUT_RAW = '3000000000'
const USD_SPOT_STABLE_OUT = STABLECOIN_AMOUNT_OUT[CHAIN]

function buildGasEstimate(): GasEstimateEip1559 {
  return {
    type: FeeType.EIP1559,
    strategy: DEFAULT_GAS_STRATEGY,
    maxFeePerGas: '30000000000',
    maxPriorityFeePerGas: '2000000000',
    gasLimit: '200000',
    gasFee: '1000000000000000',
  }
}

/**
 * Single-hop WETH → USDC v3 segment. Import `V3PoolInRoute` from the generated model path so it matches
 * `ClassicQuote.route` (that file re-exports `@uniswap/trading-api-route-types` — same runtime shape, one TS identity).
 */
function buildV3EthToUsdcHop(): V3PoolInRoute {
  const sqrtRatioX96 = encodeSqrtRatioX96(1, 1).toString()
  return {
    type: 'v3-pool',
    fee: '500',
    sqrtRatioX96,
    liquidity: '1000000000000000000',
    tickCurrent: '0',
    tokenIn: {
      address: WETH.address,
      chainId: CHAIN,
      symbol: 'WETH',
      decimals: '18',
    },
    tokenOut: {
      address: USDC.address,
      chainId: CHAIN,
      symbol: 'USDC',
      decimals: '6',
    },
    amountIn: INPUT_RAW,
    amountOut: OUTPUT_RAW,
  }
}

function buildClassicQuoteBase(tradeType: TradingApiTradeType): TradingApiClassicQuote {
  return {
    chainId: ChainId._1,
    route: [[buildV3EthToUsdcHop()]],
    routeString: 'WETH -> USDC',
    quoteId:
      tradeType === TradingApiTradeType.EXACT_INPUT ? 'test-quote-1' : 'test-quote-exact-out',
    blockNumber: '1',
    gasUseEstimate: '150000',
    gasPrice: '30000000000',
    gasEstimates: [buildGasEstimate()],
    input: { amount: INPUT_RAW, token: NATIVE_ADDRESS_FOR_TRADING_API },
    output: { amount: OUTPUT_RAW, token: USDC.address },
    tradeType,
  }
}

function buildClassicEthToUsdcQuote(): ClassicQuoteResponse {
  return {
    requestId: 'test-req-1',
    routing: Routing.CLASSIC,
    permitData: null,
    quote: buildClassicQuoteBase(TradingApiTradeType.EXACT_INPUT),
  }
}

/** Same route amounts as {@link buildClassicEthToUsdcQuote}; API trade type EXACT_OUTPUT for output-exact swaps. */
function buildClassicEthToUsdcQuoteExactOutput(): ClassicQuoteResponse {
  return {
    requestId: 'test-req-exact-out',
    routing: Routing.CLASSIC,
    permitData: null,
    quote: buildClassicQuoteBase(TradingApiTradeType.EXACT_OUTPUT),
  }
}

function buildClassicEmptyRouteQuote(): ClassicQuoteResponse {
  const emptyRoute: TradingApiClassicQuote['route'] = []
  return {
    requestId: 'test-req-empty-route',
    routing: Routing.CLASSIC,
    permitData: null,
    quote: {
      chainId: ChainId._1,
      route: emptyRoute,
      quoteId: 'test-quote-empty',
      blockNumber: '1',
    },
  }
}

/** Empty `route`, amounts on quote body — same shape as production USD spot / {@link useUSDCPrice}. */
function buildUsdSpotEthUsdcQuoteExactOutput(): ClassicQuoteResponse {
  return {
    requestId: 'usd-spot-exact-out',
    routing: Routing.CLASSIC,
    permitData: null,
    quote: {
      chainId: ChainId._1,
      route: [],
      quoteId: 'usd-spot-exact-out',
      blockNumber: '1',
      input: { amount: USD_SPOT_ETH_IN_RAW, token: NATIVE_ADDRESS_FOR_TRADING_API },
      output: { amount: USD_SPOT_USDC_OUT_RAW, token: USDC.address },
      tradeType: TradingApiTradeType.EXACT_OUTPUT,
    },
  }
}

describe('useTrade', () => {
  let fetchQuoteSpy: jest.SpyInstance

  beforeEach(() => {
    SharedQueryClient.clear()
    fetchQuoteSpy = jest
      .spyOn(TradingApiClient, 'fetchQuote')
      .mockResolvedValue(buildClassicEthToUsdcQuote())
  })

  afterEach(() => {
    fetchQuoteSpy.mockRestore()
  })

  it('should not call fetchQuote when skip is true', async () => {
    const amount = CurrencyAmount.fromRawAmount(ETH, INPUT_RAW)
    renderHook(() =>
      useTrade({
        amountSpecified: amount,
        otherCurrency: USDC,
        tradeType: TradeType.EXACT_INPUT,
        skip: true,
        selectedProtocols: undefined,
        isDebouncing: false,
      }),
    )
    await waitFor(() => {
      expect(fetchQuoteSpy).not.toHaveBeenCalled()
    })
  })

  it('should not call fetchQuote when amount is zero', async () => {
    const amount = CurrencyAmount.fromRawAmount(ETH, '0')
    renderHook(() =>
      useTrade({
        amountSpecified: amount,
        otherCurrency: USDC,
        tradeType: TradeType.EXACT_INPUT,
        skip: false,
        selectedProtocols: undefined,
        isDebouncing: false,
      }),
    )
    await waitFor(() => {
      expect(fetchQuoteSpy).not.toHaveBeenCalled()
    })
  })

  it('should not call fetchQuote when input and output currencies are the same', async () => {
    const amount = CurrencyAmount.fromRawAmount(USDC, '1000000')
    renderHook(() =>
      useTrade({
        amountSpecified: amount,
        otherCurrency: USDC,
        tradeType: TradeType.EXACT_INPUT,
        skip: false,
        selectedProtocols: undefined,
        isDebouncing: false,
      }),
    )
    await waitFor(() => {
      expect(fetchQuoteSpy).not.toHaveBeenCalled()
    })
  })

  it('should return a validated classic trade for EXACT_INPUT native ETH → USDC when the Trading API returns a matching CLASSIC quote', async () => {
    const amount = CurrencyAmount.fromRawAmount(ETH, INPUT_RAW)
    const { result } = renderHook(() =>
      useTrade({
        amountSpecified: amount,
        otherCurrency: USDC,
        tradeType: TradeType.EXACT_INPUT,
        skip: false,
        selectedProtocols: undefined,
        isDebouncing: false,
      }),
    )

    await waitFor(() => {
      expect(result.current.trade).not.toBeNull()
    })

    expect(fetchQuoteSpy).toHaveBeenCalled()
    expect(result.current.error).toBeNull()
    expect(result.current.trade?.inputAmount.quotient.toString()).toBe(INPUT_RAW)
    expect(result.current.trade?.outputAmount.quotient.toString()).toBe(OUTPUT_RAW)
    expect(result.current.gasEstimates?.activeEstimate?.strategy).toEqual(DEFAULT_GAS_STRATEGY)
  })

  it('should surface Unable to validate trade when CLASSIC quote has no routable hops', async () => {
    fetchQuoteSpy.mockResolvedValue(buildClassicEmptyRouteQuote())

    const amount = CurrencyAmount.fromRawAmount(ETH, INPUT_RAW)
    const { result } = renderHook(() =>
      useTrade({
        amountSpecified: amount,
        otherCurrency: USDC,
        tradeType: TradeType.EXACT_INPUT,
        skip: false,
        selectedProtocols: undefined,
        isDebouncing: false,
      }),
    )

    await waitFor(() => {
      expect(result.current.error?.message).toBe('Unable to validate trade')
    })

    expect(result.current.trade).toBeNull()
  })

  it('should return null trade when the API response has no quote payload', async () => {
    fetchQuoteSpy.mockResolvedValue({
      requestId: 'x',
      routing: Routing.CLASSIC,
      permitData: null,
    } as unknown as DiscriminatedQuoteResponse)

    const amount = CurrencyAmount.fromRawAmount(ETH, INPUT_RAW)
    const { result } = renderHook(() =>
      useTrade({
        amountSpecified: amount,
        otherCurrency: USDC,
        tradeType: TradeType.EXACT_INPUT,
        skip: false,
        selectedProtocols: undefined,
        isDebouncing: false,
      }),
    )

    await waitFor(() => {
      expect(result.current.trade).toBeNull()
    })
  })

  it('should return a validated classic trade for EXACT_OUTPUT (exact USDC out, variable ETH in)', async () => {
    fetchQuoteSpy.mockResolvedValue(buildClassicEthToUsdcQuoteExactOutput())

    const amountOut = CurrencyAmount.fromRawAmount(USDC, OUTPUT_RAW)
    const { result } = renderHook(() =>
      useTrade({
        amountSpecified: amountOut,
        otherCurrency: ETH,
        tradeType: TradeType.EXACT_OUTPUT,
        skip: false,
        selectedProtocols: undefined,
        isDebouncing: false,
      }),
    )

    await waitFor(() => {
      expect(result.current.trade).not.toBeNull()
    })

    expect(fetchQuoteSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        type: TradingApiTradeType.EXACT_OUTPUT,
        amount: OUTPUT_RAW,
        tokenIn: NATIVE_ADDRESS_FOR_TRADING_API,
        tokenOut: USDC.address,
      }),
    )
    expect(result.current.error).toBeNull()
    expect(result.current.trade?.tradeType).toBe(TradeType.EXACT_OUTPUT)
    expect(result.current.trade?.outputAmount.quotient.toString()).toBe(OUTPUT_RAW)
    expect(result.current.trade?.inputAmount.quotient.toString()).toBe(INPUT_RAW)
  })

  it('should keep isLoading true after the quote resolves while isDebouncing is true, then clear when debouncing ends', async () => {
    const amount = CurrencyAmount.fromRawAmount(ETH, INPUT_RAW)
    let isDebouncing = true
    const { result, rerender } = renderHook(() =>
      useTrade({
        amountSpecified: amount,
        otherCurrency: USDC,
        tradeType: TradeType.EXACT_INPUT,
        skip: false,
        selectedProtocols: undefined,
        isDebouncing,
      }),
    )

    await waitFor(() => {
      expect(result.current.trade).not.toBeNull()
    })
    expect(result.current.isLoading).toBe(true)

    isDebouncing = false
    rerender()

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false)
    })
    expect(result.current.trade).not.toBeNull()
  })

  it('should send isUSDQuote on the wire with USD-quote routing (no auto-slippage; V2/V3/V4 only) when isUSDQuote is true', async () => {
    const amount = CurrencyAmount.fromRawAmount(ETH, INPUT_RAW)
    const { result } = renderHook(() =>
      useTrade({
        amountSpecified: amount,
        otherCurrency: USDC,
        tradeType: TradeType.EXACT_INPUT,
        skip: false,
        selectedProtocols: undefined,
        isDebouncing: false,
        isUSDQuote: true,
      }),
    )

    await waitFor(() => {
      expect(result.current.trade).not.toBeNull()
    })

    const quoteParams = fetchQuoteSpy.mock.calls[0]?.[0]
    expect(quoteParams).toEqual(expect.objectContaining({ isUSDQuote: true }))
    expect(quoteParams?.type).toBe(TradingApiTradeType.EXACT_INPUT)
    expect([...(quoteParams?.protocols ?? [])].sort()).toEqual(
      [ProtocolItems.V2, ProtocolItems.V3, ProtocolItems.V4].sort(),
    )
    expect(quoteParams).not.toHaveProperty('autoSlippage')
    expect(quoteParams).not.toHaveProperty('slippageTolerance')
    expect(quoteParams).not.toHaveProperty('hooksOptions')
    expect(result.current.error).toBeNull()
    expect(result.current.isIndicativeLoading).toBe(false)
  })

  it('should return validated synthetic classic trade for isUSDQuote EXACT_OUTPUT (same wiring as useUSDCPrice)', async () => {
    fetchQuoteSpy.mockResolvedValue(buildUsdSpotEthUsdcQuoteExactOutput())

    const { result } = renderHook(() =>
      useTrade({
        amountSpecified: USD_SPOT_STABLE_OUT,
        otherCurrency: ETH,
        tradeType: TradeType.EXACT_OUTPUT,
        skip: false,
        selectedProtocols: undefined,
        isDebouncing: false,
        isUSDQuote: true,
      }),
    )

    await waitFor(() => {
      expect(result.current.trade).not.toBeNull()
    })

    const quoteParams = fetchQuoteSpy.mock.calls[0]?.[0]
    expect(quoteParams).toEqual(
      expect.objectContaining({
        isUSDQuote: true,
        type: TradingApiTradeType.EXACT_OUTPUT,
        amount: USD_SPOT_STABLE_OUT.quotient.toString(),
        tokenIn: NATIVE_ADDRESS_FOR_TRADING_API,
        tokenOut: USDC.address,
      }),
    )
    expect([...(quoteParams?.protocols ?? [])].sort()).toEqual(
      [ProtocolItems.V2, ProtocolItems.V3, ProtocolItems.V4].sort(),
    )
    expect(quoteParams).not.toHaveProperty('autoSlippage')
    expect(quoteParams).not.toHaveProperty('slippageTolerance')
    expect(quoteParams).not.toHaveProperty('hooksOptions')

    expect(result.current.error).toBeNull()
    expect(result.current.isIndicativeLoading).toBe(false)
    expect(result.current.trade?.tradeType).toBe(TradeType.EXACT_OUTPUT)
    expect(isClassic(result.current.trade!)).toBe(true)
    expect(result.current.trade).toBeInstanceOf(ClassicTrade)
    const classicTrade = result.current.trade as ClassicTrade
    expect(classicTrade.inputAmount.quotient.toString()).toBe(USD_SPOT_ETH_IN_RAW)
    expect(classicTrade.outputAmount.quotient.toString()).toBe(USD_SPOT_USDC_OUT_RAW)
    expect(classicTrade.routes[0]?.midPrice.baseCurrency.equals(ETH)).toBe(true)
    expect(classicTrade.routes[0]?.midPrice.quoteCurrency.equals(USDC)).toBe(true)
    const oneEth = CurrencyAmount.fromRawAmount(ETH, USD_SPOT_ETH_IN_RAW)
    expect(classicTrade.routes[0]?.midPrice.quote(oneEth)?.quotient.toString()).toBe(
      USD_SPOT_USDC_OUT_RAW,
    )
  })
})
