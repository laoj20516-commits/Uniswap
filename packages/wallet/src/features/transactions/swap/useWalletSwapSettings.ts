import { useMemo } from 'react'
import { FeatureFlags } from 'uniswap/src/features/gating/flags'
import { useFeatureFlag } from 'uniswap/src/features/gating/hooks'
import type { TransactionSettingConfig } from 'uniswap/src/features/transactions/components/settings/types'
import { OneClickSwap } from 'uniswap/src/features/transactions/swap/form/header/SwapFormSettings/settingsConfigurations/OneClickSwap/OneClickSwap'
import { TradeRoutingPreference } from 'uniswap/src/features/transactions/swap/form/header/SwapFormSettings/settingsConfigurations/TradeRoutingPreference/TradeRoutingPreference'
import { Slippage } from 'uniswap/src/features/transactions/swap/form/header/SwapFormSettings/settingsConfigurations/slippage/Slippage/Slippage'
import { SwapProtection } from 'wallet/src/features/transactions/swap/settings/SwapProtection'

/** Wallet swap settings shown when {@link FeatureFlags.BatchedSwaps} is off. */
export const WALLET_SWAP_BASE_SETTINGS: TransactionSettingConfig[] = [
  Slippage,
  SwapProtection,
  TradeRoutingPreference,
]

export function useWalletSwapSettings(): TransactionSettingConfig[] {
  const batchSwapEnabled = useFeatureFlag(FeatureFlags.BatchedSwaps)
  return useMemo(() => {
    if (!batchSwapEnabled) {
      return WALLET_SWAP_BASE_SETTINGS
    }
    return [...WALLET_SWAP_BASE_SETTINGS, OneClickSwap]
  }, [batchSwapEnabled])
}
