import { isUniverseChainId, UniverseChainId } from 'uniswap/src/features/chains/types'

export const UNKNOWN_SIM_ERROR = 'Unknown gas simulation error'

/** 1 gwei in wei (safe for JS number math in this range). */
export const WEI_PER_GWEI = 1e9

/**
 * Default gas units for a simple WETH wrap when `estimateGas` / Gas API is unavailable.
 * Used when {@link WRAP_FALLBACK_GAS_UNITS_BY_CHAIN} has no entry.
 */
export const DEFAULT_WRAP_FALLBACK_GAS_UNITS = 45_000

/**
 * Per-chain wrap (`deposit`/`withdraw`) fallback gas units (same semantics as {@link DEFAULT_WRAP_FALLBACK_GAS_UNITS}).
 * Scaled vs {@link APPROVE_FALLBACK_GAS_UNITS_BY_CHAIN} (wrap is cheaper than ERC20 approve).
 */
export const WRAP_FALLBACK_GAS_UNITS_BY_CHAIN: Partial<Record<UniverseChainId, number>> = {
  [UniverseChainId.Mainnet]: 45_000,
  [UniverseChainId.Sepolia]: 45_000,

  [UniverseChainId.ArbitrumOne]: 70_000,
  [UniverseChainId.Optimism]: 58_000,
  [UniverseChainId.Base]: 58_000,
  [UniverseChainId.Blast]: 58_000,
  [UniverseChainId.WorldChain]: 58_000,
  [UniverseChainId.Zora]: 58_000,

  [UniverseChainId.Polygon]: 50_000,
  [UniverseChainId.Bnb]: 50_000,
  [UniverseChainId.Avalanche]: 50_000,
  [UniverseChainId.Celo]: 45_000,

  [UniverseChainId.Zksync]: 85_000,

  [UniverseChainId.Unichain]: 58_000,
  [UniverseChainId.UnichainSepolia]: 58_000,
  [UniverseChainId.Soneium]: 58_000,
  [UniverseChainId.Monad]: 45_000,
}

/** Resolve wrap fallback gas units for a chain; unknown IDs use {@link DEFAULT_WRAP_FALLBACK_GAS_UNITS}. */
export function getWrapFallbackGasUnits(chainId: number): number {
  if (!isUniverseChainId(chainId)) {
    return DEFAULT_WRAP_FALLBACK_GAS_UNITS
  }
  return WRAP_FALLBACK_GAS_UNITS_BY_CHAIN[chainId] ?? DEFAULT_WRAP_FALLBACK_GAS_UNITS
}

/**
 * Default ERC20 → Permit2 `approve` fallback gas units when `estimateGas` cannot run (e.g. insufficient balance).
 * Conservative L1-ish floor; used when {@link APPROVE_FALLBACK_GAS_UNITS_BY_CHAIN} has no entry for the chain.
 */
export const DEFAULT_APPROVE_FALLBACK_GAS_UNITS = 65_000

/**
 * Per-chain overrides for `approve` fallback gas (same semantics as {@link DEFAULT_APPROVE_FALLBACK_GAS_UNITS}).
 * L2 / OP-stack / zkRollup entries are bumped vs L1 because execution + batch overhead often needs higher limits.
 */
export const APPROVE_FALLBACK_GAS_UNITS_BY_CHAIN: Partial<Record<UniverseChainId, number>> = {
  [UniverseChainId.Mainnet]: 65_000,
  [UniverseChainId.Sepolia]: 65_000,

  [UniverseChainId.ArbitrumOne]: 100_000,
  [UniverseChainId.Optimism]: 85_000,
  [UniverseChainId.Base]: 85_000,
  [UniverseChainId.Blast]: 85_000,
  [UniverseChainId.WorldChain]: 85_000,
  [UniverseChainId.Zora]: 85_000,

  [UniverseChainId.Polygon]: 70_000,
  [UniverseChainId.Bnb]: 70_000,
  [UniverseChainId.Avalanche]: 70_000,
  [UniverseChainId.Celo]: 65_000,

  [UniverseChainId.Zksync]: 120_000,

  [UniverseChainId.Unichain]: 85_000,
  [UniverseChainId.UnichainSepolia]: 85_000,
  [UniverseChainId.Soneium]: 85_000,
  [UniverseChainId.Monad]: 65_000,
}

/** Resolve approve fallback gas units for a chain; unknown IDs use {@link DEFAULT_APPROVE_FALLBACK_GAS_UNITS}. */
export function getApproveFallbackGasUnits(chainId: number): number {
  if (!isUniverseChainId(chainId)) {
    return DEFAULT_APPROVE_FALLBACK_GAS_UNITS
  }
  return APPROVE_FALLBACK_GAS_UNITS_BY_CHAIN[chainId] ?? DEFAULT_APPROVE_FALLBACK_GAS_UNITS
}

/**
 * When we cannot fetch a live gas price, assume this many gwei for a rough **native fee** display only
 * (multiply by {@link getWrapFallbackGasUnits} → {@link getWrapFallbackFeeWeiEstimate}).
 */
export const WRAP_FALLBACK_ASSUMED_GAS_PRICE_GWEI = 10

/** {@link WRAP_FALLBACK_ASSUMED_GAS_PRICE_GWEI} gwei expressed in wei. */
export const WRAP_FALLBACK_ASSUMED_GAS_PRICE_WEI =
  WRAP_FALLBACK_ASSUMED_GAS_PRICE_GWEI * WEI_PER_GWEI

/**
 * Rough native-token max fee (wei) for wrap fallback on **Ethereum mainnet** (gas units × assumed gas price).
 * Prefer {@link getWrapFallbackFeeWeiEstimate} when `chainId` is known.
 * Used when Gas API / `estimateGas` fails; `createFetchGasFee` passes this as `fallbackGasLimit` even though the value is a **fee in wei**, not a gas limit (see `UniswapApiClient.tryClientSideFallback`).
 */
export const WRAP_FALLBACK_FEE_WEI_ESTIMATE =
  DEFAULT_WRAP_FALLBACK_GAS_UNITS * WRAP_FALLBACK_ASSUMED_GAS_PRICE_WEI

/** Per-chain wrap fee wei fallback: {@link getWrapFallbackGasUnits} × {@link WRAP_FALLBACK_ASSUMED_GAS_PRICE_WEI}. */
export function getWrapFallbackFeeWeiEstimate(chainId: number): number {
  return getWrapFallbackGasUnits(chainId) * WRAP_FALLBACK_ASSUMED_GAS_PRICE_WEI
}

/**
 * When Statsig Swap.tradingApiSwapRequestMs is unavailable, match backend
 * `gatingConfigs` / production default (30s) — not 1s. A 1s fallback hammered
 * `/v1/swap` + Anvil eth_call and triggered Slow Request Detected in E2E.
 */
export const FALLBACK_SWAP_REQUEST_POLL_INTERVAL_MS = 30_000
