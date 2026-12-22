import { TradeType, WETH9 } from '@uniswap/sdk-core'
import { encodeSqrtRatioX96 } from '@laotl5342/v3-sdk'
import { USDC_MAINNET } from 'uniswap/src/constants/tokens'
import type { ClassicQuoteResponse } from 'uniswap/src/data/apiClients/tradingApi/TradingApiClient'
import {
  ChainId,
  HooksOptions,
  ProtocolItems,
  Routing,
  RoutingPreference,
  TradeType as TradingApiTradeType,
} from 'uniswap/src/data/tradingApi/__generated__'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { FeatureFlags } from 'uniswap/src/features/gating/flags'
import { useFeatureFlag } from 'uniswap/src/features/gating/hooks'
import { NativeCurrency } from 'uniswap/src/features/tokens/NativeCurrency'
import { STABLECOIN_AMOUNT_OUT } from 'uniswap/src/features/transactions/hooks/spotPrice'
import { ClassicTrade } from 'uniswap/src/features/transactions/swap/types/trade'
import {
  FrontendSupportedProtocol,
  useProtocolsForChain,
} from 'uniswap/src/features/transactions/swap/utils/protocols'
import {
  NATIVE_ADDRESS_FOR_TRADING_API,
  computeRoutes,
  createSyntheticClassicTradeForUsdSpot,
  transformTradingApiResponseToTrade,
  useQuoteRoutingParams,
} from 'uniswap/src/features/transactions/swap/utils/tradingApi'
import { TWENTY_MINUTES_FROM_NOW } from 'uniswap/src/test/fixtures/transactions/classicTrade'
import { renderHook } from 'uniswap/src/test/test-utils'

jest.mock('uniswap/src/features/gating/hooks', () => ({
  useFeatureFlag: jest.fn(),
}))
jest.mock('uniswap/src/features/transactions/swap/utils/protocols', () => ({
  useProtocolsForChain: jest.fn((protocols) => protocols),
  DEFAULT_PROTOCOL_OPTIONS: jest.requireActual(
    'uniswap/src/features/transactions/swap/utils/protocols',
  ).DEFAULT_PROTOCOL_OPTIONS,
  FrontendSupportedProtocol: jest.requireActual(
    'uniswap/src/features/transactions/swap/utils/protocols',
  ).FrontendSupportedProtocol,
}))

const mockUseFeatureFlag = useFeatureFlag as jest.Mock
const mockUseProtocolsForChain = useProtocolsForChain as jest.Mock

