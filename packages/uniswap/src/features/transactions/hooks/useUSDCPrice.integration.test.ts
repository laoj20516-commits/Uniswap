/**
 * useUSDCPrice ↔ useTrade ↔ Trading API (fetchQuote spy).
 * Integration: real hook stack + quote validation; no live HTTP.
 */
import { waitFor } from '@testing-library/react-native'
import { CurrencyAmount } from '@uniswap/sdk-core'
import { encodeSqrtRatioX96 } from '@laotl5342/v3-sdk'
import { USDC_SOLANA } from 'uniswap/src/constants/tokens'
import { SharedQueryClient } from 'uniswap/src/data/apiClients/SharedQueryClient'
import type { ClassicQuoteResponse } from 'uniswap/src/data/apiClients/tradingApi/TradingApiClient'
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
import {
  canFetchUsdSpotPriceViaTradingApi,
  getSpotPriceStablecoinAmount,
} from 'uniswap/src/features/transactions/hooks/spotPrice'
import { useUSDCPrice } from 'uniswap/src/features/transactions/hooks/useUSDCPrice'
import { NATIVE_ADDRESS_FOR_TRADING_API } from 'uniswap/src/features/transactions/swap/utils/tradingApi'
import { renderHook } from 'uniswap/src/test/test-utils'
import { wrappedNativeCurrency } from 'uniswap/src/utils/currency'

const SOLANA_CHAIN = UniverseChainId.Solana
const SOL = NativeCurrency.onChain(SOLANA_CHAIN)
const USDC = USDC_SOLANA
const WSOL = wrappedNativeCurrency(SOLANA_CHAIN)

/** Matches mocked route: 1 SOL in → 3000 USDC out (6 decimals). */
const INPUT_RAW = '1000000000'
const OUTPUT_RAW = '3000000000'
const SPOT_USDC_OUT = getSpotPriceStablecoinAmount(SOLANA_CHAIN)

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

function buildV3SolToUsdcHop(): V3PoolInRoute {
  const sqrtRatioX96 = encodeSqrtRatioX96(1, 1).toString()
  return {
    type: 'v3-pool',
    fee: '500',
    sqrtRatioX96,
    liquidity: '1000000000000000000',
    tickCurrent: '0',
    tokenIn: {
      address: WSOL.address,
      chainId: SOLANA_CHAIN,
      symbol: 'WSOL',
      decimals: '9',
    },
    tokenOut: {
      address: USDC.address,
      chainId: SOLANA_CHAIN,
      symbol: 'USDC',
      decimals: '6',
    },
    amountIn: INPUT_RAW,
    amountOut: OUTPUT_RAW,
  }
}

function buildClassicSolToUsdcQuoteExactOutput(): ClassicQuoteResponse {
  const quote: TradingApiClassicQuote = {
    chainId: ChainId._101,
    route: [[buildV3SolToUsdcHop()]],
    routeString: 'WSOL -> USDC',
    quoteId: 'test-solana-usd-spot',
    blockNumber: '1',
    gasUseEstimate: '150000',
    gasPrice: '30000000000',
    gasEstimates: [buildGasEstimate()],
    input: { amount: INPUT_RAW, token: NATIVE_ADDRESS_FOR_TRADING_API },
    output: { amount: OUTPUT_RAW, token: USDC.address },
    tradeType: TradingApiTradeType.EXACT_OUTPUT,
  }
  return {
    requestId: 'test-solana-req',
    routing: Routing.CLASSIC,
    permitData: null,
    quote,
  }
}

describe('useUSDCPrice integration (Solana USD spot)', () => {
  let fetchQuoteSpy: jest.SpyInstance

  beforeEach(() => {
    SharedQueryClient.clear()
    fetchQuoteSpy = jest
      .spyOn(TradingApiClient, 'fetchQuote')
      .mockResolvedValue(buildClassicSolToUsdcQuoteExactOutput())
  })

  afterEach(() => {
    fetchQuoteSpy.mockRestore()
  })

  it('should treat Solana as Trading-API-eligible for USD spot', () => {
    expect(canFetchUsdSpotPriceViaTradingApi(SOLANA_CHAIN)).toBe(true)
  })

  it('should request isUSDQuote EXACT_OUTPUT on Solana and derive SOL/USDC price from classic trade', async () => {
    const { result } = await renderHook(() => useUSDCPrice(SOL))

    await waitFor(() => {
      expect(result.current.price).toBeDefined()
    })

    expect(fetchQuoteSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        isUSDQuote: true,
        type: TradingApiTradeType.EXACT_OUTPUT,
        amount: SPOT_USDC_OUT.quotient.toString(),
        tokenIn: NATIVE_ADDRESS_FOR_TRADING_API,
        tokenOut: USDC.address,
        tokenInChainId: SOLANA_CHAIN,
        tokenOutChainId: SOLANA_CHAIN,
      }),
    )

    const quoteParams = fetchQuoteSpy.mock.calls[0]?.[0]
    expect([...(quoteParams?.protocols ?? [])].sort()).toEqual(
      [ProtocolItems.V2, ProtocolItems.V3, ProtocolItems.V4].sort(),
    )
    expect(quoteParams).not.toHaveProperty('autoSlippage')
    expect(quoteParams).not.toHaveProperty('slippageTolerance')

    expect(result.current.isLoading).toBe(false)
    expect(result.current.price?.baseCurrency.equals(SOL)).toBe(true)
    expect(result.current.price?.quoteCurrency.equals(USDC)).toBe(true)

    const oneSol = CurrencyAmount.fromRawAmount(SOL, '1000000000')
    const quotedUsdc = result.current.price?.quote(oneSol)
    expect(quotedUsdc?.currency.equals(USDC)).toBe(true)
    expect(quotedUsdc?.quotient.toString()).toBe('3000000000')
  })

  it('should return 1:1 price for Solana USDC without calling fetchQuote', async () => {
    const { result } = await renderHook(() => useUSDCPrice(USDC))

    expect(result.current.isLoading).toBe(false)
    expect(result.current.price?.toSignificant(6)).toBe('1')
    await waitFor(() => {
      expect(fetchQuoteSpy).not.toHaveBeenCalled()
    })
  })
})
