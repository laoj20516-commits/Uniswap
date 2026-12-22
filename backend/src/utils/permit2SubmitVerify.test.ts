/**
 * Permit2 提交验签辅助：链 ID / 载荷形态。
 * 运行：yarn workspace backend test --testPathPattern=permit2SubmitVerify
 */
import { describe, it, expect } from '@jest/globals'
import { isFullPermitData, parsePositiveChainId } from './permit2SubmitVerify.js'

describe('permit2SubmitVerify', () => {
  it('should parse valid chain ids', () => {
    expect(parsePositiveChainId(1)).toBe(1)
    expect(parsePositiveChainId('42161')).toBe(42161)
    expect(parsePositiveChainId('')).toBeNull()
    expect(parsePositiveChainId(NaN)).toBeNull()
    expect(parsePositiveChainId(-1)).toBeNull()
  })

  it('should detect full permit payload', () => {
    expect(
      isFullPermitData({
        details: {
          token: '0x2222222222222222222222222222222222222222',
          amount: '1',
          expiration: '2',
          nonce: '3',
        },
        spender: '0x3333333333333333333333333333333333333333',
        sigDeadline: '4',
      }),
    ).toBe(true)
    expect(isFullPermitData({ token: '0x', nonce: '1' })).toBe(false)
  })
})