describe('useQuoteRoutingParams', () => {
  const tokenInChainId = UniverseChainId.Mainnet
  const tokenOutChainId = UniverseChainId.Mainnet
  const defaultProtocols: FrontendSupportedProtocol[] = [
    ProtocolItems.V2,
    ProtocolItems.V3,
    ProtocolItems.V4,
  ]

  beforeEach(() => {
    // Reset mocks before each test
    mockUseFeatureFlag.mockClear()
    mockUseProtocolsForChain.mockImplementation((protocols) => protocols) // Reset to default mock behavior
  })

  it('should return only V2, V3, V4 protocols for USD quotes and no hooksOptions', () => {
    const { result } = renderHook(() =>
      useQuoteRoutingParams({
        selectedProtocols: defaultProtocols,
        tokenInChainId,
        tokenOutChainId,
        isUSDQuote: true,
        isV4HookPoolsEnabled: true,
      }),
    )
    expect(result.current).toEqual({
      protocols: [ProtocolItems.V2, ProtocolItems.V3, ProtocolItems.V4],
    })
  })

  it('should return BEST_PRICE routingPreference for bridging quotes', () => {
    const { result } = renderHook(() =>
      useQuoteRoutingParams({
        selectedProtocols: defaultProtocols,
        tokenInChainId: UniverseChainId.Mainnet,
        tokenOutChainId: UniverseChainId.ArbitrumOne,
        isV4HookPoolsEnabled: true,
      }),
    )
    expect(result.current).toEqual({
      routingPreference: RoutingPreference.BEST_PRICE,
    })
  })

  describe('when SwapSettingsV4HooksToggle FF is OFF', () => {
    beforeEach(() => {
      mockUseFeatureFlag.mockImplementation((flag: FeatureFlags) => {
        if (flag === FeatureFlags.SwapSettingsV4HooksToggle) {
          return false
        }
        return false // Default mock value for other flags
      })
    })

    it('should return the protocols returned by useProtocolsForChain', () => {
      const selectedProtocols: FrontendSupportedProtocol[] = [ProtocolItems.V2, ProtocolItems.V3]
      mockUseProtocolsForChain.mockImplementation(() => selectedProtocols) // Mock specific return value

      const { result } = renderHook(() =>
        useQuoteRoutingParams({
          selectedProtocols,
          tokenInChainId,
          tokenOutChainId,
          isV4HookPoolsEnabled: true,
        }),
      )

      expect(mockUseProtocolsForChain).toHaveBeenCalledWith(selectedProtocols, tokenInChainId)
      expect(result.current).toEqual({
        protocols: selectedProtocols,
        routingPreference: RoutingPreference.BEST_PRICE,
      })
    })

    it('should handle empty selectedProtocols', () => {
      const selectedProtocols: FrontendSupportedProtocol[] = []
      mockUseProtocolsForChain.mockImplementation(() => selectedProtocols)

      const { result } = renderHook(() =>
        useQuoteRoutingParams({
          selectedProtocols,
          tokenInChainId,
          tokenOutChainId,
          isV4HookPoolsEnabled: true,
        }),
      )

      expect(mockUseProtocolsForChain).toHaveBeenCalledWith(selectedProtocols, tokenInChainId)
      expect(result.current).toEqual({
        protocols: selectedProtocols,
        routingPreference: RoutingPreference.BEST_PRICE,
      })
    })
  })

  describe('when SwapSettingsV4HooksToggle FF is ON', () => {
    beforeEach(() => {
      mockUseFeatureFlag.mockImplementation((flag: FeatureFlags) => {
        return flag === FeatureFlags.SwapSettingsV4HooksToggle
      })
    })

    describe('and isV4HookPoolsEnabled is true', () => {
      const isV4HookPoolsEnabled = true

      it('should return V4_HOOKS_INCLUSIVE for hooksOptions if V4 is already in protocols', () => {
        const selectedProtocols: FrontendSupportedProtocol[] = [
          ProtocolItems.V2,
          ProtocolItems.V3,
          ProtocolItems.V4,
        ]
        // eslint-disable-next-line max-nested-callbacks
        mockUseProtocolsForChain.mockImplementation(() => selectedProtocols)

        // eslint-disable-next-line max-nested-callbacks
        const { result } = renderHook(() =>
          useQuoteRoutingParams({
            selectedProtocols,
            tokenInChainId,
            tokenOutChainId,
            isV4HookPoolsEnabled,
          }),
        )

        expect(mockUseProtocolsForChain).toHaveBeenCalledWith(selectedProtocols, tokenInChainId)
        expect(result.current).toEqual({
          protocols: selectedProtocols,
          hooksOptions: HooksOptions.V4_HOOKS_INCLUSIVE,
          routingPreference: RoutingPreference.BEST_PRICE,
        })
      })

      it('should add V4 to protocols and return V4_HOOKS_ONLY for hooksOptions if V4 is not in protocols', () => {
        const selectedProtocols: FrontendSupportedProtocol[] = [ProtocolItems.V2, ProtocolItems.V3]
        const expectedProtocols = [ProtocolItems.V2, ProtocolItems.V3, ProtocolItems.V4]
        // eslint-disable-next-line max-nested-callbacks
        mockUseProtocolsForChain.mockImplementation(() => selectedProtocols) // Original protocols without V4

        // eslint-disable-next-line max-nested-callbacks
        const { result } = renderHook(() =>
          useQuoteRoutingParams({
            selectedProtocols,
            tokenInChainId,
            tokenOutChainId,
            isV4HookPoolsEnabled,
          }),
        )

        expect(mockUseProtocolsForChain).toHaveBeenCalledWith(selectedProtocols, tokenInChainId)
        expect(result.current).toEqual({
          protocols: expectedProtocols, // V4 is added
          hooksOptions: HooksOptions.V4_HOOKS_ONLY,
          routingPreference: RoutingPreference.BEST_PRICE,
        })
      })
    })

    describe('and isV4HookPoolsEnabled is false', () => {
      const isV4HookPoolsEnabled = false

      it('should return the original protocols and V4_NO_HOOKS for hooksOptions', () => {
        const selectedProtocols: FrontendSupportedProtocol[] = [
          ProtocolItems.V2,
          ProtocolItems.V3,
          ProtocolItems.V4,
        ]
        // eslint-disable-next-line max-nested-callbacks
        mockUseProtocolsForChain.mockImplementation(() => selectedProtocols)

        // eslint-disable-next-line max-nested-callbacks
        const { result } = renderHook(() =>
          useQuoteRoutingParams({
            selectedProtocols,
            tokenInChainId,
            tokenOutChainId,
            isV4HookPoolsEnabled,
          }),
        )

        expect(mockUseProtocolsForChain).toHaveBeenCalledWith(selectedProtocols, tokenInChainId)
        expect(result.current).toEqual({
          protocols: selectedProtocols,
          hooksOptions: HooksOptions.V4_NO_HOOKS,
          routingPreference: RoutingPreference.BEST_PRICE,
        })
      })

      it('should return the original protocols (without V4) and V4_NO_HOOKS for hooksOptions', () => {
        const selectedProtocols: FrontendSupportedProtocol[] = [ProtocolItems.V2, ProtocolItems.V3]
        // eslint-disable-next-line max-nested-callbacks
        mockUseProtocolsForChain.mockImplementation(() => selectedProtocols)

        // eslint-disable-next-line max-nested-callbacks
        const { result } = renderHook(() =>
          useQuoteRoutingParams({
            selectedProtocols,
            tokenInChainId,
            tokenOutChainId,
            isV4HookPoolsEnabled,
          }),
        )

        expect(mockUseProtocolsForChain).toHaveBeenCalledWith(selectedProtocols, tokenInChainId)
        expect(result.current).toEqual({
          protocols: selectedProtocols,
          hooksOptions: HooksOptions.V4_NO_HOOKS,
          routingPreference: RoutingPreference.BEST_PRICE,
        })
      })
    })
  })
})

