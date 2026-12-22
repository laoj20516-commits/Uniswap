import { CurrencyAmount, Token } from '@laotl5342/sdk-core'
import {
  clampLiquidityShare,
  liquidityShareExactFromPercent,
  liquidityShareFromPercent,
  percentFromLiquidityShare,
} from './liquidityShare'

const LP = new Token(1, '0x00000000000000000000000000000000000000aa', 6, 'UNI-V2', 'UNI-V2')

describe('liquidityShare', () => {
  const total = CurrencyAmount.fromRawAmount(LP, '1000000')

  it('liquidityShareFromPercent returns 25% raw amount', () => {
    expect(liquidityShareFromPercent(total, 25).quotient.toString()).toBe('250000')
  })

  it('percentFromLiquidityShare maps half balance to 50', () => {
    const half = CurrencyAmount.fromRawAmount(LP, '500000')
    expect(percentFromLiquidityShare(half, total)).toBe(50)
  })

  it('liquidityShareExactFromPercent matches toExact for UI', () => {
    expect(liquidityShareExactFromPercent(total, 25)).toBe('0.25')
  })

  it('clampLiquidityShare caps above total', () => {
    const over = CurrencyAmount.fromRawAmount(LP, '2000000')
    expect(clampLiquidityShare(over, total).equalTo(total)).toBe(true)
  })
})
