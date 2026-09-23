/**
 * Uniswap V3 tickSpacing from fee (hundredths of a bip).
 *
 * Matches `@laotl5342/v3-sdk` `TICK_SPACINGS` / factory `feeAmountTickSpacing`
 * for standard tiers. Custom fee amounts (governance `enableFeeAmount` or
 * interface fee-tier search) use the same heuristic as web
 * `calculateTickSpacingFromFeeAmount`.
 *
 * Pure O(1) map lookup — safe on ListPools/GetPool hot paths.
 */

import { FeeAmount, TICK_SPACINGS } from '@laotl5342/v3-sdk'

/** SDK fee→spacing table keyed by numeric fee (hundredths of a bip). */
const SDK_TICK_SPACINGS: Readonly<Partial<Record<number, number>>> = TICK_SPACINGS

/** Same formula as apps/web `calculateTickSpacingFromFeeAmount`. Always ≥ 1. */
export function calculateTickSpacingFromFeeAmount(feeAmount: number): number {
  if (!Number.isFinite(feeAmount) || feeAmount <= 0) {
    return 1
  }
  return Math.max(Math.round((2 * feeAmount) / 100), 1)
}

/**
 * Resolve V3 pool tickSpacing from fee in hundredths of a bip (e.g. 3000 → 60).
 * Always returns a positive integer so callers never emit SDK-invalid spacing.
 */
export function resolveV3TickSpacingFromFee(feeBips: number): number {
  if (!Number.isFinite(feeBips) || feeBips <= 0) {
    return TICK_SPACINGS[FeeAmount.MEDIUM]
  }

  const rounded = Math.round(feeBips)
  const fromSdk = SDK_TICK_SPACINGS[rounded]
  if (fromSdk !== undefined && fromSdk > 0) {
    return fromSdk
  }

  return calculateTickSpacingFromFeeAmount(rounded)
}
