import { CurrencyAmount, Percent, TradeType } from '@uniswap/sdk-core'
import { USDC_ARBITRUM } from 'uniswap/src/constants/tokens'
import {
  Routing,
  TradeType as TradingApiTradeType,
} from 'uniswap/src/data/tradingApi/__generated__/index'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { NativeCurrency } from 'uniswap/src/features/tokens/NativeCurrency'
import { BridgeTrade } from 'uniswap/src/features/transactions/swap/types/trade'
import { isBridge } from 'uniswap/src/features/transactions/swap/utils/routing'
import {
  computeRoutes,
  getBridgeQuoteFromResponse,
  transformTradingApiResponseToTrade,
  validateTrade,
} from 'uniswap/src/features/transactions/swap/utils/tradingApi'
import {
  createMockBridgeQuoteResponse,
  TWENTY_MINUTES_FROM_NOW,
} from 'uniswap/src/test/fixtures/transactions/classicTrade'
import { CurrencyField } from 'uniswap/src/types/currency'

const ETH_MAINNET = NativeCurrency.onChain(UniverseChainId.Mainnet)
const USDC_ARB = USDC_ARBITRUM
const BRIDGE_INPUT_RAW = '1000000000000000000'
const BRIDGE_OUTPUT_RAW = '999000000'
const SWAPPER = '0x0000000000000000000000000000000000000002'

function buildMainnetToArbitrumBridgeQuote(): ReturnType<typeof createMockBridgeQuoteResponse> {
  return createMockBridgeQuoteResponse({
    currencyIn: ETH_MAINNET,
    currencyOut: USDC_ARB,
    inputAmount: BRIDGE_INPUT_RAW,
    outputAmount: BRIDGE_OUTPUT_RAW,
    swapper: SWAPPER,
    tradeType: TradingApiTradeType.EXACT_INPUT,
  })
}

describe('Bridge quote → BridgeTrade (backend contract)', () => {
  it('transformTradingApiResponseToTrade builds BridgeTrade with executionPrice (no routes)', () => {
    const data = buildMainnetToArbitrumBridgeQuote()
    const trade = transformTradingApiResponseToTrade({
      currencyIn: ETH_MAINNET,
      currencyOut: USDC_ARB,
      tradeType: TradeType.EXACT_INPUT,
      deadline: TWENTY_MINUTES_FROM_NOW,
      data,
    })

    expect(trade).toBeInstanceOf(BridgeTrade)
    expect(isBridge(trade!)).toBe(true)
    expect('routes' in (trade as BridgeTrade)).toBe(false)

    const bridgeTrade = trade as BridgeTrade
    expect(bridgeTrade.inputAmount.quotient.toString()).toBe(BRIDGE_INPUT_RAW)
    expect(bridgeTrade.outputAmount.quotient.toString()).toBe(BRIDGE_OUTPUT_RAW)
    expect(bridgeTrade.executionPrice.baseCurrency.equals(ETH_MAINNET)).toBe(true)
    expect(bridgeTrade.executionPrice.quoteCurrency.equals(USDC_ARB)).toBe(true)
    expect(bridgeTrade.slippageTolerance).toBeUndefined()
    expect(bridgeTrade.deadline).toBeUndefined()
    expect(bridgeTrade.worstExecutionPrice(new Percent(1, 100))).toEqual(bridgeTrade.executionPrice)
  })

  it('computeRoutes returns undefined for BRIDGE (no pool route in API body)', () => {
    const data = buildMainnetToArbitrumBridgeQuote()
    expect(computeRoutes(true, false, data)).toBeUndefined()
  })

  it('getBridgeQuoteFromResponse extracts BridgeQuote body by routing discriminant', () => {
    const data = buildMainnetToArbitrumBridgeQuote()
    const body = getBridgeQuoteFromResponse(data)

    expect(body?.chainId).toBe(UniverseChainId.Mainnet)
    expect(body?.destinationChainId).toBe(UniverseChainId.ArbitrumOne)
    expect(body?.input?.amount).toBe(BRIDGE_INPUT_RAW)
    expect(body?.output?.amount).toBe(BRIDGE_OUTPUT_RAW)
    expect(body?.estimatedFillTimeMs).toBe(300_000)
    expect(body).not.toHaveProperty('route')
  })

  it('validateTrade accepts bridge EXACT_INPUT when form currencies match quote legs', () => {
    const data = buildMainnetToArbitrumBridgeQuote()
    const trade = transformTradingApiResponseToTrade({
      currencyIn: ETH_MAINNET,
      currencyOut: USDC_ARB,
      tradeType: TradeType.EXACT_INPUT,
      deadline: TWENTY_MINUTES_FROM_NOW,
      data,
    })
    const exactAmount = CurrencyAmount.fromRawAmount(ETH_MAINNET, BRIDGE_INPUT_RAW)

    const validated = validateTrade({
      trade,
      currencyIn: ETH_MAINNET,
      currencyOut: USDC_ARB,
      exactAmount,
      exactCurrencyField: CurrencyField.INPUT,
    })

    expect(validated).toBeInstanceOf(BridgeTrade)
  })

  it('fixture matches backend generateBridgeQuote required fields (OpenAPI BridgeQuote)', () => {
    const data = buildMainnetToArbitrumBridgeQuote()
    const q = data.quote

    expect(data.routing).toBe(Routing.BRIDGE)
    expect(data.permitData).toBeNull()
    expect(q.quoteId).toBeDefined()
    expect(q.chainId).toBe(UniverseChainId.Mainnet)
    expect(q.destinationChainId).toBe(UniverseChainId.ArbitrumOne)
    expect(q.swapper).toBe(SWAPPER)
    expect(q.tradeType).toBe(TradingApiTradeType.EXACT_INPUT)
    expect(q.quoteTimestamp).toEqual(expect.any(Number))
    expect(q.input?.token).toBeDefined()
    expect(q.input?.amount).toBe(BRIDGE_INPUT_RAW)
    expect(q.output?.token).toBe(USDC_ARB.address)
    expect(q.output?.amount).toBe(BRIDGE_OUTPUT_RAW)
    expect(q.output?.recipient).toBe(SWAPPER)
    expect(q.gasPrice).toBeDefined()
    expect(q.gasUseEstimate).toBeDefined()
    expect(q.gasFee).toBeDefined()
    expect(q.estimatedFillTimeMs).toBeDefined()
    expect(q.exclusivityDeadline).toEqual(expect.any(Number))
    expect(q.fillDeadline).toEqual(expect.any(Number))
  })
})
