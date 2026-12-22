import { CurrencyAmount } from '@uniswap/sdk-core'
import { getOrientedPrice, priceFromLimitOrderQuote } from 'state/limit/hooks'
import { ClassicTrade } from 'state/routing/types'
import { isClassicTrade } from 'state/routing/utils'
import { USDC_MAINNET } from 'uniswap/src/constants/tokens'
import { TEST_TRADE_EXACT_INPUT, TEST_TOKEN_1, TEST_TOKEN_3 } from 'test-utils/constants'

describe('limit hooks / market price orientation', () => {
  it('getOrientedPrice should return executionPrice when base/quote match trade input→output', () => {
    const trade: ClassicTrade = TEST_TRADE_EXACT_INPUT
    expect(trade).toBeInstanceOf(ClassicTrade)
    expect(isClassicTrade(trade)).toBe(true)

    const oriented = getOrientedPrice(trade.executionPrice, TEST_TOKEN_1, trade.outputAmount.currency)
    expect(oriented).toBeDefined()
    expect(oriented!.toSignificant(6)).toEqual(trade.executionPrice.toSignificant(6))
    expect(oriented!.baseCurrency.equals(TEST_TOKEN_1)).toBe(true)
    expect(oriented!.quoteCurrency.equals(trade.outputAmount.currency)).toBe(true)
  })

  it('getOrientedPrice should invert when UI wants (quote, base) relative to trade executionPrice', () => {
    const trade: ClassicTrade = TEST_TRADE_EXACT_INPUT
    expect(trade).toBeInstanceOf(ClassicTrade)
    expect(isClassicTrade(trade)).toBe(true)

    const oriented = getOrientedPrice(trade.executionPrice, trade.outputAmount.currency, TEST_TOKEN_1)
    expect(oriented).toBeDefined()
    expect(oriented!.toSignificant(6)).toEqual(trade.executionPrice.invert().toSignificant(6))
    expect(oriented!.baseCurrency.equals(trade.outputAmount.currency)).toBe(true)
    expect(oriented!.quoteCurrency.equals(TEST_TOKEN_1)).toBe(true)
  })

  it('getOrientedPrice should return undefined when executionPrice currencies do not match the pair', () => {
    const trade: ClassicTrade = TEST_TRADE_EXACT_INPUT
    expect(isClassicTrade(trade)).toBe(true)
    expect(getOrientedPrice(trade.executionPrice, TEST_TOKEN_1, TEST_TOKEN_3)).toBeUndefined()
  })

  it('getOrientedPrice should return undefined when mid price is undefined', () => {
    expect(getOrientedPrice(undefined, TEST_TOKEN_1, TEST_TOKEN_3)).toBeUndefined()
  })

  it('priceFromLimitOrderQuote should match output per 1 input from limitPrice and decimals', () => {
    const p = priceFromLimitOrderQuote(TEST_TOKEN_1, USDC_MAINNET, {
      limitPrice: '2500',
      inputDecimals: 18,
      outputDecimals: 6,
    })
    expect(p).toBeDefined()
    expect(p!.toSignificant(6)).toBe('2500')
  })

  it('priceFromLimitOrderQuote should use Currency.decimals, not mismatched API decimals fields', () => {
    const p = priceFromLimitOrderQuote(TEST_TOKEN_1, USDC_MAINNET, {
      limitPrice: '2500',
      inputDecimals: 6,
      outputDecimals: 18,
    })
    expect(p).toBeDefined()
    expect(p!.toSignificant(6)).toBe('2500')
  })

  it('priceFromLimitOrderQuote should match nested CLASSIC when classicReferenceAmounts is set', () => {
    const inputRaw = '1000000000000000000'
    const outputRaw = '2140302445'
    const p = priceFromLimitOrderQuote(TEST_TOKEN_1, USDC_MAINNET, {
      limitPrice: '2140',
      inputDecimals: 18,
      outputDecimals: 6,
      classicReferenceAmounts: { inputRaw, outputRaw },
    })
    expect(p).toBeDefined()
    const oneIn = CurrencyAmount.fromRawAmount(TEST_TOKEN_1, inputRaw)
    const quoted = p!.quote(oneIn)
    const expectedOut = CurrencyAmount.fromRawAmount(USDC_MAINNET, outputRaw)
    // 与 toSignificant 无关：SDK 有效位数舍入会得到 "2140.3024" 而非 "2140.302445"
    expect(quoted.equalTo(expectedOut)).toBe(true)
  })
})
