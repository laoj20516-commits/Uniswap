// @ts-nocheck

jest.mock('../config/approvalConfig.js', () => ({
  loadApprovalConfig: () => ({ allowanceCheckTimeout: 5_000 }),
}))

jest.mock('../../../utils/permit2address.js', () => ({
  ...jest.requireActual('../../../utils/permit2address.js'),
}))

const mockReadPermit2Allowance = jest.fn()

jest.mock('./approvalOnChainReads.js', () => ({
  readPermit2Allowance: (...args) => mockReadPermit2Allowance(...args),
  readWithRpcFallback: jest.fn(),
}))

jest.mock('./reusablePermit2Signature.js', () => ({
  findReusablePermit2Signature: jest.fn(async () => null),
  findStoredSignatureMatchingPermitValues: jest.fn(async () => null),
}))

import { BigNumber } from '@ethersproject/bignumber'
import { beforeEach, describe, expect, it } from '@jest/globals'
import { AllowanceTransfer } from '@laotl5342/permit2-sdk'
import { getUniversalRouterAddress } from '@laotl5342/universal-router/constants'
import { buildClassicPermitDataForQuote } from './classicPermitDataService.js'
import { findReusablePermit2Signature } from './reusablePermit2Signature.js'

function allowanceSnapshot(overrides?: {
  amount?: BigNumber
  expiration?: BigNumber
  nonce?: BigNumber
}) {
  const nowSec = Math.floor(Date.now() / 1000)
  return {
    amount: overrides?.amount ?? BigNumber.from(0),
    expiration: overrides?.expiration ?? BigNumber.from(nowSec + 60),
    nonce: overrides?.nonce ?? BigNumber.from(3),
  }
}

