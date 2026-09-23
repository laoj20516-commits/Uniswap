// @ts-nocheck

jest.mock('../../../utils/permit2address.js', () => ({
  getPermit2Address: jest.fn(() => '0x000000000022D473030F116dDEE9F6B43aC78BA3'),
}))

jest.mock('../../../graphql/utils/validation.js', () => {
  const actual = jest.requireActual('../../../graphql/utils/validation.js')
  return {
    ...actual,
    AddressValidator: {
      ...actual.AddressValidator,
      normalizeToken: jest.fn((_chain: unknown, token: string) => token),
      normalizeNative: jest.fn((_chain: unknown, token: string) => token),
    },
    isNativeTokenAddress: jest.fn(() => false),
  }
})

jest.mock('../../../graphql/utils/currencyResolver.js', () => ({
  currencyFromChainAndAddress: jest.fn(() => ({ isNative: false })),
  isNativeCurrency: jest.fn(() => false),
}))

jest.mock('../../../types/chainInfo.types.js', () => {
  const actual = jest.requireActual('../../../types/chainInfo.types.js') as Record<string, unknown>
  return {
    ...actual,
    getChainFromChainId: jest.fn(() => 'ETHEREUM'),
  }
})

jest.mock('./approvalOnChainReads.js', () => ({
  readErc20Allowance: jest.fn(),
  readErc20ApprovalInputs: jest.fn(),
  readErc20Decimals: jest.fn(),
  readPermit2AllowanceForSpender: jest.fn(),
}))

jest.mock('../config/lpServiceConfig.js', () => ({
  getV4PositionManagerAddress: jest.fn(() => '0x1234567890123456789012345678901234567890'),
  getNPMAddress: jest.fn(() => '0xC36442b4a4522E871399CD717aBDD847Ab11FE88'),
}))

jest.mock('./buildLpPermitTypedData.js', () => ({
  probeLpPermit2Need: jest.fn(),
  buildLpPermitTypedData: jest.fn(),
}))

jest.mock('./quoteGasEstimate.js', () => {
  const actual = jest.requireActual('./quoteGasEstimate.js')
  return {
    ...actual,
    shouldAttemptLiveEstimateGas: jest.fn(() => false),
    shouldSkipLiveFeeDataRpc: jest.fn(() => true),
    buildApprovalGasEstimatesFromLocalFallback: jest.fn(async (baseGasLimit) => [
      {
        type: 'legacy',
        gasLimit: baseGasLimit.mul(115).div(100).toHexString(),
        gasPrice: '0x3b9aca00',
        gasFee: '1000',
        strategy: {
          limitInflationFactor: 1.15,
          displayLimitInflationFactor: 1,
          priceInflationFactor: 1.1,
          percentileThresholdFor1559Fee: 75,
        },
      },
    ]),
  }
})

jest.mock('../../../services/quoteService.addresses.js', () => ({
  ...jest.requireActual('../../../services/quoteService.addresses.js'),
  getChainAddresses: jest.fn(),
}))

import { BigNumber } from '@ethersproject/bignumber'
import { beforeEach, describe, expect, it, jest } from '@jest/globals'
import { getChainAddresses } from '../../../services/quoteService.addresses.js'
import { isNativeTokenAddress } from '../../../graphql/utils/validation.js'
import { currencyFromChainAndAddress, isNativeCurrency } from '../../../graphql/utils/currencyResolver.js'
import { readErc20ApprovalInputs, readPermit2AllowanceForSpender } from './approvalOnChainReads.js'
import { buildLpPermitTypedData, probeLpPermit2Need } from './buildLpPermitTypedData.js'
import {
  buildApprovalGasEstimatesFromLocalFallback,
  shouldAttemptLiveEstimateGas,
  shouldSkipLiveFeeDataRpc,
} from './quoteGasEstimate.js'
import { checkApprovalLPService, checkApprovalService } from './approvalService.js'
import { getNPMAddress, getV4PositionManagerAddress } from '../config/lpServiceConfig.js'

const mockGetChainAddresses = getChainAddresses as jest.MockedFunction<typeof getChainAddresses>

