import { beforeEach, describe, expect, it, jest } from '@jest/globals'
import { FeeType, type GasEstimate } from './tradingApi/services/gasEstimates.js'

const mockGenerateGasEstimates = jest.fn<() => Promise<GasEstimate[]>>()
const mockGenerateGasEstimatesWithBaseGasLimit = jest.fn<() => Promise<GasEstimate[]>>()
const mockBuildGasEstimatesFromInfuraFees = jest.fn<() => Promise<GasEstimate[]>>()

jest.mock('../services/infuraGasApiConfig.js', () => ({
  isInfuraGasApiConfigured: () => true,
}))

jest.mock('../services/infuraGasEstimateBuilder.js', () => ({
  buildGasEstimatesFromInfuraFees: () => mockBuildGasEstimatesFromInfuraFees(),
}))

jest.mock('./tradingApi/services/gasEstimates.js', () => {
  const actual = jest.requireActual('./tradingApi/services/gasEstimates.js') as typeof import('./tradingApi/services/gasEstimates.js')
  return {
    ...actual,
    chainSupportsEip1559: jest.fn<() => Promise<boolean>>().mockResolvedValue(true),
    generateGasEstimates: () => mockGenerateGasEstimates(),
    generateGasEstimatesWithBaseGasLimit: () => mockGenerateGasEstimatesWithBaseGasLimit(),
  }
})

import {
  estimateGasFeeForTransaction,
  parseChainIdForGasFee,
  resolveEstimateGasStyle,
  resolveFallbackGasLimit,
} from './gasFeeService.js'
import {
  encodePermit2ApproveCalldata,
  ERC20_APPROVE_METHOD_HASH,
  PERMIT2_APPROVE_METHOD_HASH,
} from 'utilities/src/calldata/encodePermit2ApproveCalldata.js'

const FEE_LEGACY = FeeType.LEGACY
const FEE_EIP1559 = FeeType.EIP1559

const TEST_GAS_STRATEGY = {
  limitInflationFactor: 1.15,
  displayLimitInflationFactor: 1,
  priceInflationFactor: 1.5,
  percentileThresholdFor1559Fee: 75,
}

