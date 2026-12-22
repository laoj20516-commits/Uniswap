import { describe, expect, it } from '@jest/globals'
import { resolveLpDepositAmounts, parseLpRawAmount } from './resolveLpDepositAmounts.js'

describe('resolveLpDepositAmounts', () => {
  it('should prefer explicit amount0/amount1 when present', () => {
    expect(
      resolveLpDepositAmounts({
        amount0: '1000',
        amount1: '2000',
        independentAmount: '999',
        independentToken: 'TOKEN_0',
      }),
    ).toEqual({ amount0: '1000', amount1: '2000' })
  })

  it('should map independentAmount TOKEN_0 without dependent', () => {
    expect(
      resolveLpDepositAmounts({
        independentAmount: '12345',
        independentToken: 'TOKEN_0',
      }),
    ).toEqual({ amount0: '12345', amount1: '0' })
  })

  it('should map independentAmount TOKEN_1 with initialDependentAmount', () => {
    expect(
      resolveLpDepositAmounts({
        independentAmount: '50',
        independentToken: 'TOKEN_1',
        initialDependentAmount: '75',
      }),
    ).toEqual({ amount0: '75', amount1: '50' })
  })

  it('should parse nested { amount } objects', () => {
    expect(parseLpRawAmount({ amount: '42' })).toBe('42')
    expect(
      resolveLpDepositAmounts({
        amount0: { amount: '1' },
        amount1: { amount: '2' },
      }),
    ).toEqual({ amount0: '1', amount1: '2' })
  })

  it('should return zeros when no amounts provided', () => {
    expect(resolveLpDepositAmounts({})).toEqual({ amount0: '0', amount1: '0' })
  })
})