describe('checkApprovalService', () => {
  beforeEach(() => {
    jest.mocked(readErc20ApprovalInputs).mockReset()
    jest.mocked(isNativeTokenAddress).mockReturnValue(false)
    jest.mocked(currencyFromChainAndAddress).mockReturnValue({ isNative: false } as never)
    jest.mocked(isNativeCurrency).mockReturnValue(false)
    jest.mocked(shouldAttemptLiveEstimateGas).mockReturnValue(false)
    jest.mocked(shouldSkipLiveFeeDataRpc).mockReturnValue(true)
    jest.mocked(buildApprovalGasEstimatesFromLocalFallback).mockImplementation(async (baseGasLimit) => [
      {
        type: 'legacy',
        gasLimit: baseGasLimit.mul(115).div(100).toHexString(),
        gasPrice: '0x3b9aca00',
        gasFee: '1000',
        strategy: {
          limitInflationFactor: 1.15,
          displayLimitInflationFactor: 1,
          priceInflationFactor: 1.1,
          percentileThresholdFor1559Fee: 75,
        },
      },
    ])
    mockGetChainAddresses.mockResolvedValue({
      permit2Address: '0x000000000022D473030F116dDEE9F6B43aC78BA3',
    } as never)
  })

  it('should return null approval and cancel for native ETH input', async () => {
    jest.mocked(isNativeTokenAddress).mockReturnValue(true)

    const result = await checkApprovalService({
      token: '0x0000000000000000000000000000000000000000',
      walletAddress: '0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f',
      amount: '0.01',
      chainId: 1,
    })

    expect(result.requestId).toMatch(/^approval_/)
    expect(result.approval).toBeNull()
    expect(result.cancel).toBeNull()
  })

  it('should return null approval for DEFAULT_NATIVE_ADDRESS sentinel', async () => {
    jest.mocked(isNativeTokenAddress).mockReturnValue(true)

    const result = await checkApprovalService({
      token: '0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE',
      walletAddress: '0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f',
      amount: '1',
      chainId: 1,
    })

    expect(result.approval).toBeNull()
    expect(result.cancel).toBeNull()
  })

  it('should embed gasLimit on approval tx when local Anvil skips live eth_estimateGas', async () => {
    jest.mocked(readErc20ApprovalInputs).mockResolvedValueOnce({
      decimals: 18,
      allowance: BigNumber.from(0),
    })

    const result = await checkApprovalService({
      token: '0x6B175474E89094C44Da98b954EedeAC495271d0F',
      walletAddress: '0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f',
      amount: '10000000000000000',
      chainId: 1,
      includeGasInfo: true,
    })

    expect(buildApprovalGasEstimatesFromLocalFallback).toHaveBeenCalled()
    expect(result.approval).not.toBeNull()
    expect(result.approval?.gasLimit).toBeDefined()
    expect(BigNumber.from(result.approval!.gasLimit!).gt(0)).toBe(true)
    expect(result.gasEstimates?.length).toBeGreaterThan(0)
  })
})

const WALLET = '0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f'
const TOKEN0 = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48'
const TOKEN1 = '0xdAC17F958D2ee523a2206206994597C13D831ec7'
const PM = '0x1234567890123456789012345678901234567890'