describe('USD spot → ClassicTrade (transformTradingApiResponseToTrade)', () => {
  const MAINNET = UniverseChainId.Mainnet
  const ETH = NativeCurrency.onChain(MAINNET)
  const USDC = USDC_MAINNET
  const USD_SPOT_ETH_IN_RAW = '1000000000000000000'
  const USD_SPOT_USDC_OUT_RAW = '3000000000'

  function buildUsdSpotQuote(): ClassicQuoteResponse {
    return {
      requestId: 'usd-spot-transform',
      routing: Routing.CLASSIC,
      permitData: null,
      quote: {
        chainId: ChainId._1,
        route: [],
        quoteId: 'usd-spot',
        blockNumber: '1',
        input: { amount: USD_SPOT_ETH_IN_RAW, token: NATIVE_ADDRESS_FOR_TRADING_API },
        output: { amount: USD_SPOT_USDC_OUT_RAW, token: USDC.address },
        tradeType: TradingApiTradeType.EXACT_OUTPUT,
      },
    }
  }

  it('createSyntheticClassicTradeForUsdSpot returns null when quote legs are missing', () => {
    expect(
      createSyntheticClassicTradeForUsdSpot({
        data: {
          requestId: 'empty',
          routing: Routing.CLASSIC,
          permitData: null,
          quote: { chainId: ChainId._1, route: [], quoteId: 'x', blockNumber: '1' },
        },
        currencyIn: ETH,
        currencyOut: USDC,
        tradeType: TradeType.EXACT_OUTPUT,
        deadline: TWENTY_MINUTES_FROM_NOW,
      }),
    ).toBeNull()
  })

  it('transformTradingApiResponseToTrade builds synthetic ClassicTrade when isUsdSpotQuote is true', () => {
    const trade = transformTradingApiResponseToTrade({
      currencyIn: ETH,
      currencyOut: USDC,
      tradeType: TradeType.EXACT_OUTPUT,
      deadline: TWENTY_MINUTES_FROM_NOW,
      data: buildUsdSpotQuote(),
      isUsdSpotQuote: true,
    })

    expect(trade).toBeInstanceOf(ClassicTrade)
    const classicTrade = trade as ClassicTrade
    expect(classicTrade.inputAmount.quotient.toString()).toBe(USD_SPOT_ETH_IN_RAW)
    expect(classicTrade.outputAmount.quotient.toString()).toBe(USD_SPOT_USDC_OUT_RAW)
    expect(classicTrade.routes[0]?.midPrice.baseCurrency.equals(ETH)).toBe(true)
  })

  it('transformTradingApiResponseToTrade prefers synthetic USD spot path over empty route (not computeRoutes null)', () => {
    const trade = transformTradingApiResponseToTrade({
      currencyIn: ETH,
      currencyOut: USDC,
      tradeType: TradeType.EXACT_OUTPUT,
      deadline: TWENTY_MINUTES_FROM_NOW,
      data: buildUsdSpotQuote(),
      isUsdSpotQuote: true,
    })

    expect(trade).not.toBeNull()
    expect(trade).toBeInstanceOf(ClassicTrade)
    expect((trade as ClassicTrade).routes.length).toBeGreaterThan(0)
  })

  it('transformTradingApiResponseToTrade returns null for empty route when isUsdSpotQuote is false', () => {
    const trade = transformTradingApiResponseToTrade({
      currencyIn: ETH,
      currencyOut: USDC,
      tradeType: TradeType.EXACT_OUTPUT,
      deadline: TWENTY_MINUTES_FROM_NOW,
      data: buildUsdSpotQuote(),
      isUsdSpotQuote: false,
    })

    expect(trade).toBeNull()
  })

  it('createSyntheticClassicTradeForUsdSpot matches STABLECOIN_AMOUNT_OUT chain stablecoin', () => {
    const stableOut = STABLECOIN_AMOUNT_OUT[MAINNET]
    const trade = createSyntheticClassicTradeForUsdSpot({
      data: buildUsdSpotQuote(),
      currencyIn: ETH,
      currencyOut: stableOut.currency,
      tradeType: TradeType.EXACT_OUTPUT,
      deadline: TWENTY_MINUTES_FROM_NOW,
    })

    expect(trade?.outputAmount.currency.equals(USDC)).toBe(true)
  })
})

