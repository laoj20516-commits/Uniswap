import { beforeEach, describe, expect, it, jest } from '@jest/globals'
import { BigNumber } from '@ethersproject/bignumber'

const mockGetRpcProviderByChainId = jest.fn()

jest.mock('../../../utils/rpc.js', () => ({
  getRpcProviderByChainId: (...args: unknown[]) => mockGetRpcProviderByChainId(...args),
}))

import {
  __resolveMainnetGasEstimateRpcUrlForTests,
  generateGasEstimates,
  DEFAULT_GAS_STRATEGY,
} from './gasEstimates.js'
import { UNCONNECTED_ADDRESS } from '../../../constants/chainAddresses.js'

describe('gasEstimates fixed provider', () => {
  const chainIdPolygon = 137

  beforeEach(() => {
    mockGetRpcProviderByChainId.mockReset()
    delete process.env.GAS_ESTIMATE_RPC_URL
    delete process.env.GAS_ESTIMATE_RPC_URL_1
    delete process.env.GAS_ESTIMATE_RPC_URL_MAINNET
  })

  it('should default mainnet gas-estimate rpc url to local stable source', () => {
    expect(__resolveMainnetGasEstimateRpcUrlForTests()).toBe('http://127.0.0.1:8545')
  })

  it('should allow env override for mainnet fixed gas-estimate provider URL', () => {
    process.env.GAS_ESTIMATE_RPC_URL = 'http://127.0.0.1:18545'

    expect(__resolveMainnetGasEstimateRpcUrlForTests()).toBe('http://127.0.0.1:18545')
  })

  it('should keep non-mainnet gas-estimate provider on default rpc path', async () => {
    mockGetRpcProviderByChainId.mockReturnValue({
      estimateGas: jest.fn().mockImplementation(async () => BigNumber.from(21000)),
      getFeeData: jest.fn().mockImplementation(async () => ({ maxFeePerGas: null, maxPriorityFeePerGas: null })),
      getGasPrice: jest.fn().mockImplementation(async () => BigNumber.from(1)),
    })

    await generateGasEstimates(
      { to: '0x1', from: '0x2', data: '0x', value: '0', chainId: chainIdPolygon },
      '0x2',
      chainIdPolygon,
      [DEFAULT_GAS_STRATEGY]
    )

    expect(mockGetRpcProviderByChainId).toHaveBeenCalledWith(chainIdPolygon)
  })

  describe('placeholder sender short-circuit', () => {
    it('should skip estimateGas and return [] when fromAddress is UNCONNECTED_ADDRESS (quote-only / not connected)', async () => {
      const estimateGas = jest.fn()
      mockGetRpcProviderByChainId.mockReturnValue({
        estimateGas,
        getFeeData: jest.fn(),
        getGasPrice: jest.fn(),
      })

      const result = await generateGasEstimates(
        { to: '0x1', from: UNCONNECTED_ADDRESS, data: '0x', value: '0', chainId: chainIdPolygon },
        UNCONNECTED_ADDRESS,
        chainIdPolygon,
        [DEFAULT_GAS_STRATEGY]
      )

      // 关键：RPC 绝不应该被调到；让 caller 走 quote.gasUseEstimate 兜底
      expect(estimateGas).not.toHaveBeenCalled()
      expect(mockGetRpcProviderByChainId).not.toHaveBeenCalled()
      expect(result).toEqual([])
    })

    it('should be case-insensitive when comparing fromAddress to UNCONNECTED_ADDRESS', async () => {
      const estimateGas = jest.fn()
      mockGetRpcProviderByChainId.mockReturnValue({
        estimateGas,
        getFeeData: jest.fn(),
        getGasPrice: jest.fn(),
      })

      const result = await generateGasEstimates(
        { to: '0x1', from: UNCONNECTED_ADDRESS.toLowerCase(), data: '0x', value: '0', chainId: chainIdPolygon },
        UNCONNECTED_ADDRESS.toLowerCase(),
        chainIdPolygon,
        [DEFAULT_GAS_STRATEGY]
      )

      expect(estimateGas).not.toHaveBeenCalled()
      expect(result).toEqual([])
    })

    it('should NOT short-circuit for a real (non-placeholder) sender', async () => {
      const estimateGas = jest.fn().mockImplementation(async () => BigNumber.from(21000))
      mockGetRpcProviderByChainId.mockReturnValue({
        estimateGas,
        getFeeData: jest.fn().mockImplementation(async () => ({
          maxFeePerGas: null,
          maxPriorityFeePerGas: null,
        })),
        getGasPrice: jest.fn().mockImplementation(async () => BigNumber.from(1)),
      })

      const realAddress = '0x5E2fc6469A748218E2526A5090b5eAD013C794A3'
      await generateGasEstimates(
        { to: '0x1', from: realAddress, data: '0x', value: '0', chainId: chainIdPolygon },
        realAddress,
        chainIdPolygon,
        [DEFAULT_GAS_STRATEGY]
      )

      expect(estimateGas).toHaveBeenCalledTimes(1)
    })
  })
})
