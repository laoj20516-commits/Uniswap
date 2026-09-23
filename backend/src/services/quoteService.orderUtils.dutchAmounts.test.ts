/**
 * EXACT_OUTPUT Dutch amounts must keep request `amount` on outputs (validateTrade / api.json TradeType).
 *
 * 运行：yarn test --testPathPattern=quoteService\\.orderUtils\\.dutchAmounts
 */
declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void | Promise<void>) => void
declare const expect: (value: unknown) => {
  toBe: (expected: unknown) => void
}

import type { ClassicQuoteData } from './quoteService.types.js'
import { calculateDutchAmounts } from './quoteService.orderUtils.js'

function classicLegs(amount: string, quote: string): ClassicQuoteData {
  return {
    amount,
    quote,
    blockNumber: '0',
    amountDecimals: '0',
    quoteDecimals: '0',
    quoteGasAdjusted: quote,
    quoteGasAdjustedDecimals: '0',
    route: [],
    routeString: '',
  }
}

describe('calculateDutchAmounts', () => {
  it('should keep EXACT_INPUT amount on input and dutch classic quote on output', () => {
    const amount = '1000000' // 1 USDT (6 decimals)
    const quote = '8000000000000000000' // ~8 ETH out
    const { inputStartAmount, inputEndAmount, outputStartAmount, outputEndAmount } =
      calculateDutchAmounts(true, amount, classicLegs(amount, quote), 0.5)

    expect(inputStartAmount.toString()).toBe(amount)
    expect(inputEndAmount.toString()).toBe(amount)
    expect(outputStartAmount.toString()).toBe(quote)
    expect(outputEndAmount.lt(outputStartAmount)).toBe(true)
  })

  it('should keep EXACT_OUTPUT amount on output and dutch classic quote on input (USDT→ETH 8 out)', () => {
    // Live bug: previously wrote classicQuote.quote onto outputs and dutch'd request amount as input.
    const amount = '8000000000000000000' // 8 ETH exact out
    const quote = '15037236136' // SOR USDT in
    const { inputStartAmount, inputEndAmount, outputStartAmount, outputEndAmount } =
      calculateDutchAmounts(false, amount, classicLegs(amount, quote), 0.5)

    expect(outputStartAmount.toString()).toBe(amount)
    expect(outputEndAmount.toString()).toBe(amount)
    expect(inputEndAmount.toString()).toBe(quote)
    expect(inputStartAmount.lt(inputEndAmount)).toBe(true)
  })
})
