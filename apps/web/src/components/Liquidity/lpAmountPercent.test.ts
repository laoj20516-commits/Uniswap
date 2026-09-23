import { CurrencyAmount, Token } from '@uniswap/sdk-core'
import {
  lpAmountToPercent,
  percentToLpAmountExact,
  resolveLiquidityAmountFromInput,
} from 'components/Liquidity/lpAmountPercent'

const LP = new Token(1, '0x00000000000000000000000000000000000000aa', 6, 'UNI-V2', 'UNI-V2')

describe('lpAmountPercent', () => {
  const total = CurrencyAmount.fromRawAmount(LP, '1000000')

  it('should return 100 when LP amount equals total', () => {
    expect(lpAmountToPercent(total, total)).toBe(100)
  })

  it('should map half LP balance to 50 percent', () => {
    const half = CurrencyAmount.fromRawAmount(LP, '500000')
    expect(lpAmountToPercent(half, total)).toBe(50)
  })

  it('should default empty input to full liquidity for migrate', () => {
    expect(resolveLiquidityAmountFromInput('', total).quotient).toEqual(total.quotient)
  })

  it('should round-trip percent to LP exact string via v2-sdk', () => {
    expect(percentToLpAmountExact('25', total)).toBe('0.25')
  })
})
