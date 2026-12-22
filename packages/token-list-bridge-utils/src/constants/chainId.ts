import { ChainId } from '@laotl5342/sdk-core'

export { ChainId }

/** L2 chains passed to `chainify()` / `buildList()` — keep in sync with `index.ts` `chainify`. */
export const CHAINIFY_L2_CHAIN_IDS = [
  ChainId.POLYGON,
  ChainId.ARBITRUM_ONE,
  ChainId.OPTIMISM,
  ChainId.CELO,
  ChainId.BNB,
  ChainId.AVALANCHE,
  ChainId.BASE,
  ChainId.UNICHAIN,
  ChainId.SONEIUM,
  ChainId.MONAD,
] as const

/** Chains with local_mappings JSON + mapping providers (same set as chainify today). */
export const CHAINS_WITH_MAPPING_PROVIDERS = [...CHAINIFY_L2_CHAIN_IDS] as const

/** Basenames under `src/local_mappings/` that are officially supported (no blast/zora/etc.). */
export const OFFICIAL_LOCAL_MAPPING_BASENAMES = [
  'arbitrum',
  'avax',
  'base',
  'bnb',
  'celo',
  'monad',
  'optimism',
  'polygon',
  'soneium',
  'unichain',
] as const
