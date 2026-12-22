import { beforeEach, describe, expect, it, jest } from '@jest/globals'
import { BigNumber } from '@ethersproject/bignumber'
import type { TransactionRequest } from '../../../types/tradingApi.js'
import {
  FeeType,
  generateGasEstimates,
  generateGasEstimatesWithBaseGasLimit,
  type GasEstimate,
} from './gasEstimates.js'
import { buildGasEstimatesFromConfiguredBaseLimit, shouldSkipLiveFeeDataRpc } from './quoteGasEstimate.js'
import { attachLpTransactionGas, DEFAULT_LP_FALLBACK_GAS_UNITS } from './lpGasEstimate.js'

jest.mock('./gasEstimates.js', () => ({
  ...jest.requireActual<typeof import('./gasEstimates.js')>('./gasEstimates.js'),
  generateGasEstimates: jest.fn(),
  generateGasEstimatesWithBaseGasLimit: jest.fn(),
}))

jest.mock('./quoteGasEstimate.js', () => ({
  ...jest.requireActual<typeof import('./quoteGasEstimate.js')>('./quoteGasEstimate.js'),
  shouldSkipLiveFeeDataRpc: jest.fn(() => true),
  buildGasEstimatesFromConfiguredBaseLimit: jest.fn(),
}))

const mockGenerateGasEstimates = jest.mocked(generateGasEstimates)
const mockGenerateGasEstimatesWithBaseGasLimit = jest.mocked(generateGasEstimatesWithBaseGasLimit)
const mockBuildLocalFallback = jest.mocked(buildGasEstimatesFromConfiguredBaseLimit)
const mockShouldSkipLiveFeeDataRpc = jest.mocked(shouldSkipLiveFeeDataRpc)

describe('attachLpTransactionGas', () => {
  const baseTx = {
    to: '0xbd216513d74c8cf14cf4747e6aaa6420ff64ee9e',
    from: '0x23618e81e3f5cdf7f54c3d65f7fbc0abf5b21e8f',
    data: '0xac9650d8',
    value: '0x1',
    chainId: 1,
  } as TransactionRequest

  beforeEach(() => {
    mockGenerateGasEstimates.mockReset()
    mockGenerateGasEstimatesWithBaseGasLimit.mockReset()
    mockBuildLocalFallback.mockReset()
    mockShouldSkipLiveFeeDataRpc.mockReturnValue(true)
    delete process.env.REACT_APP_LOCAL_ANVIL_FORK
    delete process.env.RPC_LOCAL_NODE_EXCLUSIVE
  })

  it('should attach gasLimit from live eth_estimateGas so client send skips estimateGas', async () => {
    mockShouldSkipLiveFeeDataRpc.mockReturnValue(false)
    const live: GasEstimate = {
      type: FeeType.LEGACY,
      gasLimit: '0x100000',
      gasPrice: '0x3b9aca00',
      gasFee: '0x3b9aca0000000',
      strategy: {
        limitInflationFactor: 1.15,
        displayLimitInflationFactor: 1,
        priceInflationFactor: 1.5,
        percentileThresholdFor1559Fee: 75,
      },
    }
    mockGenerateGasEstimates.mockResolvedValueOnce([live])

    const result = await attachLpTransactionGas(baseTx)

    expect(result.transaction.gasLimit).toBe('0x100000')
    expect(result.transaction.gasPrice).toBe('0x3b9aca00')
    expect(result.gasFee).toBe('0x3b9aca0000000')
    expect(mockGenerateGasEstimates).toHaveBeenCalledWith(
      baseTx,
      baseTx.from,
      1,
      expect.any(Array),
      'swap',
    )
  })

  it('should skip live eth_estimateGas on local Anvil and attach fallback gasLimit', async () => {
    // shouldAttemptLiveEstimateGas is real; mark Anvil preferred.
    process.env.REACT_APP_LOCAL_ANVIL_FORK = 'true'
    mockBuildLocalFallback.mockResolvedValueOnce([
      {
        type: FeeType.LEGACY,
        gasLimit: BigNumber.from(DEFAULT_LP_FALLBACK_GAS_UNITS).mul(115).div(100).toHexString(),
        gasPrice: '0x4a817c800',
        gasFee: '0x1',
        strategy: {
          limitInflationFactor: 1.15,
          displayLimitInflationFactor: 1,
          priceInflationFactor: 1.5,
          percentileThresholdFor1559Fee: 75,
        },
      },
    ])

    const result = await attachLpTransactionGas(baseTx)

    expect(mockGenerateGasEstimates).not.toHaveBeenCalled()
    expect(result.transaction.gasLimit).toBeDefined()
    expect(mockBuildLocalFallback).toHaveBeenCalledWith(
      BigNumber.from(DEFAULT_LP_FALLBACK_GAS_UNITS),
      1,
      expect.any(Array),
    )
    delete process.env.REACT_APP_LOCAL_ANVIL_FORK
  })

  it('should use LP fallback gas units when live estimate is empty (non-local)', async () => {
    delete process.env.REACT_APP_LOCAL_ANVIL_FORK
    delete process.env.RPC_LOCAL_NODE_EXCLUSIVE
    mockShouldSkipLiveFeeDataRpc.mockReturnValue(false)
    mockGenerateGasEstimates.mockResolvedValueOnce([])
    mockGenerateGasEstimatesWithBaseGasLimit.mockResolvedValueOnce([
      {
        type: FeeType.LEGACY,
        gasLimit: BigNumber.from(DEFAULT_LP_FALLBACK_GAS_UNITS).mul(115).div(100).toHexString(),
        gasPrice: '0x4a817c800',
        gasFee: '0x1',
        strategy: {
          limitInflationFactor: 1.15,
          displayLimitInflationFactor: 1,
          priceInflationFactor: 1.5,
          percentileThresholdFor1559Fee: 75,
        },
      },
    ])

    const result = await attachLpTransactionGas(baseTx)

    expect(result.transaction.gasLimit).toBeDefined()
    expect(mockGenerateGasEstimatesWithBaseGasLimit).toHaveBeenCalled()
  })
})
