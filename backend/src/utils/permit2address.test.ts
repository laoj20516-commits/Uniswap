// @ts-nocheck

import { describe, expect, it } from '@jest/globals'
import { getUniversalRouterAddress } from '@laotl5342/universal-router/constants'
import {
  getPermit2Address,
  getPermit2AllowanceSpenderAddress,
} from './permit2address.js'

describe('permit2address', () => {
  it('getPermit2Address returns canonical Permit2 for mainnet', () => {
    expect(getPermit2Address(1).toLowerCase()).toBe(
      '0x000000000022d473030f116ddee9f6b43ac78ba3',
    )
  })

  it('getPermit2AllowanceSpenderAddress returns Universal Router (not Permit2)', () => {
    const permit2 = getPermit2Address(1).toLowerCase()
    const spenderV20 = getPermit2AllowanceSpenderAddress(1, '2.0').toLowerCase()
    const spenderV12 = getPermit2AllowanceSpenderAddress(1, '1.2').toLowerCase()

    expect(spenderV20).not.toBe(permit2)
    expect(spenderV20).toBe(getUniversalRouterAddress(1, '2.0')!.toLowerCase())
    expect(spenderV12).toBe(getUniversalRouterAddress(1, '1.2')!.toLowerCase())
    expect(spenderV20).toBe('0x66a9893cc07d91d95644aedd05d03f95e1dba8af')
  })

  it('defaults universal router version to 2.0', () => {
    expect(getPermit2AllowanceSpenderAddress(1).toLowerCase()).toBe(
      getPermit2AllowanceSpenderAddress(1, '2.0').toLowerCase(),
    )
  })

  it('should use the Sepolia Data-Sync node as spender on Sepolia', () => {
    expect(getPermit2AllowanceSpenderAddress(11155111).toLowerCase()).toBe(
      '0x695f63a7451fb5fd2dc680fe0501d430d84552c4',
    )
  })
})
