import { ZERO_PERCENT } from '@uniswap/router-sdk'
import { Currency, CurrencyAmount, Percent, Price, TradeType } from '@uniswap/sdk-core'
import type { QuoteResponse, WrapUnwrapQuote } from 'uniswap/src/data/tradingApi/__generated__'
import { Routing } from 'uniswap/src/data/tradingApi/__generated__'
import { WrapType } from 'uniswap/src/features/transactions/types/wrap'

/**
 * Synthetic trade for native wrap / unwrap — no Trading API quote.
 * Lets swap tx+gas and review use the same routing-based path as other trades.
 */
export class WrapTrade {
  readonly indicative = false
  readonly slippageTolerance = 0
  readonly routing: Routing.WRAP | Routing.UNWRAP
  readonly tradeType: TradeType
  readonly inputAmount: CurrencyAmount<Currency>
  readonly outputAmount: CurrencyAmount<Currency>
  /** API-shaped quote for analytics / permit hooks — not from Trading API */
  readonly quote: QuoteResponse
  readonly deadline = 0
  readonly swapFee = undefined
  readonly inputTax = ZERO_PERCENT
  readonly outputTax = ZERO_PERCENT

  constructor({
    wrapType,
    tradeType,
    inputAmount,
    outputAmount,
    chainId,
  }: {
    wrapType: WrapType.Wrap | WrapType.Unwrap
    tradeType: TradeType
    inputAmount: CurrencyAmount<Currency>
    outputAmount: CurrencyAmount<Currency>
    chainId: number
  }) {
    this.routing = wrapType === WrapType.Wrap ? Routing.WRAP : Routing.UNWRAP
    this.tradeType = tradeType
    this.inputAmount = inputAmount
    this.outputAmount = outputAmount
    const requestId = `wrap:${chainId}:${this.routing}:${inputAmount.quotient.toString()}:${outputAmount.quotient.toString()}`
    const wrapQuote: WrapUnwrapQuote = {}
    this.quote = {
      requestId,
      routing: this.routing,
      quote: wrapQuote,
      permitData: null,
    }
  }

  minimumAmountOut(_slippageTolerance: Percent): CurrencyAmount<Currency> {
    return this.outputAmount
  }

  maximumAmountIn(_slippageTolerance: Percent): CurrencyAmount<Currency> {
    return this.inputAmount
  }

  get priceImpact(): Percent {
    return ZERO_PERCENT
  }

  get quoteOutputAmount(): CurrencyAmount<Currency> {
    return this.outputAmount
  }

  get quoteOutputAmountUserWillReceive(): CurrencyAmount<Currency> {
    return this.outputAmount
  }

  get executionPrice(): Price<Currency, Currency> {
    return new Price(
      this.inputAmount.currency,
      this.outputAmount.currency,
      this.inputAmount.quotient,
      this.outputAmount.quotient,
    )
  }

  /** Same 1:1 execution price for wrap; signature matches `RouterSDKTrade` */
  worstExecutionPrice(_slippageTolerance: Percent): Price<Currency, Currency> {
    return this.executionPrice
  }
}

export function isWrapTrade(t: unknown): t is WrapTrade {
  return t instanceof WrapTrade
}
