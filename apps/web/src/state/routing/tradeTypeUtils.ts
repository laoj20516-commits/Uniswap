import { TradeType } from '@uniswap/sdk-core'

/**
 * WEB-2050: Centralized helper for exact-input trade type check.
 * Use this instead of tradeType === TradeType.EXACT_INPUT for clearer intent and single place to change.
 */
export function isExactInput(tradeType: TradeType): boolean {
  return tradeType === TradeType.EXACT_INPUT
}