describe('computeRoutes', () => {
  const WETH = WETH9[UniverseChainId.Mainnet]!
  const USDC = USDC_MAINNET

  it('should prefer form currency decimals over wrong route token decimals for USDC', () => {
    const usdcRaw = '538168000000'
    const quoteResponse = {
      routing: Routing.CLASSIC,
      quote: {
        route: [
          [
            {
              type: 'v3-pool',
              fee: '500',
              sqrtRatioX96: encodeSqrtRatioX96(1, 1).toString(),
              liquidity: '1000000000000000000',
              tickCurrent: '0',
              tokenIn: {
                address: USDC.address,
                chainId: UniverseChainId.Mainnet,
                symbol: 'USDC',
                decimals: '18',
              },
              tokenOut: {
                address: WETH.address,
                chainId: UniverseChainId.Mainnet,
                symbol: 'WETH',
                decimals: '18',
              },
              amountIn: usdcRaw,
              amountOut: '800000000000000000',
            },
          ],
        ],
      },
    }

    const withoutForm = computeRoutes(false, false, quoteResponse as never)
    const withForm = computeRoutes(false, false, quoteResponse as never, {
      currencyIn: USDC,
      currencyOut: WETH,
    })

    expect(withoutForm?.[0]?.inputAmount.toExact()).toBe('0.000000538168')
    expect(withForm?.[0]?.inputAmount.toExact()).toBe('538168')
  })
})
