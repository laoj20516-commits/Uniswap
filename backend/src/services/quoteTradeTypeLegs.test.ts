/**
 * OpenAPI TradeType amount ↔ quote legs (api.json).
 *
 * 运行：yarn test --runTestsByPath src/services/quoteTradeTypeLegs.test.ts
 */
import { describe, expect, it } from '@jest/globals'
import { resolveTradeTypeAmountQuoteLegs } from './quoteTradeTypeLegs.js'

describe('resolveTradeTypeAmountQuoteLegs', () => {
  it('should put request amount on input for EXACT_INPUT', () => {
    expect(resolveTradeTypeAmountQuoteLegs('EXACT_INPUT', '1000', '2000')).toEqual({
      inputAmount: '1000',
      outputAmount: '2000',
      isExactInput: true,
    })
  })

  it('should put request amount on output for EXACT_OUTPUT (USDT→ETH validateTrade)', () => {
    expect(
      resolveTradeTypeAmountQuoteLegs('EXACT_OUTPUT', '8000000000000000000', '15037236136'),
    ).toEqual({
      inputAmount: '15037236136',
      outputAmount: '8000000000000000000',
      isExactInput: false,
    })
  })
})