describe('buildClassicPermitDataForQuote', () => {
  beforeEach(() => {
    mockReadPermit2Allowance.mockReset()
    mockReadPermit2Allowance.mockResolvedValue(allowanceSnapshot())
    jest.mocked(findReusablePermit2Signature).mockReset()
    jest.mocked(findReusablePermit2Signature).mockResolvedValue(null)
  })

  it('returns null for native input', async () => {
    const result = await buildClassicPermitDataForQuote({
      requestBody: {
        tokenIn: '0x0000000000000000000000000000000000000000',
        tokenInChainId: 1,
        tokenOut: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
        tokenOutChainId: 1,
        amount: '1000000000000000000',
        type: 'EXACT_INPUT',
        swapper: '0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f',
      },
      universalRouterVersion: '2.0',
    })
    expect(result).toBeNull()
  })

  it('returns null when Permit2→UR allowance already covers the swap input', async () => {
    const amount = '1000000000000000000'
    mockReadPermit2Allowance.mockResolvedValue(
      allowanceSnapshot({
        amount: BigNumber.from(amount),
        expiration: BigNumber.from(Math.floor(Date.now() / 1000) + 3600),
      }),
    )
    const result = await buildClassicPermitDataForQuote({
      requestBody: {
        tokenIn: '0x6B175474E89094C44Da98b954EedeAC495271d0F',
        tokenInChainId: 1,
        tokenOut: '0xdAC17F958D2ee523a2206206994597C13D831ec7',
        tokenOutChainId: 1,
        amount,
        type: 'EXACT_INPUT',
        swapper: '0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f',
      },
      classicQuote: {
        swapper: '0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f',
        chainId: 1,
        input: { token: '0x6B175474E89094C44Da98b954EedeAC495271d0F', amount },
        output: { token: '0xdAC17F958D2ee523a2206206994597C13D831ec7', amount: '1' },
      },
      universalRouterVersion: '2.0',
    })
    expect(result).toBeNull()
  })

  it('builds permit typed data when allowance is insufficient', async () => {
    const tokenIn = '0x6B175474E89094C44Da98b954EedeAC495271d0F'
    const swapper = '0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f'
    mockReadPermit2Allowance.mockResolvedValue(
      allowanceSnapshot({ amount: BigNumber.from(1), nonce: BigNumber.from(3) }),
    )
    const result = await buildClassicPermitDataForQuote({
      requestBody: {
        tokenIn,
        tokenInChainId: 1,
        tokenOut: '0xdAC17F958D2ee523a2206206994597C13D831ec7',
        tokenOutChainId: 1,
        amount: '1000000000000000000',
        type: 'EXACT_INPUT',
        swapper,
      },
      classicQuote: {
        swapper,
        chainId: 1,
        input: { token: tokenIn, amount: '1000000000000000000' },
        output: { token: '0xdAC17F958D2ee523a2206206994597C13D831ec7', amount: '1' },
      },
      universalRouterVersion: '2.0',
    })

    expect(result).not.toBeNull()
    expect(result?.permitData?.domain?.name).toBe('Permit2')
    expect(result?.permitData?.values?.details?.token).toBe(tokenIn)
    expect(result?.permitData?.values?.spender?.toLowerCase()).toBe(
      getUniversalRouterAddress(1, '2.0')!.toLowerCase(),
    )
    expect(Number(result?.permitData?.values?.details?.nonce)).toBe(3)

    const nowSec = Math.floor(Date.now() / 1000)
    const expiration = Number(result?.permitData?.values?.details?.expiration)
    const sigDeadline = Number(result?.permitData?.values?.sigDeadline)
    expect(expiration).toBeGreaterThan(nowSec + 60 * 60 * 24 * 29)
    expect(sigDeadline).toBeGreaterThan(nowSec + 60 * 25)
    expect(sigDeadline).toBeLessThan(nowSec + 60 * 35)

    const permit2Address = '0x000000000022D473030F116dDEE9F6B43aC78BA3'
    const rebuilt = AllowanceTransfer.getPermitData(result?.permitData?.values, permit2Address, 1)
    expect(rebuilt.domain?.name).toBe('Permit2')
    expect(rebuilt.domain?.chainId).toBe(1)
    expect(rebuilt.types).toEqual(result?.permitData?.types)
  })

  it('builds permit typed data when existing allowance is expired', async () => {
    const amount = '1000000000000000000'
    mockReadPermit2Allowance.mockResolvedValue(
      allowanceSnapshot({
        amount: BigNumber.from(amount),
        expiration: BigNumber.from(Math.floor(Date.now() / 1000) - 10),
        nonce: BigNumber.from(7),
      }),
    )
    const result = await buildClassicPermitDataForQuote({
      requestBody: {
        tokenIn: '0x6B175474E89094C44Da98b954EedeAC495271d0F',
        tokenInChainId: 1,
        tokenOut: '0xdAC17F958D2ee523a2206206994597C13D831ec7',
        tokenOutChainId: 1,
        amount,
        type: 'EXACT_INPUT',
        swapper: '0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f',
      },
      universalRouterVersion: '2.0',
    })
    expect(result).not.toBeNull()
    expect(Number(result?.permitData?.values?.details?.nonce)).toBe(7)
  })

  it('throws when permit2 allowance read is unavailable', async () => {
    mockReadPermit2Allowance.mockResolvedValue(null)
    await expect(
      buildClassicPermitDataForQuote({
        requestBody: {
          tokenIn: '0x6B175474E89094C44Da98b954EedeAC495271d0F',
          tokenInChainId: 1,
          tokenOut: '0xdAC17F958D2ee523a2206206994597C13D831ec7',
          tokenOutChainId: 1,
          amount: '1000000000000000000',
          type: 'EXACT_INPUT',
          swapper: '0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f',
        },
        universalRouterVersion: '2.0',
      }),
    ).rejects.toThrow('Permit2 nonce read unavailable')
  })

  it('caps Permit2 allowance timeout on Anvil exclusive quote mode', async () => {
    const previousFork = process.env.REACT_APP_LOCAL_ANVIL_FORK
    const previousExclusive = process.env.RPC_LOCAL_NODE_EXCLUSIVE
    process.env.REACT_APP_LOCAL_ANVIL_FORK = 'true'
    process.env.RPC_LOCAL_NODE_EXCLUSIVE = '1'
    mockReadPermit2Allowance.mockResolvedValue(allowanceSnapshot({ nonce: BigNumber.from(1) }))

    await buildClassicPermitDataForQuote({
      requestBody: {
        tokenIn: '0x6B175474E89094C44Da98b954EedeAC495271d0F',
        tokenInChainId: 1,
        tokenOut: '0xdAC17F958D2ee523a2206206994597C13D831ec7',
        tokenOutChainId: 1,
        amount: '1000000000000000000',
        type: 'EXACT_INPUT',
        swapper: '0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f',
      },
      universalRouterVersion: '2.0',
    })

    expect(mockReadPermit2Allowance.mock.calls[0]?.[3]).toBe(2_000)

    if (previousFork == null) {
      delete process.env.REACT_APP_LOCAL_ANVIL_FORK
    } else {
      process.env.REACT_APP_LOCAL_ANVIL_FORK = previousFork
    }
    if (previousExclusive == null) {
      delete process.env.RPC_LOCAL_NODE_EXCLUSIVE
    } else {
      process.env.RPC_LOCAL_NODE_EXCLUSIVE = previousExclusive
    }
  })

  it('should reuse stored connect-flow permitData and permitSignature when nonce matches', async () => {
    const tokenIn = '0x6B175474E89094C44Da98b954EedeAC495271d0F'
    const swapper = '0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f'
    const spender = getUniversalRouterAddress(1, '2.0')!
    const nowSec = Math.floor(Date.now() / 1000)
    jest.mocked(findReusablePermit2Signature).mockResolvedValueOnce({
      signature: `0x${'ab'.repeat(65)}`,
      permitData: {
        domain: { name: 'Permit2', chainId: 1, verifyingContract: '0x000000000022D473030F116dDEE9F6B43aC78BA3' },
        types: { PermitSingle: [] },
        values: {
          details: {
            token: tokenIn,
            amount: '1461501637330902918203684832716283019655932542975',
            expiration: String(nowSec + 86400),
            nonce: '3',
          },
          spender,
          sigDeadline: String(nowSec + 1800),
        },
      },
    })

    const result = await buildClassicPermitDataForQuote({
      requestBody: {
        tokenIn,
        tokenInChainId: 1,
        tokenOut: '0xdAC17F958D2ee523a2206206994597C13D831ec7',
        tokenOutChainId: 1,
        amount: '1000000000000000000',
        type: 'EXACT_INPUT',
        swapper,
      },
      universalRouterVersion: '2.0',
    })

    expect(result?.permitSignature).toMatch(/^0x/)
    expect(result?.permitData.values.details.nonce).toBe('3')
    expect(result?.permitData.values.spender.toLowerCase()).toBe(spender.toLowerCase())
  })
})
