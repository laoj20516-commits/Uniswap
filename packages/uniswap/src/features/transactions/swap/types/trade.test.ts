import { CurrencyAmount, Percent, TradeType } from '@uniswap/sdk-core'
import { FeeAmount, Pool, Route as V3Route } from '@laotl5342/v3-sdk'
import { MAX_AUTO_SLIPPAGE_TOLERANCE } from 'uniswap/src/constants/transactions'
import { USDC_MAINNET, USDC_SOLANA, UNI, WBTC } from 'uniswap/src/constants/tokens'
import type { ClassicQuoteResponse, DutchQuoteResponse } from 'uniswap/src/data/apiClients/tradingApi/TradingApiClient'
import type { IndicativeQuoteResponse } from 'uniswap/src/data/tradingApi/__generated__'
import { Routing, TradeType as TradingApiTradeType } from 'uniswap/src/data/tradingApi/__generated__'
import { ChainId } from 'uniswap/src/data/tradingApi/__generated__/models/ChainId'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { NativeCurrency } from 'uniswap/src/features/tokens/NativeCurrency'
import {
  BridgeTrade,
  ClassicTrade,
  IndicativeTrade,
  UniswapXV2Trade,
  mapDiscriminatedQuoteToIndicativeResponse,
  normalizeSlippageTolerance,
  validateIndicativeQuoteResponse,
} from 'uniswap/src/features/transactions/swap/types/trade'
import {
  NATIVE_ADDRESS_FOR_TRADING_API,
  toTradingApiSupportedChainId,
} from 'uniswap/src/features/transactions/swap/utils/tradingApi'
import {
  createEmptyClassicQuoteResponse,
  createMockClassicEthUsdcPriceTrade,
  createMockClassicTrade,
  createMockClassicTradeFromPool,
  TWENTY_MINUTES_FROM_NOW,
} from 'uniswap/src/test/fixtures/transactions/classicTrade'
import { createMockUniswapXTrade } from 'uniswap/src/test/fixtures/transactions/swap'

const MAINNET = UniverseChainId.Mainnet
const ETH = NativeCurrency.onChain(MAINNET)
const USDC = USDC_MAINNET

const mockV3Pool = new Pool(
  UNI[MAINNET],
  WBTC,
  FeeAmount.HIGH,
  '2437312313659959819381354528',
  '10272714736694327408',
  -69633,
)

