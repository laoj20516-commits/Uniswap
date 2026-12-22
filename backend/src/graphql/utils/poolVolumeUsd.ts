/**
 * Pool volume / TVL normalization for GraphQL IPool fields.
 *
 * Official frontend uses `cumulativeVolume(duration: DAY)` for 24h volume — NOT subgraph Pool.volumeUSD,
 * which is lifetime cumulative volume since pool creation.
 */
import { safeParseFloat } from './cleanup.js'

/** Max believable 24h volume / TVL ratio (even hyperactive pools rarely exceed ~30x/day). */
export const MAX_PLAUSIBLE_POOL_DAILY_VOLUME_TO_TVL_RATIO = 50

function readUsdAmount(raw: unknown): number | null {
  if (raw == null) {
    return null
  }
  if (typeof raw === 'object' && raw !== null && 'value' in raw) {
    return safeParseFloat(String((raw as { value?: number | string }).value))
  }
  return safeParseFloat(String(raw))
}

/** Extract pool TVL in USD from local / parent pool shapes. */
export function extractPoolTvlUsd(pool: unknown): number | null {
  if (!pool || typeof pool !== 'object') {
    return null
  }

  const candidates: unknown[] = [
    (pool as { totalLiquidityAmount?: unknown }).totalLiquidityAmount,
    (pool as { totalLiquidity?: unknown }).totalLiquidity,
    (pool as { totalValueLockedUSD?: unknown }).totalValueLockedUSD,
    (pool as { reserveUSD?: unknown }).reserveUSD,
  ]

  for (const candidate of candidates) {
    const value = readUsdAmount(candidate)
    if (value != null && Number.isFinite(value) && value > 0) {
      return value
    }
  }

  return null
}

export function isPlausiblePoolVolume24hUsd(volume24hUsd: number, tvlUsd: number | null): boolean {
  if (!Number.isFinite(volume24hUsd) || volume24hUsd < 0) {
    return false
  }
  if (volume24hUsd === 0) {
    return true
  }
  if (tvlUsd == null || !Number.isFinite(tvlUsd) || tvlUsd <= 0) {
    return true
  }
  return volume24hUsd <= tvlUsd * MAX_PLAUSIBLE_POOL_DAILY_VOLUME_TO_TVL_RATIO
}

function sumHistoricalVolumeSince(pool: unknown, sinceSec: number): number | null {
  if (!pool || typeof pool !== 'object') {
    return null
  }
  const rows = (pool as { historicalVolume?: unknown }).historicalVolume
  if (!Array.isArray(rows) || rows.length === 0) {
    return null
  }

  let total = 0
  let count = 0
  for (const row of rows) {
    if (!row || typeof row !== 'object') {
      continue
    }
    const timestampRaw = (row as { timestamp?: number | string }).timestamp
    const timestamp =
      typeof timestampRaw === 'number'
        ? Math.floor(timestampRaw)
        : parseInt(String(timestampRaw ?? ''), 10)
    if (!Number.isFinite(timestamp) || timestamp < sinceSec) {
      continue
    }
    const value = readUsdAmount((row as { value?: unknown }).value)
    if (value != null && Number.isFinite(value) && value >= 0) {
      total += value
      count++
    }
  }

  return count > 0 ? total : null
}

/**
 * Resolve a plausible 24h USD volume for charts / cumulativeVolume(DAY).
 * Rejects subgraph cumulative `volumeUSD` mislabeled as 24h in local JSON.
 */
export function extractPlausiblePoolDayVolumeUsd(
  pool: unknown,
  nowSec: number = Math.floor(Date.now() / 1000),
): number | null {
  if (!pool || typeof pool !== 'object') {
    return null
  }

  const tvlUsd = extractPoolTvlUsd(pool)

  if ('volume24h' in pool) {
    const value = readUsdAmount((pool as { volume24h?: unknown }).volume24h)
    if (value != null && isPlausiblePoolVolume24hUsd(value, tvlUsd)) {
      return value
    }
  }

  const fromHistory = sumHistoricalVolumeSince(pool, nowSec - 86400)
  if (fromHistory != null && isPlausiblePoolVolume24hUsd(fromHistory, tvlUsd)) {
    return fromHistory
  }

  // Do not fall back to Pool.volumeUSD — subgraph lifetime cumulative is not 24h volume (official DAY contract).
  return null
}

export function resolvePlausiblePoolDayVolumeUsdFromSources(...sources: unknown[]): number | null {
  for (const source of sources) {
    const value = extractPlausiblePoolDayVolumeUsd(source)
    if (value != null) {
      return value
    }
  }
  return null
}

/** @deprecated alias — use extractPlausiblePoolDayVolumeUsd */
export function extractPoolVolume24hUsd(pool: unknown): number | null {
  return extractPlausiblePoolDayVolumeUsd(pool)
}

export function readLatestSubgraphDayVolumeUsd(
  dayDatas:
    | Array<{
        volumeUSD?: string | number
        dailyVolumeUSD?: string | number
        date?: number | string
      }>
    | undefined
    | null,
): number | null {
  if (!Array.isArray(dayDatas) || dayDatas.length === 0) {
    return null
  }
  const latest = dayDatas[0]
  const raw = latest?.volumeUSD ?? latest?.dailyVolumeUSD
  if (raw == null) {
    return null
  }
  const value = safeParseFloat(String(raw))
  if (value == null || !Number.isFinite(value) || value < 0) {
    return null
  }
  return value
}

type SubgraphPoolVolumeEntity = {
  poolDayData?: Array<{
    volumeUSD?: string | number
    dailyVolumeUSD?: string | number
    date?: number | string
  }> | null
  pairHourData?: Array<{ hourlyVolumeUSD?: string | number }> | null
}

/** Read 24h USD volume from subgraph pool/pair list rows (day bucket preferred; V2 sums hourly buckets). */
export function readSubgraphEntityVolume24hUsd(
  entity: SubgraphPoolVolumeEntity | null | undefined,
): number | null {
  if (!entity) {
    return null
  }

  const fromDay = readLatestSubgraphDayVolumeUsd(entity.poolDayData)
  if (fromDay != null) {
    return fromDay
  }

  const hours = entity.pairHourData
  if (!Array.isArray(hours) || hours.length === 0) {
    return null
  }

  let total = 0
  for (const hour of hours.slice(0, 24)) {
    if (!hour || hour.hourlyVolumeUSD == null) {
      continue
    }
    const value = safeParseFloat(String(hour.hourlyVolumeUSD))
    if (value != null && Number.isFinite(value) && value >= 0) {
      total += value
    }
  }

  return total > 0 ? total : null
}
