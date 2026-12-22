/**
 * Shared pool TVL extraction for Query ranking / resolvers.
 * Accepts GraphQL pool parents and local/cleaned pool shapes without as-unknown.
 */

import { safeParseFloat } from './cleanup.js'

export type PoolTvlReadable =
  | {
      totalValueLockedUSD?: unknown
      totalLiquidity?: unknown
      totalLiquidityAmount?: unknown
      reserveUSD?: unknown
      pool?: PoolTvlReadable | null
      pair?: PoolTvlReadable | null
    }
  | null
  | undefined

function parsePositiveTvl(raw: unknown): number | null {
  if (raw == null) {
    return null
  }
  if (typeof raw === 'object' && raw !== null && 'value' in raw) {
    const v = safeParseFloat(String((raw as { value?: unknown }).value ?? ''))
    return v != null && !Number.isNaN(v) && Number.isFinite(v) && v > 0 ? v : null
  }
  const v = safeParseFloat(String(raw))
  return v != null && !Number.isNaN(v) && Number.isFinite(v) && v > 0 ? v : null
}

/** Read TVL USD from a pool/pair parent or nested pool/pair field. */
export function getPoolTvlUsd(source: PoolTvlReadable): number | null {
  if (!source || typeof source !== 'object') {
    return null
  }
  const nested =
    ('pool' in source && source.pool && typeof source.pool === 'object' ? source.pool : null) ??
    ('pair' in source && source.pair && typeof source.pair === 'object' ? source.pair : null)
  const row = nested ?? source

  const fromTvl = parsePositiveTvl(row.totalValueLockedUSD)
  if (fromTvl != null) {
    return fromTvl
  }
  const fromLiquidity = parsePositiveTvl(row.totalLiquidity)
  if (fromLiquidity != null) {
    return fromLiquidity
  }
  const fromLiquidityAmount = parsePositiveTvl(row.totalLiquidityAmount)
  if (fromLiquidityAmount != null) {
    return fromLiquidityAmount
  }
  return parsePositiveTvl(row.reserveUSD)
}
