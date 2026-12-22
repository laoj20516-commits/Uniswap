import { ALL_NETWORKS_ARG } from '../../constants/enabledChains.js'

/** Chains exercised by apps/web Explore Playwright specs (TokenExplore + filter). */
export const PLAYWRIGHT_E2E_EXPLORE_CHAIN_IDS = ['1', '10', '42161'] as const

export const PLAYWRIGHT_E2E_EXPLORE_WARMUP_CHAIN_IDS = [
  ...PLAYWRIGHT_E2E_EXPLORE_CHAIN_IDS,
  ALL_NETWORKS_ARG,
] as const

export type PlaywrightExploreWarmupChainId = (typeof PLAYWRIGHT_E2E_EXPLORE_WARMUP_CHAIN_IDS)[number]
