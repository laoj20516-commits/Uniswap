import { beforeEach, describe, expect, it, jest } from '@jest/globals'
import { BigNumber } from '@ethersproject/bignumber'

import { UNCONNECTED_ADDRESS } from '../../../constants/chainAddresses.js'
import {
  DEFAULT_GAS_STRATEGY,
  FeeType,
  type GasEstimate,
  generateGasEstimates,
  generateGasEstimatesWithBaseGasLimit,
} from './gasEstimates.js'
import {
  inflateGasLimitFromQuoteEstimate,
  resolveClassicGasEstimates,
  shouldAttemptLiveEstimateGas,
  SOR_DEFAULT_ESTIMATE_GAS_MULTIPLIER,
} from './quoteGasEstimate.js'
import type { ClassicQuote } from '../../../types/tradingApi.js'

jest.mock('./gasEstimates.js', () => ({
  ...jest.requireActual<typeof import('./gasEstimates.js')>('./gasEstimates.js'),
  generateGasEstimates: jest.fn(),
  generateGasEstimatesWithBaseGasLimit: jest.fn(),
}))

const mockGenerateGasEstimates = jest.mocked(generateGasEstimates)
const mockGenerateGasEstimatesWithBaseGasLimit = jest.mocked(generateGasEstimatesWithBaseGasLimit)

describe('quoteGasEstimate (official pipeline)', () => {
  beforeEach(() => {
    mockGenerateGasEstimates.mockReset()
    mockGenerateGasEstimatesWithBaseGasLimit.mockReset()
    delete process.env.REACT_APP_LOCAL_ANVIL_FORK
    delete process.env.RPC_LOCAL_NODE_EXCLUSIVE
  })

  it('should inflate gas limit by SOR default multiplier 1.2', () => {
    expect(inflateGasLimitFromQuoteEstimate(BigNumber.from(250_000)).toString()).toBe('300000')
    expect(SOR_DEFAULT_ESTIMATE_GAS_MULTIPLIER).toBe(1.2)
  })

  it('should not attempt live estimateGas for probe or unconnected sender', () => {
    expect(shouldAttemptLiveEstimateGas(UNCONNECTED_ADDRESS)).toBe(false)
    expect(shouldAttemptLiveEstimateGas('0x0000000000000000000000000000000000000002')).toBe(false)
    expect(shouldAttemptLiveEstimateGas('0x1234567890123456789012345678901234567890')).toBe(true)
  })

  it('should skip live estimateGas when local Anvil is preferred', () => {
    process.env.REACT_APP_LOCAL_ANVIL_FORK = 'true'
    expect(shouldAttemptLiveEstimateGas('0x1234567890123456789012345678901234567890')).toBe(false)
  })

  it('should follow official order: estimateGas → gasUseEstimate×1.2+fee → legacy', async () => {
    const liveEstimate: GasEstimate[] = [
      {
        gasPrice: '0x1',
        gasLimit: '0x2',
        type: FeeType.LEGACY,
        strategy: DEFAULT_GAS_STRATEGY,
        gasFee: '0x3',
      },
    ]
    mockGenerateGasEstimates.mockResolvedValueOnce(liveEstimate)

    const quote = { gasUseEstimate: '250000', gasPrice: '30000000000' } as ClassicQuote
    const result = await resolveClassicGasEstimates({
      transaction: { to: '0x1', from: '0x2', data: '0x', value: '0', chainId: 1 },
      fromAddress: '0x1234567890123456789012345678901234567890',
      chainId: 1,
      quote,
      effectiveGasStrategies: [DEFAULT_GAS_STRATEGY],
      mode: 'quotePoll',
      parseClassicQuoteBaseGasLimit: () => BigNumber.from(250_000),
      buildLegacyGasEstimatesFromQuote: () => [],
    })

    expect(mockGenerateGasEstimates).toHaveBeenCalledTimes(1)
    expect(mockGenerateGasEstimatesWithBaseGasLimit).not.toHaveBeenCalled()
    expect(result).toEqual(liveEstimate)
  })

  it('should use gasUseEstimate×1.2 + getFeeData when probe sender skips estimateGas', async () => {
    const feeEstimate: GasEstimate[] = [
      {
        gasPrice: '0x10',
        gasLimit: '0x20',
        type: FeeType.LEGACY,
        strategy: DEFAULT_GAS_STRATEGY,
        gasFee: '0x30',
      },
    ]
    mockGenerateGasEstimatesWithBaseGasLimit.mockResolvedValueOnce(feeEstimate)

    const quote = { gasUseEstimate: '250000', gasPrice: '30000000000' } as ClassicQuote
    const probe = '0x0000000000000000000000000000000000000002'
    const result = await resolveClassicGasEstimates({
      transaction: { to: '0x1', from: probe, data: '0x', value: '0', chainId: 1 },
      fromAddress: probe,
      chainId: 1,
      quote,
      effectiveGasStrategies: [DEFAULT_GAS_STRATEGY],
      mode: 'quotePoll',
      parseClassicQuoteBaseGasLimit: () => BigNumber.from(250_000),
      buildLegacyGasEstimatesFromQuote: () => [],
    })

    expect(mockGenerateGasEstimates).not.toHaveBeenCalled()
    expect(mockGenerateGasEstimatesWithBaseGasLimit).toHaveBeenCalledTimes(1)
    const inflatedArg = mockGenerateGasEstimatesWithBaseGasLimit.mock.calls[0]?.[4]
    expect(inflatedArg).toBeDefined()
    expect((inflatedArg as BigNumber).toString()).toBe('300000')
    expect(result).toEqual(feeEstimate)
  })

  it('should skip gasUseEstimate fee pipeline when local Anvil is preferred', async () => {
    process.env.REACT_APP_LOCAL_ANVIL_FORK = 'true'
    const legacy: GasEstimate[] = [
      {
        gasPrice: '0x99',
        gasLimit: '0xaa',
        type: FeeType.LEGACY,
        strategy: DEFAULT_GAS_STRATEGY,
        gasFee: '0xbb',
      },
    ]
    const buildLegacy = jest.fn(() => legacy)

    const quote = { gasUseEstimate: '250000', gasPrice: '30000000000' } as ClassicQuote
    const result = await resolveClassicGasEstimates({
      transaction: { to: '0x1', from: '0x2', data: '0x', value: '0', chainId: 1 },
      fromAddress: '0x1234567890123456789012345678901234567890',
      chainId: 1,
      quote,
      effectiveGasStrategies: [DEFAULT_GAS_STRATEGY],
      mode: 'quotePoll',
      parseClassicQuoteBaseGasLimit: () => BigNumber.from(250_000),
      buildLegacyGasEstimatesFromQuote: buildLegacy,
    })

    expect(mockGenerateGasEstimates).not.toHaveBeenCalled()
    expect(mockGenerateGasEstimatesWithBaseGasLimit).not.toHaveBeenCalled()
    expect(buildLegacy).not.toHaveBeenCalled()
    expect(result.length).toBe(1)
    const expectedLimit = inflateGasLimitFromQuoteEstimate(BigNumber.from(250_000))
      .mul(Math.floor(DEFAULT_GAS_STRATEGY.limitInflationFactor * 100))
      .div(100)
    expect(result[0].gasLimit).toBe(expectedLimit.toHexString())
  })
})
