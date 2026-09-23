// @ts-nocheck

const mockReadPermit2AllowanceForSpender = jest.fn()

jest.mock('./approvalOnChainReads.js', () => ({
  readPermit2AllowanceForSpender: (...args) => mockReadPermit2AllowanceForSpender(...args),
}))

jest.mock('../../../utils/permit2address.js', () => ({
  getPermit2Address: () => '0x000000000022D473030F116dDEE9F6B43aC78BA3',
}))

import { BigNumber } from '@ethersproject/bignumber'
import { beforeEach, describe, expect, it } from '@jest/globals'
import { buildLpPermitTypedData, probeLpPermit2Need } from './buildLpPermitTypedData.js'

const SPENDER = '0x1234567890123456789012345678901234567890'
const TOKEN0 = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48'
const TOKEN1 = '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2'

describe('probeLpPermit2Need', () => {
  beforeEach(() => {
    mockReadPermit2AllowanceForSpender.mockReset()
  })

  it('should skip native tokens', async () => {
    const result = await probeLpPermit2Need({
      walletAddress: '0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f',
      token: TOKEN0,
      amountRaw: '1000',
      chainId: 1,
      spender: SPENDER,
      timeoutMs: 1000,
      isNative: true,
    })
    expect(result.needsPermit).toBe(false)
    expect(mockReadPermit2AllowanceForSpender).not.toHaveBeenCalled()
  })

  it('should not need permit when allowance is sufficient and unexpired', async () => {
    mockReadPermit2AllowanceForSpender.mockResolvedValue({
      amount: BigNumber.from('1000'),
      expiration: BigNumber.from(Math.floor(Date.now() / 1000) + 3600),
      nonce: BigNumber.from(2),
    })
    const result = await probeLpPermit2Need({
      walletAddress: '0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f',
      token: TOKEN0,
      amountRaw: '500',
      chainId: 1,
      spender: SPENDER,
      timeoutMs: 1000,
      isNative: false,
    })
    expect(result.needsPermit).toBe(false)
    expect(result.nonce).toBe(2)
  })

  it('should need permit when allowance is insufficient', async () => {
    mockReadPermit2AllowanceForSpender.mockResolvedValue({
      amount: BigNumber.from('1'),
      expiration: BigNumber.from(Math.floor(Date.now() / 1000) + 3600),
      nonce: BigNumber.from(4),
    })
    const result = await probeLpPermit2Need({
      walletAddress: '0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f',
      token: TOKEN0,
      amountRaw: '500',
      chainId: 1,
      spender: SPENDER,
      timeoutMs: 1000,
      isNative: false,
    })
    expect(result.needsPermit).toBe(true)
    expect(result.nonce).toBe(4)
  })
})

describe('buildLpPermitTypedData', () => {
  it('should return null when no token needs permit', () => {
    expect(
      buildLpPermitTypedData({
        chainId: 1,
        spender: SPENDER,
        needs: [
          { token: TOKEN0, amountRaw: '1', needsPermit: false, nonce: 0 },
          { token: TOKEN1, amountRaw: '1', needsPermit: false, nonce: 0 },
        ],
      }),
    ).toBeNull()
  })

  it('should build PermitSingle when only one token needs permit', () => {
    const result = buildLpPermitTypedData({
      chainId: 1,
      spender: SPENDER,
      needs: [
        { token: TOKEN0, amountRaw: '1', needsPermit: true, nonce: 3 },
        { token: TOKEN1, amountRaw: '1', needsPermit: false, nonce: 0 },
      ],
    })
    expect(result).not.toBeNull()
    expect(result?.types?.PermitSingle).toBeDefined()
    expect(result?.types?.PermitBatch).toBeUndefined()
    expect(result?.values?.details?.token).toBe(TOKEN0)
    expect(result?.values?.spender).toBe(SPENDER)
    expect(Number(result?.values?.details?.nonce)).toBe(3)
    // Wire-safe: no ethers BigNumber objects (Express would emit { type, hex }).
    expect(typeof result?.values?.details?.amount).toBe('string')
    expect(JSON.parse(JSON.stringify(result?.values?.details?.amount))).toEqual(
      result?.values?.details?.amount,
    )
  })

  it('should build PermitBatch when both tokens need permit', () => {
    const result = buildLpPermitTypedData({
      chainId: 1,
      spender: SPENDER,
      needs: [
        { token: TOKEN0, amountRaw: '1', needsPermit: true, nonce: 1 },
        { token: TOKEN1, amountRaw: '1', needsPermit: true, nonce: 2 },
      ],
    })
    expect(result).not.toBeNull()
    expect(result?.types?.PermitBatch).toBeDefined()
    expect(Array.isArray(result?.values?.details)).toBe(true)
    expect(result?.values?.details).toHaveLength(2)
    expect(result?.values?.details?.[0]?.token).toBe(TOKEN0)
    expect(result?.values?.details?.[1]?.token).toBe(TOKEN1)
  })
})