describe('gasFeeService', () => {
  beforeEach(() => {
    mockGenerateGasEstimates.mockReset()
    mockGenerateGasEstimatesWithBaseGasLimit.mockReset()
    mockBuildGasEstimatesFromInfuraFees.mockReset()
    mockBuildGasEstimatesFromInfuraFees.mockResolvedValue([])
  })

  describe('parseChainIdForGasFee', () => {
    it('should return null for empty or invalid chainId', () => {
      expect(parseChainIdForGasFee(undefined)).toBeNull()
      expect(parseChainIdForGasFee('')).toBeNull()
      expect(parseChainIdForGasFee('abc')).toBeNull()
      expect(parseChainIdForGasFee(-1)).toBeNull()
    })

    it('should parse string and number chainId variants the same', () => {
      expect(parseChainIdForGasFee(1)).toBe(1)
      expect(parseChainIdForGasFee('137')).toBe(137)
    })
  })

  describe('resolveFallbackGasLimit', () => {
    it('should use explicit gasLimit when provided', () => {
      expect(resolveFallbackGasLimit({ chainId: 1, gasLimit: '300000' }).toString()).toBe('300000')
    })

    it('should use 21000 for empty calldata and 500000 when data is present', () => {
      expect(resolveFallbackGasLimit({ chainId: 1 }).toString()).toBe('21000')
      expect(resolveFallbackGasLimit({ chainId: 1, data: '0xdeadbeef' }).toString()).toBe('500000')
    })
  })

  describe('resolveEstimateGasStyle', () => {
    it('should classify ERC20 approve and Permit2 approve as approval', () => {
      expect(
        resolveEstimateGasStyle({
          data: `0x${ERC20_APPROVE_METHOD_HASH}${'00'.repeat(64)}`,
        } as never),
      ).toBe('approval')
      expect(
        resolveEstimateGasStyle({
          data: encodePermit2ApproveCalldata(
            '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2',
            '0x66a9893cC07D91D95644AEDD05D03f95e1dBA8Af',
            2n ** 160n - 1n,
            1,
          ),
        } as never),
      ).toBe('approval')
      expect(resolveEstimateGasStyle({ data: `0x${PERMIT2_APPROVE_METHOD_HASH}` } as never)).toBe('approval')
    })

    it('should classify empty or Universal Router execute as swap', () => {
      expect(resolveEstimateGasStyle({ data: '0x' } as never)).toBe('swap')
      expect(resolveEstimateGasStyle({ data: '0x3593564c' + '00'.repeat(32) } as never)).toBe('swap')
    })
  })

  describe('estimateGasFeeForTransaction', () => {
    it('should return 400-shaped error when chainId is invalid', async () => {
      const result = await estimateGasFeeForTransaction({ chainId: '' })
      expect(result).toEqual({
        errorCode: 'RequestValidationError',
        detail: 'chainId is required and must be a positive number',
      })
    })

    it('should return gasEstimates from generateGasEstimates when RPC path succeeds', async () => {
      const estimate: GasEstimate = {
        gasPrice: '0x1',
        gasLimit: '0x5208',
        type: FEE_LEGACY,
        strategy: TEST_GAS_STRATEGY,
        gasFee: '0x2',
      }
      mockGenerateGasEstimates.mockResolvedValue([estimate])

      const result = await estimateGasFeeForTransaction({
        chainId: 1,
        to: '0x0000000000000000000000000000000000000001',
        from: '0x0000000000000000000000000000000000000002',
      })

      expect(result).toEqual({ gasEstimates: [estimate] })
      expect(mockGenerateGasEstimatesWithBaseGasLimit).not.toHaveBeenCalled()
    })

    it('should fall back to generateGasEstimatesWithBaseGasLimit when estimateGas returns empty', async () => {
      mockGenerateGasEstimates.mockResolvedValue([])
      const fallbackEstimate: GasEstimate = {
        maxFeePerGas: '0x3',
        maxPriorityFeePerGas: '0x1',
        gasLimit: '0x7a120',
        type: FEE_EIP1559,
        strategy: TEST_GAS_STRATEGY,
        gasFee: '0x4',
      }
      mockGenerateGasEstimatesWithBaseGasLimit.mockResolvedValue([fallbackEstimate])

      const result = await estimateGasFeeForTransaction({
        chainId: 1,
        to: '0x0000000000000000000000000000000000000001',
        data: '0xabcdef',
      })

      expect(result).toEqual({ gasEstimates: [fallbackEstimate] })
      expect(mockGenerateGasEstimatesWithBaseGasLimit).toHaveBeenCalled()
    })

    it('should use Infura multi-strategy fallback when RPC and base-limit paths both fail', async () => {
      mockGenerateGasEstimates.mockResolvedValue([])
      mockGenerateGasEstimatesWithBaseGasLimit.mockResolvedValue([])
      const infuraEstimate: GasEstimate = {
        maxFeePerGas: '0x3',
        maxPriorityFeePerGas: '0x1',
        gasLimit: '0x5208',
        type: FEE_EIP1559,
        strategy: TEST_GAS_STRATEGY,
        gasFee: '0x4',
      }
      mockBuildGasEstimatesFromInfuraFees.mockResolvedValue([infuraEstimate])

      const result = await estimateGasFeeForTransaction({
        chainId: 1,
        to: '0x0000000000000000000000000000000000000001',
      })

      expect(result).toEqual({ gasEstimates: [infuraEstimate] })
      expect(mockBuildGasEstimatesFromInfuraFees).toHaveBeenCalled()
    })

    it('should return GasEstimationUnavailable when all strategies fail', async () => {
      mockGenerateGasEstimates.mockResolvedValue([])
      mockGenerateGasEstimatesWithBaseGasLimit.mockResolvedValue([])
      mockBuildGasEstimatesFromInfuraFees.mockResolvedValue([])

      const result = await estimateGasFeeForTransaction({ chainId: 1, to: '0x1' })

      expect(result).toEqual({
        errorCode: 'GasEstimationUnavailable',
        detail: 'Unable to estimate gas for chainId 1',
      })
    })
  })
})