describe('checkApprovalLPService', () => {
  beforeEach(() => {
    jest.mocked(readErc20ApprovalInputs).mockReset()
    jest.mocked(probeLpPermit2Need).mockReset()
    jest.mocked(buildLpPermitTypedData).mockReset()
    jest.mocked(isNativeTokenAddress).mockReturnValue(false)
    jest.mocked(currencyFromChainAndAddress).mockReturnValue({ isNative: false } as never)
    jest.mocked(isNativeCurrency).mockReturnValue(false)
    mockGetChainAddresses.mockResolvedValue({
      permit2Address: '0x000000000022D473030F116dDEE9F6B43aC78BA3',
    } as never)
    jest.mocked(getV4PositionManagerAddress).mockReturnValue(PM)
    jest.mocked(getNPMAddress).mockReturnValue('0xC36442b4a4522E871399CD717aBDD847Ab11FE88')
    jest.mocked(readPermit2AllowanceForSpender).mockReset()
    jest.mocked(readPermit2AllowanceForSpender).mockResolvedValue(null)
    // ERC-20→Permit2 already approved so token0/1Approval stay null — focus on Permit2→PM path.
    jest.mocked(readErc20ApprovalInputs).mockResolvedValue({
      decimals: 6,
      allowance: BigNumber.from('0xffffffffffffffffffffffffffffffffffffffff'),
    })
  })

  it('should return PermitBatch permitData for V4 when both tokens need Permit2 allowance', async () => {
    const need0 = { token: TOKEN0, amountRaw: '1', needsPermit: true, nonce: 0 }
    const need1 = { token: TOKEN1, amountRaw: '2', needsPermit: true, nonce: 1 }
    const batchPermit = {
      domain: { name: 'Permit2', chainId: 1, verifyingContract: '0x000000000022D473030F116dDEE9F6B43aC78BA3' },
      types: { PermitBatch: [], PermitDetails: [] },
      values: { details: [{ token: TOKEN0 }, { token: TOKEN1 }], spender: PM, sigDeadline: '1' },
    }
    jest.mocked(probeLpPermit2Need).mockResolvedValueOnce(need0).mockResolvedValueOnce(need1)
    jest.mocked(buildLpPermitTypedData).mockReturnValue(batchPermit as never)

    const result = await checkApprovalLPService({
      walletAddress: WALLET,
      chainId: 1,
      token0: TOKEN0,
      token1: TOKEN1,
      amount0: '1',
      amount1: '2',
      protocol: 'V4',
    } as never)

    expect(probeLpPermit2Need).toHaveBeenCalledTimes(2)
    expect(buildLpPermitTypedData).toHaveBeenCalledWith({
      chainId: 1,
      spender: PM,
      needs: [need0, need1],
    })
    expect(result.permitData).toEqual(batchPermit)
    expect(result.token0PermitTransaction).toBeUndefined()
    expect(result.token1PermitTransaction).toBeUndefined()
  })

  it('should return PermitSingle permitData for V4 when only one token needs Permit2', async () => {
    const need0 = { token: TOKEN0, amountRaw: '1', needsPermit: true, nonce: 0 }
    const need1 = { token: TOKEN1, amountRaw: '2', needsPermit: false, nonce: 1 }
    const singlePermit = {
      domain: { name: 'Permit2', chainId: 1, verifyingContract: '0x000000000022D473030F116dDEE9F6B43aC78BA3' },
      types: { PermitSingle: [], PermitDetails: [] },
      values: {
        details: { token: TOKEN0, amount: '1', expiration: '2', nonce: '0' },
        spender: PM,
        sigDeadline: '1',
      },
    }
    jest.mocked(probeLpPermit2Need).mockResolvedValueOnce(need0).mockResolvedValueOnce(need1)
    jest.mocked(buildLpPermitTypedData).mockReturnValue(singlePermit as never)

    const result = await checkApprovalLPService({
      walletAddress: WALLET,
      chainId: 1,
      token0: TOKEN0,
      token1: TOKEN1,
      amount0: '1',
      amount1: '2',
      protocol: 'V4',
    } as never)

    expect(result.permitData).toEqual(singlePermit)
    expect(result.token0PermitTransaction).toBeUndefined()
  })

  it('should return on-chain permit txs when generatePermitAsTransaction is true', async () => {
    jest.mocked(readPermit2AllowanceForSpender).mockResolvedValue(null)

    const result = await checkApprovalLPService({
      walletAddress: WALLET,
      chainId: 1,
      token0: TOKEN0,
      token1: TOKEN1,
      amount0: '1',
      amount1: '2',
      protocol: 'V4',
      generatePermitAsTransaction: true,
    } as never)

    expect(probeLpPermit2Need).not.toHaveBeenCalled()
    expect(buildLpPermitTypedData).not.toHaveBeenCalled()
    expect(result.permitData).toBeUndefined()
    expect(result.token0PermitTransaction).toMatchObject({
      to: '0x000000000022D473030F116dDEE9F6B43aC78BA3',
      from: WALLET,
      chainId: 1,
    })
    expect(result.token1PermitTransaction).toMatchObject({
      to: '0x000000000022D473030F116dDEE9F6B43aC78BA3',
      from: WALLET,
      chainId: 1,
    })
  })

  it('should use on-chain permit txs for V3 (no typed permitData)', async () => {
    jest.mocked(readPermit2AllowanceForSpender).mockResolvedValue(null)

    const result = await checkApprovalLPService({
      walletAddress: WALLET,
      chainId: 1,
      token0: TOKEN0,
      token1: TOKEN1,
      amount0: '1',
      amount1: '2',
      protocol: 'V3',
    } as never)

    expect(probeLpPermit2Need).not.toHaveBeenCalled()
    expect(result.permitData).toBeUndefined()
    expect(result.token0PermitTransaction?.data).toMatch(/^0x/)
  })
})