describe('ClassicTrade', () => {
  describe('constructor', () => {
    it('should set routing, deadline, and default slippage from quote', () => {
      const deadline = TWENTY_MINUTES_FROM_NOW
      const trade = createMockClassicTradeFromPool(
        mockV3Pool,
        UNI[MAINNET],
        WBTC,
        '1000',
        '2000',
        {
          quote: createEmptyClassicQuoteResponse({ slippage: 0.75 }),
          deadline,
          tradeType: TradeType.EXACT_INPUT,
        },
      )

      expect(trade.routing).toBe(Routing.CLASSIC)
      expect(trade.deadline).toBe(deadline)
      expect(trade.slippageTolerance).toBe(0.75)
      expect(trade.indicative).toBe(false)
      expect(trade.inputAmount.quotient.toString()).toBe('1000')
      expect(trade.outputAmount.quotient.toString()).toBe('2000')
    })

    it('should fall back to MAX_AUTO_SLIPPAGE_TOLERANCE when quote slippage is missing', () => {
      const trade = createMockClassicTradeFromPool(mockV3Pool, UNI[MAINNET], WBTC, '1000', '1000')
      expect(trade.slippageTolerance).toBe(MAX_AUTO_SLIPPAGE_TOLERANCE)
    })
  })

  describe('fromUsdSpotQuoteLegs', () => {
    it('should return null when quote legs are missing', () => {
      expect(
        ClassicTrade.fromUsdSpotQuoteLegs({
          quoteResponse: createEmptyClassicQuoteResponse(),
          deadline: TWENTY_MINUTES_FROM_NOW,
          currencyIn: ETH,
          currencyOut: USDC,
          tradeType: TradeType.EXACT_OUTPUT,
        }),
      ).toBeNull()
    })

    it('should return null when a spot leg amount is zero', () => {
      expect(
        ClassicTrade.fromUsdSpotQuoteLegs({
          quoteResponse: {
            requestId: 'zero-spot',
            routing: Routing.CLASSIC,
            permitData: null,
            quote: {
              chainId: 1,
              route: [],
              quoteId: 'zero-spot',
              blockNumber: '1',
              input: { amount: '0', token: NATIVE_ADDRESS_FOR_TRADING_API },
              output: { amount: '1000000', token: USDC.address },
              tradeType: TradingApiTradeType.EXACT_OUTPUT,
            },
          },
          deadline: TWENTY_MINUTES_FROM_NOW,
          currencyIn: ETH,
          currencyOut: USDC,
          tradeType: TradeType.EXACT_OUTPUT,
        }),
      ).toBeNull()
    })

    it('should build a classic trade with route midPrice for ETH/USDC on mainnet', () => {
      const trade = createMockClassicEthUsdcPriceTrade()
      expect(trade.routing).toBe(Routing.CLASSIC)
      expect(trade.routes[0]!.midPrice.baseCurrency.equals(ETH)).toBe(true)
      expect(trade.routes[0]!.midPrice.quoteCurrency.equals(USDC)).toBe(true)
      const quoted = trade.routes[0]!.midPrice.quote(CurrencyAmount.fromRawAmount(ETH, '1000000000000000000'))
      expect(quoted.quotient.toString()).toBe('3000000000')
    })

    it('should build a classic trade for Solana native to USDC', () => {
      const sol = NativeCurrency.onChain(UniverseChainId.Solana)
      const trade = ClassicTrade.fromUsdSpotQuoteLegs({
        quoteResponse: {
          requestId: 'sol-spot',
          routing: Routing.CLASSIC,
          permitData: null,
          quote: {
            chainId: ChainId._101,
            route: [],
            quoteId: 'sol-spot',
            blockNumber: '1',
            input: { amount: '1000000000', token: NATIVE_ADDRESS_FOR_TRADING_API },
            output: { amount: '3000000000', token: USDC_SOLANA.address },
            tradeType: TradingApiTradeType.EXACT_OUTPUT,
          },
        },
        deadline: TWENTY_MINUTES_FROM_NOW,
        currencyIn: sol,
        currencyOut: USDC_SOLANA,
        tradeType: TradeType.EXACT_OUTPUT,
      })

      expect(trade).not.toBeNull()
      expect(trade?.routes[0]!.midPrice.baseCurrency.equals(sol)).toBe(true)
      expect(trade?.inputAmount.quotient.toString()).toBe('1000000000')
      expect(trade?.outputAmount.quotient.toString()).toBe('3000000000')
    })
  })

  describe('priceImpact', () => {
    it('should prefer backend quote priceImpact when present', () => {
      const trade = createMockClassicTrade({
        quote: createEmptyClassicQuoteResponse({ priceImpact: 1.25 }),
        v3Routes: [
          {
            routev3: new V3Route([mockV3Pool], UNI[MAINNET], WBTC),
            inputAmount: CurrencyAmount.fromRawAmount(UNI[MAINNET], '1000'),
            outputAmount: CurrencyAmount.fromRawAmount(WBTC, '1000'),
          },
        ],
      })

      expect(trade.priceImpact.equalTo(new Percent(125, 10000))).toBe(true)
    })
  })

  describe('quoteOutputAmount', () => {
    it('should sum aggregatedOutputs when present', () => {
      const trade = createMockClassicTrade({
        quote: createEmptyClassicQuoteResponse({
          aggregatedOutputs: [
            { amount: '100', recipient: '0x1', minAmount: '90' },
            { amount: '200', recipient: '0x2', minAmount: '180' },
          ],
        }),
        v3Routes: [
          {
            routev3: new V3Route([mockV3Pool], UNI[MAINNET], WBTC),
            inputAmount: CurrencyAmount.fromRawAmount(UNI[MAINNET], '1000'),
            outputAmount: CurrencyAmount.fromRawAmount(WBTC, '300'),
          },
        ],
      })

      expect(trade.quoteOutputAmount.quotient.toString()).toBe('300')
    })

    it('should return zero when quote has no aggregated outputs', () => {
      const trade = createMockClassicTradeFromPool(mockV3Pool, UNI[MAINNET], WBTC, '1000', '500')
      expect(trade.quoteOutputAmount.quotient.toString()).toBe('0')
    })
  })

  describe('quoteOutputAmountUserWillReceive', () => {
    it('should return minAmount for matching swapper recipient', () => {
      const swapper = '0xabc'
      const trade = createMockClassicTrade({
        quote: createEmptyClassicQuoteResponse({
          swapper,
          aggregatedOutputs: [
            { amount: '100', recipient: swapper, minAmount: '95' },
            { amount: '200', recipient: '0xother', minAmount: '180' },
          ],
        }),
        v3Routes: [
          {
            routev3: new V3Route([mockV3Pool], UNI[MAINNET], WBTC),
            inputAmount: CurrencyAmount.fromRawAmount(UNI[MAINNET], '1000'),
            outputAmount: CurrencyAmount.fromRawAmount(WBTC, '95'),
          },
        ],
      })

      expect(trade.quoteOutputAmountUserWillReceive.quotient.toString()).toBe('95')
    })
  })
})

