import { CurrencyAmount, TradeType } from '@uniswap/sdk-core'
import { USDC_SOLANA } from 'uniswap/src/constants/tokens'
import type { ClassicQuoteResponse } from 'uniswap/src/data/apiClients/tradingApi/TradingApiClient'
import {
  Routing,
  TradeType as TradingApiTradeType,
} from 'uniswap/src/data/tradingApi/__generated__/index'
import { ChainId } from 'uniswap/src/data/tradingApi/__generated__/models/ChainId'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { NativeCurrency } from 'uniswap/src/features/tokens/NativeCurrency'
import { getSpotPriceStablecoinAmount } from 'uniswap/src/features/transactions/hooks/spotPrice'
import { ClassicTrade } from 'uniswap/src/features/transactions/swap/types/trade'
import {
  createSyntheticClassicTradeForUsdSpot,
  NATIVE_ADDRESS_FOR_TRADING_API,
  transformTradingApiResponseToTrade,
  validateTrade,
} from 'uniswap/src/features/transactions/swap/utils/tradingApi'
import { CurrencyField } from 'uniswap/src/types/currency'

const SOL = NativeCurrency.onChain(UniverseChainId.Solana)
const USDC = USDC_SOLANA

function buildSolanaUsdSpotQuoteResponse(): ClassicQuoteResponse {
  return {
    requestId: 'sol-usd-spot',
    routing: Routing.CLASSIC,
    permitData: null,
    quote: {
      chainId: ChainId._101,
      route: [],
      quoteId: 'sol-spot',
      blockNumber: '1',
      input: { amount: '1000000000', token: NATIVE_ADDRESS_FOR_TRADING_API },
      output: { amount: '3000000000', token: USDC.address },
      tradeType: TradingApiTradeType.EXACT_OUTPUT,
    },
  }
}

describe('Solana USD spot trade transform', () => {
  it('should build classic trade from quote legs via ClassicTrade.fromUsdSpotQuoteLegs', () => {
    const data = buildSolanaUsdSpotQuoteResponse()
    const trade = createSyntheticClassicTradeForUsdSpot({
      data,
      currencyIn: SOL,
      currencyOut: USDC,
      tradeType: TradeType.EXACT_OUTPUT,
      deadline: 1_700_000_000,
    })

    expect(trade).not.toBeNull()
    expect(trade?.routes[0]!.midPrice.baseCurrency.equals(SOL)).toBe(true)
    expect(trade?.routes[0]!.midPrice.quoteCurrency.equals(USDC)).toBe(true)
    expect(trade?.inputAmount.quotient.toString()).toBe('1000000000')
    expect(trade?.outputAmount.quotient.toString()).toBe('3000000000')
  })

  it('should use synthetic path in transformTradingApiResponseToTrade when isUsdSpotQuote is true', () => {
    const trade = transformTradingApiResponseToTrade({
      currencyIn: SOL,
      currencyOut: USDC,
      tradeType: TradeType.EXACT_OUTPUT,
      deadline: 1_700_000_000,
      data: buildSolanaUsdSpotQuoteResponse(),
      isUsdSpotQuote: true,
    })

    expect(trade).not.toBeNull()
    expect(trade).toBeInstanceOf(ClassicTrade)
    const classicTrade = trade as ClassicTrade
    expect(classicTrade.routes[0]!.midPrice.baseCurrency.equals(SOL)).toBe(true)
    const quoted = classicTrade.routes[0]!.midPrice.quote(
      CurrencyAmount.fromRawAmount(SOL, '1000000000'),
    )
    expect(quoted?.quotient.toString()).toBe('3000000000')
  })

  it('should pass validateTrade for USD spot with skipExactAmountMatch', () => {
    const spotOut = getSpotPriceStablecoinAmount(UniverseChainId.Solana)
    const trade = transformTradingApiResponseToTrade({
      currencyIn: SOL,
      currencyOut: USDC,
      tradeType: TradeType.EXACT_OUTPUT,
      deadline: 1_700_000_000,
      data: buildSolanaUsdSpotQuoteResponse(),
      isUsdSpotQuote: true,
    })

    const validated = validateTrade({
      trade,
      currencyIn: SOL,
      currencyOut: USDC,
      exactAmount: spotOut,
      exactCurrencyField: CurrencyField.OUTPUT,
      skipExactAmountMatch: true,
      logMismatch: false,
    })

    expect(validated).not.toBeNull()
  })
})
