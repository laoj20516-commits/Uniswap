import { FeeAmount } from '@laotl5342/v3-sdk'
import {
  FEE_SELECTOR_FEE_TIERS,
  isFeeTierSupportedOnChain,
} from 'components/FeeSelector/shared'
import { UniverseChainId } from 'uniswap/src/features/chains/types'

describe('FeeSelector shared helpers', () => {
  it('should list all fee tiers used by FeeSelector', () => {
    expect(FEE_SELECTOR_FEE_TIERS).toEqual([
      FeeAmount.LOWEST,
      FeeAmount.LOW_200,
      FeeAmount.LOW_300,
      FeeAmount.LOW_400,
      FeeAmount.LOW,
      FeeAmount.MEDIUM,
      FeeAmount.HIGH,
    ])
  })

  it('should treat Base-only tiers as unsupported on Mainnet', () => {
    expect(isFeeTierSupportedOnChain(FeeAmount.LOW_200, UniverseChainId.Mainnet)).toBe(false)
    expect(isFeeTierSupportedOnChain(FeeAmount.MEDIUM, UniverseChainId.Mainnet)).toBe(true)
  })

  it('should treat Base-only tiers as supported on Base', () => {
    expect(isFeeTierSupportedOnChain(FeeAmount.LOW_200, UniverseChainId.Base)).toBe(true)
  })
})
