/**
 * Convert TransactionSettings `customDeadline` (minutes from now) to a unix-second deadline.
 * Returns `undefined` when no custom deadline is set (Trading API / UR use their defaults).
 *
 * Call at fetch/submit time — do not put the absolute result in a React Query key.
 * Absolute `Date.now()`-based values change every second and thrash `/v1/swap` query keys,
 * clearing tx calldata and disabling the review Swap CTA (E2E: transaction past deadline).
 *
 * Wall-clock is floored to {@link TRADE_SETTINGS_DEADLINE_BUCKET_SECONDS} so gas-refresh
 * polls within a bucket reuse the same UR `execute` deadline (stable calldata / eth_call).
 * Bucket size aligns with production `tradingApiSwapRequestMs` (30s).
 */
export const TRADE_SETTINGS_DEADLINE_BUCKET_SECONDS = 30

export const getTradeSettingsDeadline = (customDeadline?: number): number | undefined => {
  if (!customDeadline) {
    return undefined
  }
  const deadlineSeconds = customDeadline * 60
  const nowSec = Math.floor(Date.now() / 1000)
  const nowBucket =
    Math.floor(nowSec / TRADE_SETTINGS_DEADLINE_BUCKET_SECONDS) * TRADE_SETTINGS_DEADLINE_BUCKET_SECONDS
  return nowBucket + deadlineSeconds
}

/** Strip volatile absolute `deadline` before hashing Trading API params for React Query keys. */
export function omitTradeSettingsDeadlineForQueryKey<T extends Record<string, unknown>>(
  params: T | undefined | null,
): Omit<T, 'deadline'> | undefined {
  if (params == null) {
    return undefined
  }
  const rest = { ...params }
  delete rest.deadline
  return rest
}
