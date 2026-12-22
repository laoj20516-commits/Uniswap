import { renderHook } from '@testing-library/react-native'
import { type PropsWithChildren } from 'react'
import {
  FeatureFlagClient,
  FeatureFlags,
  getFeatureFlagName,
} from 'uniswap/src/features/gating/flags'
import { StatsigTestProvider } from 'uniswap/src/features/gating/StatsigTestProvider'
import { OneClickSwap } from 'uniswap/src/features/transactions/swap/form/header/SwapFormSettings/settingsConfigurations/OneClickSwap/OneClickSwap'
import { Slippage } from 'uniswap/src/features/transactions/swap/form/header/SwapFormSettings/settingsConfigurations/slippage/Slippage/Slippage'
import { TradeRoutingPreference } from 'uniswap/src/features/transactions/swap/form/header/SwapFormSettings/settingsConfigurations/TradeRoutingPreference/TradeRoutingPreference'
import { SwapProtection } from 'wallet/src/features/transactions/swap/settings/SwapProtection'
import {
  useWalletSwapSettings,
  WALLET_SWAP_BASE_SETTINGS,
} from 'wallet/src/features/transactions/swap/useWalletSwapSettings'

const BATCHED_SWAPS_GATE = getFeatureFlagName(FeatureFlags.BatchedSwaps, FeatureFlagClient.Wallet)

function createWrapper(gateValues: Record<string, boolean>) {
  return function Wrapper({ children }: PropsWithChildren): JSX.Element {
    return <StatsigTestProvider gateValues={gateValues}>{children}</StatsigTestProvider>
  }
}

describe(useWalletSwapSettings, () => {
  it('should expose the wallet base settings module constants', () => {
    expect(WALLET_SWAP_BASE_SETTINGS).toEqual([Slippage, SwapProtection, TradeRoutingPreference])
  })

  it('should return base settings when BatchedSwaps is disabled', () => {
    const { result } = renderHook(() => useWalletSwapSettings(), {
      wrapper: createWrapper({ [BATCHED_SWAPS_GATE]: false }),
    })

    expect(result.current).toBe(WALLET_SWAP_BASE_SETTINGS)
    expect(result.current).not.toContain(OneClickSwap)
  })

  it('should append OneClickSwap when BatchedSwaps is enabled', () => {
    const { result } = renderHook(() => useWalletSwapSettings(), {
      wrapper: createWrapper({ [BATCHED_SWAPS_GATE]: true }),
    })

    expect(result.current).toEqual([...WALLET_SWAP_BASE_SETTINGS, OneClickSwap])
  })
})
