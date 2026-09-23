import type { PreloadedState } from '@reduxjs/toolkit'
import { DAI, USDC_MAINNET } from 'uniswap/src/constants/tokens'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { FeatureFlags, getFeatureFlagName } from 'uniswap/src/features/gating/flags'
import { useSwapDelegationAddress } from 'uniswap/src/features/smartWallet/delegation/hooks/useSwapDelegationAddress'
import { useDerivedSwapInfo } from 'uniswap/src/features/transactions/swap/contexts/hooks/useDerivedSwapInfo'
import type { UniswapState } from 'uniswap/src/state/uniswapReducer'
import { createMockDerivedSwapInfo } from 'uniswap/src/test/fixtures/transactions/swap'
import { renderHook } from 'uniswap/src/test/test-utils'

jest.mock('uniswap/src/features/transactions/swap/contexts/hooks/useDerivedSwapInfo', () => ({
  useDerivedSwapInfo: jest.fn(),
}))

/** Same gate name as production `useFeatureFlag(FeatureFlags.SmartWallet)` (Statsig `smart-wallet`). */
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

describe('useSwapDelegationAddress', () => {
  const mockedUseDerivedSwapInfo = jest.mocked(useDerivedSwapInfo)

  beforeEach(() => {
    mockedUseDerivedSwapInfo.mockReturnValue(baseChainDerived)
  })

  it('should return undefined when SmartWallet feature gate is off', () => {
    const { result } = renderHook(() => useSwapDelegationAddress(), {
      withSwapFormProvider: true,
      statsigGateValues: {},
      preloadedState: {
        delegation: {
          delegations: { [String(UniverseChainId.Base)]: DELEGATE_IMPL },
          activeChainId: UniverseChainId.Base,
        },
      } as PreloadedState<UniswapState>,
    })
    expect(result.current).toBeUndefined()
  })

  it('should return delegate implementation for the active swap chain when gate is on', () => {
    const { result } = renderHook(() => useSwapDelegationAddress(), {
      withSwapFormProvider: true,
      statsigGateValues: { [SMART_WALLET_GATE]: true },
      preloadedState: {
        delegation: {
          delegations: { [String(UniverseChainId.Base)]: DELEGATE_IMPL },
          activeChainId: UniverseChainId.Base,
        },
      } as PreloadedState<UniswapState>,
    })
    expect(result.current).toBe(DELEGATE_IMPL)
  })

  it('should return undefined when gate is on but Redux has no mapping for that chain', () => {
    mockedUseDerivedSwapInfo.mockReturnValue(
      createMockDerivedSwapInfo(USDC_MAINNET, DAI, '1000000', '1000000000000000000', {
        chainId: UniverseChainId.Optimism,
      }),
    )
    const { result } = renderHook(() => useSwapDelegationAddress(), {
      withSwapFormProvider: true,
      statsigGateValues: { [SMART_WALLET_GATE]: true },
      preloadedState: {
        delegation: {
          delegations: { [String(UniverseChainId.Base)]: DELEGATE_IMPL },
          activeChainId: UniverseChainId.Base,
        },
      } as PreloadedState<UniswapState>,
    })
    expect(result.current).toBeUndefined()
  })
})