describe('UniswapXV2Trade', () => {
  it('should expose routing, deadline, and wrap hint from fixture', () => {
    const trade = createMockUniswapXTrade(UNI[MAINNET], USDC)
    expect(trade.routing).toBe(Routing.DUTCH_V2)
    expect(trade.deadline).toBeGreaterThan(0)
    expect(trade.needsWrap).toBe(false)
    expect(trade.inputTax.equalTo(new Percent(0, 100))).toBe(true)
  })

  it('should coerce string quote.slippageTolerance so analytics can call toFixed', () => {
    const trade = createMockUniswapXTrade(USDC, UNI[MAINNET])
    // Production fixtures / gateway payloads often send slippage as a JSON string.
    ;(trade.quote.quote as { slippageTolerance: unknown }).slippageTolerance = '0.5'
    const coerced = new UniswapXV2Trade({
      currencyIn: USDC,
      currencyOut: UNI[MAINNET],
      tradeType: TradeType.EXACT_INPUT,
      quote: trade.quote,
    })
    expect(typeof coerced.slippageTolerance).toBe('number')
    expect(coerced.slippageTolerance).toBe(0.5)
    expect(coerced.slippageTolerance.toFixed(2)).toBe('0.50')
  })
})

describe('BridgeTrade', () => {
  it('should parse input/output amounts and expose execution price', () => {
    const trade = new BridgeTrade({
      quote: {
        requestId: 'bridge-1',
        routing: Routing.BRIDGE,
        permitData: null,
        quote: {
          input: { amount: '1000', token: UNI[MAINNET].address },
          output: { amount: '990', token: WBTC.address },
        },
      },
      currencyIn: UNI[MAINNET],
      currencyOut: WBTC,
      tradeType: TradeType.EXACT_INPUT,
    })

    expect(trade.routing).toBe(Routing.BRIDGE)
    expect(trade.inputAmount.quotient.toString()).toBe('1000')
    expect(trade.outputAmount.quotient.toString()).toBe('990')
    expect(trade.executionPrice.baseCurrency.equals(UNI[MAINNET])).toBe(true)
    expect(trade.slippageTolerance).toBeUndefined()
    expect(trade.worstExecutionPrice(new Percent(1, 100))).toEqual(trade.executionPrice)
  })

  it('should subtract swap fee from quoteOutputAmountUserWillReceive when portion is present', () => {
    const trade = new BridgeTrade({
      quote: {
        requestId: 'bridge-1',
        routing: Routing.BRIDGE,
        permitData: null,
        quote: {
          input: { amount: '1000', token: UNI[MAINNET].address },
          output: { amount: '1000', token: WBTC.address },
          portionAmount: '50',
          portionBips: 50,
        },
      },
      currencyIn: UNI[MAINNET],
      currencyOut: WBTC,
      tradeType: TradeType.EXACT_INPUT,
    })

    expect(trade.quoteOutputAmount.quotient.toString()).toBe('1000')
    expect(trade.quoteOutputAmountUserWillReceive.quotient.toString()).toBe('950')
  })

  it('should return full output when no swap fee is configured', () => {
    const trade = new BridgeTrade({
      quote: {
        requestId: 'bridge-1',
        routing: Routing.BRIDGE,
        permitData: null,
        quote: {
          input: { amount: '1000', token: UNI[MAINNET].address },
          output: { amount: '990', token: WBTC.address },
        },
      },
      currencyIn: UNI[MAINNET],
      currencyOut: WBTC,
      tradeType: TradeType.EXACT_INPUT,
    })

    expect(trade.quoteOutputAmountUserWillReceive).toEqual(trade.outputAmount)
  })
})

