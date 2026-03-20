import { getOrientedExecutionPrice } from 'state/limit/hooks'
import { ClassicTrade, LimitOrderTrade } from 'state/routing/types'
import { isClassicTrade } from 'state/routing/utils'
import { LIMIT_ORDER_TRADE, TEST_TRADE_EXACT_INPUT, TEST_TOKEN_1, TEST_TOKEN_3 } from 'test-utils/constants'

describe('limit hooks / market price orientation', () => {
  it('getOrientedExecutionPrice should return executionPrice when base/quote match trade input→output', () => {
    const trade: ClassicTrade = TEST_TRADE_EXACT_INPUT
    expect(trade).toBeInstanceOf(ClassicTrade)
    expect(isClassicTrade(trade)).toBe(true)

    const oriented = getOrientedExecutionPrice(trade, TEST_TOKEN_1, trade.outputAmount.currency)
    expect(oriented).toBeDefined()
    expect(oriented!.toSignificant(6)).toEqual(trade.executionPrice.toSignificant(6))
    expect(oriented!.baseCurrency.equals(TEST_TOKEN_1)).toBe(true)
    expect(oriented!.quoteCurrency.equals(trade.outputAmount.currency)).toBe(true)
  })

  it('getOrientedExecutionPrice should invert when UI wants (quote, base) relative to trade executionPrice', () => {
    const trade: ClassicTrade = TEST_TRADE_EXACT_INPUT
    expect(trade).toBeInstanceOf(ClassicTrade)
    expect(isClassicTrade(trade)).toBe(true)

    const oriented = getOrientedExecutionPrice(trade, trade.outputAmount.currency, TEST_TOKEN_1)
    expect(oriented).toBeDefined()
    expect(oriented!.toSignificant(6)).toEqual(trade.executionPrice.invert().toSignificant(6))
    expect(oriented!.baseCurrency.equals(trade.outputAmount.currency)).toBe(true)
    expect(oriented!.quoteCurrency.equals(TEST_TOKEN_1)).toBe(true)
  })

  it('getOrientedExecutionPrice should return undefined when executionPrice currencies do not match the pair', () => {
    const trade: ClassicTrade = TEST_TRADE_EXACT_INPUT
    expect(isClassicTrade(trade)).toBe(true)
    expect(
      getOrientedExecutionPrice(trade, TEST_TOKEN_1, TEST_TOKEN_3),
    ).toBeUndefined()
  })

  it('getOrientedExecutionPrice should return undefined for non-CLASSIC trades', () => {
    const limitOrderTrade: LimitOrderTrade = LIMIT_ORDER_TRADE
    expect(limitOrderTrade).toBeInstanceOf(LimitOrderTrade)
    expect(isClassicTrade(limitOrderTrade)).toBe(false)
    expect(
      getOrientedExecutionPrice(limitOrderTrade, TEST_TOKEN_1, TEST_TOKEN_3),
    ).toBeUndefined()
  })
})
