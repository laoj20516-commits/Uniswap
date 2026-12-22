import { UniverseChainId } from 'uniswap/src/features/chains/types'
import {
  DEFAULT_APPROVE_FALLBACK_GAS_UNITS,
  DEFAULT_WRAP_FALLBACK_GAS_UNITS,
  WRAP_FALLBACK_ASSUMED_GAS_PRICE_WEI,
  getApproveFallbackGasUnits,
  getWrapFallbackFeeWeiEstimate,
  getWrapFallbackGasUnits,
} from 'uniswap/src/features/transactions/swap/review/services/swapTxAndGasInfoService/constants'

describe('getApproveFallbackGasUnits', () => {
  it('should return default for unknown chain id', () => {
    expect(getApproveFallbackGasUnits(999_001)).toBe(DEFAULT_APPROVE_FALLBACK_GAS_UNITS)
  })

  it('should return per-chain override for Mainnet', () => {
    expect(getApproveFallbackGasUnits(UniverseChainId.Mainnet)).toBe(65_000)
  })

  it('should return per-chain override for Optimism', () => {
    expect(getApproveFallbackGasUnits(UniverseChainId.Optimism)).toBe(85_000)
  })

  it('should return per-chain override for Zksync', () => {
    expect(getApproveFallbackGasUnits(UniverseChainId.Zksync)).toBe(120_000)
  })
})

describe('getWrapFallbackGasUnits', () => {
  it('should return default for unknown chain id', () => {
    expect(getWrapFallbackGasUnits(999_001)).toBe(DEFAULT_WRAP_FALLBACK_GAS_UNITS)
  })

  it('should return per-chain override for Mainnet', () => {
    expect(getWrapFallbackGasUnits(UniverseChainId.Mainnet)).toBe(45_000)
  })

  it('should return per-chain override for Optimism', () => {
    expect(getWrapFallbackGasUnits(UniverseChainId.Optimism)).toBe(58_000)
  })

  it('should return per-chain override for Zksync', () => {
    expect(getWrapFallbackGasUnits(UniverseChainId.Zksync)).toBe(85_000)
  })
})

describe('getWrapFallbackFeeWeiEstimate', () => {
  it('should scale gas units by assumed gas price wei', () => {
    expect(getWrapFallbackFeeWeiEstimate(UniverseChainId.Mainnet)).toBe(
      45_000 * WRAP_FALLBACK_ASSUMED_GAS_PRICE_WEI,
    )
    expect(getWrapFallbackFeeWeiEstimate(UniverseChainId.Optimism)).toBe(
      58_000 * WRAP_FALLBACK_ASSUMED_GAS_PRICE_WEI,
    )
  })
})
