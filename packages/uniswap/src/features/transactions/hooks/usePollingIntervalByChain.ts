import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { isMainnetChainId } from 'uniswap/src/features/chains/utils'
import { DynamicConfigs, SwapConfigKey } from 'uniswap/src/features/gating/configs'
import { FeatureFlags } from 'uniswap/src/features/gating/flags'
import { useDynamicConfigValue, useFeatureFlag } from 'uniswap/src/features/gating/hooks'
import { ONE_SECOND_MS } from 'utilities/src/time/time'

export const AVERAGE_L1_BLOCK_TIME_MS = 12 * ONE_SECOND_MS
const AVERAGE_L2_BLOCK_TIME_MS = 3 * ONE_SECOND_MS

/** Optional overrides for polling interval (e.g. from dynamic config / feature flags). Used by getPollingIntervalForChain. */
export interface PollingIntervalByChainConfig {
  averageL1BlockTimeMs?: number
  averageL2BlockTimeMs?: number
  monadTestnetPollingIntervalMs?: number
  enableTwoSecondInterval?: boolean
}

const DEFAULT_POLLING_CONFIG: Required<PollingIntervalByChainConfig> = {
  averageL1BlockTimeMs: AVERAGE_L1_BLOCK_TIME_MS,
  averageL2BlockTimeMs: AVERAGE_L2_BLOCK_TIME_MS,
  monadTestnetPollingIntervalMs: AVERAGE_L2_BLOCK_TIME_MS,
  enableTwoSecondInterval: false,
}

/**
 * Returns the polling interval in ms for a given chain. Safe to call at module/static scope (e.g. when
 * building RPC_PROVIDERS). Use usePollingIntervalByChain when inside a component to respect dynamic config and feature flags.
 */
export function getPollingIntervalForChain(
  chainId: UniverseChainId | undefined,
  config: PollingIntervalByChainConfig = {},
): number {
  const opts = { ...DEFAULT_POLLING_CONFIG, ...config }
  if (chainId === UniverseChainId.MonadTestnet) {
    return opts.monadTestnetPollingIntervalMs
  }
  const l2PollingInterval = opts.enableTwoSecondInterval
    ? 2 * ONE_SECOND_MS
    : opts.averageL2BlockTimeMs
  return isMainnetChainId(chainId) ? opts.averageL1BlockTimeMs : l2PollingInterval
}

export function usePollingIntervalByChain(chainId?: UniverseChainId): number {
  const averageL1BlockTimeMs = useDynamicConfigValue(
    DynamicConfigs.Swap,
    SwapConfigKey.AverageL1BlockTimeMs,
    AVERAGE_L1_BLOCK_TIME_MS,
  )

  const averageL2BlockTimeMs = useDynamicConfigValue(
    DynamicConfigs.Swap,
    SwapConfigKey.AverageL2BlockTimeMs,
    AVERAGE_L2_BLOCK_TIME_MS,
  )

  const monadTestnetPollingIntervalMs = useDynamicConfigValue(
    DynamicConfigs.Swap,
    SwapConfigKey.MonadTestnetPollingIntervalMs,
    AVERAGE_L2_BLOCK_TIME_MS,
  )

  // TODO(WEB-6132): remove this flag once short term experiment is complete
  const enableTwoSecondInterval = useFeatureFlag(FeatureFlags.TwoSecondSwapQuotePollingInterval)

  return getPollingIntervalForChain(chainId, {
    averageL1BlockTimeMs,
    averageL2BlockTimeMs,
    monadTestnetPollingIntervalMs,
    enableTwoSecondInterval,
  })
}
