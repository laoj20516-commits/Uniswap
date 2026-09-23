/**
 * OpenAPI TradeType amount/quote legs — single source of truth.
 *
 * @see packages/uniswap/src/data/tradingApi/api.json `TradeType`:
 * - EXACT_INPUT: request `amount` = input; SOR/classic `quote` = output
 * - EXACT_OUTPUT: request `amount` = output; SOR/classic `quote` = input
 *
 * Classic HTTP `input`/`output`, UniswapX Dutch/Priority order amounts, and frontend
 * `validateTrade` exact-leg checks all depend on this mapping. Do not re-derive ad hoc.
 */

export type TradingApiTradeType = 'EXACT_INPUT' | 'EXACT_OUTPUT'

export type TradeTypeAmountQuoteLegs = {
  /** Raw amount on the tokenIn leg */
  inputAmount: string
  /** Raw amount on the tokenOut leg */
  outputAmount: string
  isExactInput: boolean
}

/**
 * Map request `amount` + classic/SOR `quote` into tokenIn/tokenOut leg raw strings.
 */
export function resolveTradeTypeAmountQuoteLegs(
  tradeType: TradingApiTradeType,
  amount: string,
  quote: string,
): TradeTypeAmountQuoteLegs {
  const isExactInput = tradeType !== 'EXACT_OUTPUT'
  if (isExactInput) {
    return { inputAmount: amount, outputAmount: quote, isExactInput: true }
  }
  return { inputAmount: quote, outputAmount: amount, isExactInput: false }
}