describe('IndicativeTrade', () => {
  it('should build amounts and execution price from indicative quote', () => {
    const mainnetChainId = toTradingApiSupportedChainId(MAINNET)!
    const validatedQuote = validateIndicativeQuoteResponse({
      requestId: 'ind-1',
      type: TradingApiTradeType.EXACT_INPUT,
      input: { amount: '1000', chainId: mainnetChainId, token: UNI[MAINNET].address },
      output: { amount: '2000', chainId: mainnetChainId, token: WBTC.address },
    })
    if (!validatedQuote) {
      throw new Error('expected validated indicative quote')
    }
    const trade = new IndicativeTrade({
      quote: validatedQuote,
      currencyIn: UNI[MAINNET],
      currencyOut: WBTC,
      slippageTolerance: 0.5,
    })

    expect(trade.indicative).toBe(true)
    expect(trade.inputAmount.quotient.toString()).toBe('1000')
    expect(trade.outputAmount.quotient.toString()).toBe('2000')
    expect(trade.executionPrice.baseCurrency.equals(UNI[MAINNET])).toBe(true)
    expect(trade.quoteOutputAmount).toEqual(trade.outputAmount)
    expect(trade.slippageTolerance).toBe(0.5)
  })
})

describe('mapDiscriminatedQuoteToIndicativeResponse', () => {
  const mainnetChainId = toTradingApiSupportedChainId(MAINNET)!

  it('should map CLASSIC quote input/output amounts', () => {
    const mapped = mapDiscriminatedQuoteToIndicativeResponse(
      {
        requestId: 'classic-1',
        routing: Routing.CLASSIC,
        quote: {
          input: { token: UNI[MAINNET].address, amount: '1000' },
          output: { token: WBTC.address, amount: '2000' },
          chainId: mainnetChainId,
        },
      } as ClassicQuoteResponse,
      {
        tokenIn: UNI[MAINNET].address,
        tokenOut: WBTC.address,
        tokenInChainId: mainnetChainId,
        tokenOutChainId: mainnetChainId,
        type: TradingApiTradeType.EXACT_INPUT,
      },
    )
    expect(mapped?.input.amount).toBe('1000')
    expect(mapped?.output.amount).toBe('2000')
  })

  it('should map DUTCH_V2 startAmount fields (UniswapXBackendOrder shape)', () => {
    const mapped = mapDiscriminatedQuoteToIndicativeResponse(
      {
        requestId: 'dutch-1',
        routing: Routing.DUTCH_V2,
        quote: {
          orderInfo: {
            chainId: mainnetChainId,
            nonce: '1',
            reactor: '0x0000000000000000000000000000000000000001',
            swapper: '0x0000000000000000000000000000000000000002',
            deadline: 1,
            input: {
              token: UNI[MAINNET].address,
              startAmount: '111',
              endAmount: '100',
            },
            outputs: [
              {
                token: WBTC.address,
                startAmount: '222',
                endAmount: '200',
                recipient: '0x0000000000000000000000000000000000000002',
              },
            ],
          },
        },
      } as DutchQuoteResponse,
      {
        tokenIn: UNI[MAINNET].address,
        tokenOut: WBTC.address,
        tokenInChainId: mainnetChainId,
        tokenOutChainId: mainnetChainId,
        type: TradingApiTradeType.EXACT_INPUT,
      },
    )
    expect(mapped?.input.amount).toBe('111')
    expect(mapped?.output.amount).toBe('222')
  })
})

describe('normalizeSlippageTolerance', () => {
  it('should coerce Trading API string slippage to a finite number', () => {
    expect(normalizeSlippageTolerance('0.5')).toBe(0.5)
    expect(normalizeSlippageTolerance(0.75)).toBe(0.75)
    expect(normalizeSlippageTolerance(undefined)).toBe(0)
    expect(normalizeSlippageTolerance('not-a-number')).toBe(0)
  })
})

describe('validateIndicativeQuoteResponse', () => {
  it('should return undefined when required fields are missing', () => {
    expect(validateIndicativeQuoteResponse({} as IndicativeQuoteResponse)).toBeUndefined()
  })

  it('should return validated response when all required fields are present', () => {
    const mainnetChainId = toTradingApiSupportedChainId(MAINNET)!
    const result = validateIndicativeQuoteResponse({
      requestId: 'ind-2',
      type: TradingApiTradeType.EXACT_INPUT,
      input: { amount: '1', chainId: mainnetChainId, token: UNI[MAINNET].address },
      output: { amount: '2', chainId: mainnetChainId, token: WBTC.address },
    })
    expect(result?.requestId).toBe('ind-2')
    expect(result?.input.amount).toBe('1')
    expect(result?.input.token).toBe(UNI[MAINNET].address)
    expect(result?.output.token).toBe(WBTC.address)
  })
})
