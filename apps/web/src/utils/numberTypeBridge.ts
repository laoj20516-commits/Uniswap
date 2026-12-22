// Legacy formatter keys still used by utilities-based callers.
export type LegacyUtilitiesNumberType =
  | 'token-non-tx'
  | 'token-tx'
  | 'swap-price'
  | 'swap-trade-amount'
  | 'fiat-standard'
  | 'fiat-token-details'
  | 'fiat-token-price'
  | 'fiat-token-stats'
  | 'fiat-token-quantity'
  | 'fiat-gas-price'
  | 'portfolio-balance'
  | 'nft-token-floor-price'
  | 'nft-collection-stats'
  | 'percentage'

// Unified bridge type used by web formatters during migration.
export type BridgedNumberType<T extends string> = T | LegacyUtilitiesNumberType

// Normalize incoming bridged values to known formatter keys with deterministic fallback.
export function normalizeBridgedNumberType<T extends string>(
  input: BridgedNumberType<T>,
  allowed: ReadonlySet<T>,
  fallback: T,
): T {
  return allowed.has(input as T) ? (input as T) : fallback
}
