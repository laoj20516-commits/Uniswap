import type { PreloadedState } from '@reduxjs/toolkit'
import type { MobileState } from 'src/app/mobileReducer'
import { renderHookWithProviders } from 'src/test/render'
import { DAI, USDC_MAINNET } from 'uniswap/src/constants/tokens'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { FeatureFlags, getFeatureFlagName } from 'uniswap/src/features/gating/flags'
import { useSwapDelegationAddress } from 'uniswap/src/features/smartWallet/delegation/hooks/useSwapDelegationAddress'
import { useDerivedSwapInfo } from 'uniswap/src/features/transactions/swap/contexts/hooks/useDerivedSwapInfo'
import { createMockDerivedSwapInfo } from 'uniswap/src/test/fixtures/transactions/swap'

jest.mock('uniswap/src/features/transactions/swap/contexts/hooks/useDerivedSwapInfo', () => ({
  useDerivedSwapInfo: jest.fn(),
}))

const SMART_WALLET_GATE = getFeatureFlagName(FeatureFlags.SmartWallet)
const DELEGATE_IMPL = '0x0000000000000000000000000000000000000da7'

const baseChainDerived = createMockDerivedSwapInfo(
  USDC_MAINNET,
  DAI,
  '1000000',
  '1000000000000000000',
  {
    chainId: UniverseChainId.Base,
  },
)

describe('useSwapDelegationAddress (mobile)', () => {
  const mockedUseDerivedSwapInfo = jest.mocked(useDerivedSwapInfo)

  beforeEach(() => {
    mockedUseDerivedSwapInfo.mockReturnValue(baseChainDerived)
  })

  it('should return undefined when SmartWallet gate is off', () => {
    const { result } = renderHookWithProviders(() => useSwapDelegationAddress(), {
      withSwapFormProvider: true,
      statsigGateValues: {},
      preloadedState: {
        delegation: {
          delegations: { [String(UniverseChainId.Base)]: DELEGATE_IMPL },
          activeChainId: UniverseChainId.Base,
        },
      } as PreloadedState<MobileState>,
    })
    expect(result.current).toBeUndefined()
  })

  it('should return delegate implementation for the swap chain when gate is on', () => {
    const { result } = renderHookWithProviders(() => useSwapDelegationAddress(), {
      withSwapFormProvider: true,
      statsigGateValues: { [SMART_WALLET_GATE]: true },
      preloadedState: {
        delegation: {
          delegations: { [String(UniverseChainId.Base)]: DELEGATE_IMPL },
          activeChainId: UniverseChainId.Base,
        },
      } as PreloadedState<MobileState>,
    })
    expect(result.current).toBe(DELEGATE_IMPL)
  })

  it('should return undefined when gate is on but no delegation for that chain', () => {
    mockedUseDerivedSwapInfo.mockReturnValue(
      createMockDerivedSwapInfo(USDC_MAINNET, DAI, '1000000', '1000000000000000000', {
        chainId: UniverseChainId.Optimism,
      }),
    )
    const { result } = renderHookWithProviders(() => useSwapDelegationAddress(), {
      withSwapFormProvider: true,
      statsigGateValues: { [SMART_WALLET_GATE]: true },
      preloadedState: {
        delegation: {
          delegations: { [String(UniverseChainId.Base)]: DELEGATE_IMPL },
          activeChainId: UniverseChainId.Base,
        },
      } as PreloadedState<MobileState>,
    })
    expect(result.current).toBeUndefined()
  })
})
