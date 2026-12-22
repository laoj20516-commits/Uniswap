import { waitFor } from '@testing-library/react-native'
import { WETH9 } from '@uniswap/sdk-core'
import { USDC_MAINNET } from 'uniswap/src/constants/tokens'
import { SharedQueryClient } from 'uniswap/src/data/apiClients/SharedQueryClient'
import type {
  ClassicQuoteResponse,
  DutchQuoteResponse,
} from 'uniswap/src/data/apiClients/tradingApi/TradingApiClient'
import * as TradingApiClient from 'uniswap/src/data/apiClients/tradingApi/TradingApiClient'
import {
  ChainId,
  Routing,
  RoutingPreference,
  TradeType as TradingApiTradeType,
} from 'uniswap/src/data/tradingApi/__generated__/index'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { NativeCurrency } from 'uniswap/src/features/tokens/NativeCurrency'
import { useIndicativeTrade } from 'uniswap/src/features/transactions/swap/hooks/useIndicativeTrade'
import { NATIVE_ADDRESS_FOR_TRADING_API } from 'uniswap/src/features/transactions/swap/utils/tradingApi'
import { renderHook } from 'uniswap/src/test/test-utils'

const CHAIN = UniverseChainId.Mainnet
const ETH = NativeCurrency.onChain(CHAIN)
const USDC = USDC_MAINNET
const WETH = WETH9[1]!

const INPUT_RAW = '1000000000000000000'
const OUTPUT_RAW = '2000000000'

function buildClassicQuote(): ClassicQuoteResponse {
  return {
    requestId: 'preview-classic-1',
    routing: Routing.CLASSIC,
    permitData: null,
    quote: {
      chainId: ChainId._1,
      route: [],
      quoteId: 'preview-classic',
      blockNumber: '1',
      input: { amount: INPUT_RAW, token: NATIVE_ADDRESS_FOR_TRADING_API },
      output: { amount: OUTPUT_RAW, token: USDC.address },
      tradeType: TradingApiTradeType.EXACT_INPUT,
    },
  }
}

function buildDutchV2Quote(): DutchQuoteResponse {
  return {
    requestId: 'preview-dutch-1',
    routing: Routing.DUTCH_V2,
    permitData: null,
    quote: {
      orderInfo: {
        chainId: ChainId._1,
        nonce: '1',
        reactor: '0x0000000000000000000000000000000000000001',
        swapper: '0x0000000000000000000000000000000000000002',
        deadline: 1,
        input: {
          token: WETH.address,
          startAmount: INPUT_RAW,
          endAmount: INPUT_RAW,
        },
        outputs: [
          {
            token: USDC.address,
            startAmount: OUTPUT_RAW,
            endAmount: '1900000000',
            recipient: '0x0000000000000000000000000000000000000002',
          },
        ],
        cosigner: '0x0000000000000000000000000000000000000003',
      },
      encodedOrder: '0x',
      orderId: '0xhash',
    },
  }
}

const baseQuoteRequestArgs = {
  type: TradingApiTradeType.EXACT_INPUT,
  amount: INPUT_RAW,
  tokenInChainId: ChainId._1,
  tokenOutChainId: ChainId._1,
  tokenIn: NATIVE_ADDRESS_FOR_TRADING_API,
  tokenOut: USDC.address,
  swapper: '0x0000000000000000000000000000000000000002',
}

describe('useIndicativeTrade', () => {
  let fetchQuoteSpy: jest.SpyInstance

  beforeEach(() => {
    SharedQueryClient.clear()
    fetchQuoteSpy = jest.spyOn(TradingApiClient, 'fetchQuote').mockResolvedValue(buildClassicQuote())
  })

  afterEach(() => {
    fetchQuoteSpy.mockRestore()
  })

  it('should request /v1/quote with routingPreference FASTEST and no protocols', async () => {
    const { result } = renderHook(() =>
      useIndicativeTrade({
        quoteRequestArgs: baseQuoteRequestArgs,
        currencyIn: ETH,
        currencyOut: USDC,
      }),
    )

    await waitFor(() => {
      expect(result.current.trade).toBeDefined()
    })

    expect(fetchQuoteSpy).toHaveBeenCalled()
    const params = fetchQuoteSpy.mock.calls[0]?.[0] as Record<string, unknown>
    expect(params.routingPreference).toBe(RoutingPreference.FASTEST)
    expect(params.protocols).toBeUndefined()
    expect(params.type).toBe(TradingApiTradeType.EXACT_INPUT)
    expect(params.amount).toBe(INPUT_RAW)
    expect(result.current.trade?.indicative).toBe(true)
    expect(result.current.trade?.outputAmount.quotient.toString()).toBe(OUTPUT_RAW)
  })

  it('should map DUTCH_V2 startAmount fields into IndicativeTrade preview', async () => {
    fetchQuoteSpy.mockResolvedValue(buildDutchV2Quote())

    const { result } = renderHook(() =>
      useIndicativeTrade({
        quoteRequestArgs: {
          ...baseQuoteRequestArgs,
          tokenIn: WETH.address,
        },
        currencyIn: WETH,
        currencyOut: USDC,
      }),
    )

    await waitFor(() => {
      expect(result.current.trade).toBeDefined()
    })

    expect(result.current.trade?.inputAmount.quotient.toString()).toBe(INPUT_RAW)
    expect(result.current.trade?.outputAmount.quotient.toString()).toBe(OUTPUT_RAW)
  })

  it('should skip fetch when skip is true', async () => {
    const { result } = renderHook(() =>
      useIndicativeTrade({
        quoteRequestArgs: baseQuoteRequestArgs,
        currencyIn: ETH,
        currencyOut: USDC,
        skip: true,
      }),
    )

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false)
    })

    expect(fetchQuoteSpy).not.toHaveBeenCalled()
    expect(result.current.trade).toBeUndefined()
  })
})
