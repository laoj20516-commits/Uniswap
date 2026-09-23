import { beforeEach, describe, expect, it, jest } from '@jest/globals'
import { BigNumber } from '@ethersproject/bignumber'
import { DEFAULT_GAS_STRATEGY, FeeType } from '../routes/tradingApi/services/gasEstimates.js'
import type { InfuraSuggestedGasFees } from './infuraGasService.js'

const mockGetSuggestedGasFees = jest.fn<() => Promise<InfuraSuggestedGasFees | null>>()

jest.mock('./infuraGasService.js', () => {
  const actual = jest.requireActual('./infuraGasService.js') as typeof import('./infuraGasService.js')
  return {
    ...actual,
    getSuggestedGasFeesFromInfuraGasApi: () => mockGetSuggestedGasFees(),
  }
})

import { parseGasApiNumberToWei } from './infuraGasService.js'
import {
  buildGasEstimateFromInfuraTier,
  buildGasEstimatesFromInfuraFees,
} from './infuraGasEstimateBuilder.js'

describe('infuraGasEstimateBuilder', () => {
  beforeEach(() => {
    mockGetSuggestedGasFees.mockReset()
  })

  describe('parseGasApiNumberToWei', () => {
    it('should parse gwei and wei string variants consistently', () => {
      expect(parseGasApiNumberToWei('25')?.toString()).toBe('25000000000')
      expect(parseGasApiNumberToWei('25000000000')?.toString()).toBe('25000000000')
      expect(parseGasApiNumberToWei(25)?.toString()).toBe('25000000000')
    })
  })

  describe('buildGasEstimateFromInfuraTier', () => {
    it('should build EIP-1559 estimate when tier has max and priority fees', () => {
      const estimate = buildGasEstimateFromInfuraTier(
        DEFAULT_GAS_STRATEGY,
        BigNumber.from(21000),
        {
          suggestedMaxFeePerGas: '30',
          suggestedMaxPriorityFeePerGas: '2',
        },
        true,
      )
      expect(estimate).not.toBeNull()
      expect(estimate?.type).toBe(FeeType.EIP1559)
      expect(estimate).toHaveProperty('maxFeePerGas')
      expect(estimate).toHaveProperty('maxPriorityFeePerGas')
    })

    it('should build legacy estimate when only max fee is present', () => {
      const estimate = buildGasEstimateFromInfuraTier(
        DEFAULT_GAS_STRATEGY,
        BigNumber.from(21000),
        { suggestedMaxFeePerGas: '20' },
        false,
      )
      expect(estimate?.type).toBe(FeeType.LEGACY)
      expect(estimate).toHaveProperty('gasPrice')
    })
  })

  describe('buildGasEstimatesFromInfuraFees', () => {
    it('should return empty array when Infura returns null', async () => {
      mockGetSuggestedGasFees.mockResolvedValue(null)
      const result = await buildGasEstimatesFromInfuraFees({
        chainId: 1,
        gasStrategies: [DEFAULT_GAS_STRATEGY],
        baseGasLimit: BigNumber.from(21000),
      })
      expect(result).toEqual([])
    })

    it('should return one estimate per strategy from medium tier', async () => {
      mockGetSuggestedGasFees.mockResolvedValue({
        medium: { suggestedMaxFeePerGas: '25', suggestedMaxPriorityFeePerGas: '2' },
      })
      const result = await buildGasEstimatesFromInfuraFees({
        chainId: 1,
        gasStrategies: [DEFAULT_GAS_STRATEGY, { ...DEFAULT_GAS_STRATEGY, priceInflationFactor: 2 }],
        baseGasLimit: BigNumber.from(100000),
        preferEip1559: true,
      })
      expect(result).toHaveLength(2)
      expect(result[0]?.type).toBe(FeeType.EIP1559)
    })
  })
})
