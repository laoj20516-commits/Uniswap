/**
 * Local-first fallbacks for pool historicalVolume when subgraph / JSON series are unavailable.
 * Aligns with frontend chart requirements (≥3 points) and official 1D volume granularity (hourly buckets).
 */
import { HistoryDuration, HistoryDuration as HistoryDurationEnum } from '../../types/graphql.js'

export { extractPlausiblePoolDayVolumeUsd as extractPoolVolume24hUsd } from './poolVolumeUsd.js'

const MIN_CHART_POINTS = 3

export function poolHistoricalVolumeUsesHourBuckets(duration: HistoryDuration): boolean {
  return (
    duration === HistoryDurationEnum.FiveMinute ||
    duration === HistoryDurationEnum.Hour ||
    duration === HistoryDurationEnum.Day
  )
}

export function durationToDaysForPoolVolume(duration: HistoryDuration): number {
  switch (duration) {
    case HistoryDurationEnum.FiveMinute:
      return 1 / (24 * 12)
    case HistoryDurationEnum.Hour:
      return 1 / 24
    case HistoryDurationEnum.Day:
      return 1
    case HistoryDurationEnum.Week:
      return 7
    case HistoryDurationEnum.Month:
      return 30
    case HistoryDurationEnum.Year:
      return 365
    case HistoryDurationEnum.Max:
      return 10000
    default:
      return 30
  }
}

export type PoolHistoricalVolumePoint = { timestamp: number; value: number }

/** Slice a unix-second time series to the last `days` calendar days (matches subgraph poolDayData / synthesis). */
export function sliceHistoricalSeriesByUnixDays<T extends { timestamp: number }>(
  rows: T[],
  days: number,
  nowSec: number = Math.floor(Date.now() / 1000),
): T[] {
  if (rows.length === 0 || days <= 0) {
    return rows
  }
  const cutoff = nowSec - days * 86400
  const filtered = rows.filter((row) => row.timestamp >= cutoff)
  if (filtered.length > 0) {
    return filtered
  }
  return rows.slice(-Math.min(rows.length, Math.max(1, Math.ceil(days))))
}

/**
 * poolDayDatas are daily; slicing to 1 calendar day yields one point while PDP 1D charts need hourly buckets (≥3).
 * Expands the latest in-window daily volume into hourly points when serving hour-bucket durations.
 */
export function coercePoolHistoricalVolumeForChartDuration(
  rows: PoolHistoricalVolumePoint[],
  duration: HistoryDuration,
  days: number,
  nowSec: number = Math.floor(Date.now() / 1000),
): PoolHistoricalVolumePoint[] {
  if (rows.length === 0) {
    return rows
  }

  const sliced = sliceHistoricalSeriesByUnixDays(rows, days, nowSec)

  if (!poolHistoricalVolumeUsesHourBuckets(duration)) {
    if (sliced.length >= MIN_CHART_POINTS) {
      return sliced
    }
    if (rows.length >= MIN_CHART_POINTS) {
      return rows.slice(-Math.max(MIN_CHART_POINTS, Math.ceil(days)))
    }
    return sliced
  }

  const candidate = sliced.length > 0 ? sliced : rows
  const looksHourly = candidate.length >= 12
  if (looksHourly && candidate.length >= MIN_CHART_POINTS) {
    return candidate
  }

  const volumeEstimate = candidate[candidate.length - 1]?.value ?? rows[rows.length - 1]?.value ?? 0
  if (!Number.isFinite(volumeEstimate) || volumeEstimate <= 0) {
    return candidate.length >= MIN_CHART_POINTS ? candidate : rows.slice(-Math.min(rows.length, 24))
  }

  const hourly = synthesizePoolHistoricalVolumeFromVolume24h(volumeEstimate, duration, nowSec)
  const hourlySliced = sliceHistoricalSeriesByUnixDays(hourly, days, nowSec)
  return hourlySliced.length >= MIN_CHART_POINTS ? hourlySliced : hourly
}

/**
 * poolDayDatas price rows sliced to 1 day yield one point; PDP 1D price charts need hourly buckets (≥3).
 */
export function coercePoolPriceHistoryForChartDuration(
  rows: PoolPriceHistoryPoint[],
  duration: HistoryDuration,
  days: number,
  nowSec: number = Math.floor(Date.now() / 1000),
): PoolPriceHistoryPoint[] {
  if (rows.length === 0) {
    return rows
  }

  const sliced = sliceHistoricalSeriesByUnixDays(rows, days, nowSec)

  if (!poolHistoricalVolumeUsesHourBuckets(duration)) {
    if (sliced.length >= MIN_CHART_POINTS) {
      return sliced
    }
    if (rows.length >= MIN_CHART_POINTS) {
      return rows.slice(-Math.max(MIN_CHART_POINTS, Math.ceil(days)))
    }
    return sliced
  }

  const candidate = sliced.length > 0 ? sliced : rows
  const looksHourly = candidate.length >= 12
  if (looksHourly && candidate.length >= MIN_CHART_POINTS) {
    return candidate
  }

  const latest = candidate[candidate.length - 1] ?? rows[rows.length - 1]
  if (
    latest &&
    Number.isFinite(latest.token0Price) &&
    Number.isFinite(latest.token1Price) &&
    latest.token0Price > 0 &&
    latest.token1Price > 0
  ) {
    const hourly = synthesizePoolPriceHistoryFromSpotPrice(
      latest.token0Price,
      latest.token1Price,
      duration,
      nowSec,
    )
    const hourlySliced = sliceHistoricalSeriesByUnixDays(hourly, days, nowSec)
    return hourlySliced.length >= MIN_CHART_POINTS ? hourlySliced : hourly
  }

  return candidate.length >= MIN_CHART_POINTS ? candidate : rows.slice(-Math.min(rows.length, 24))
}

/**
 * Synthesize a volume time series from a single 24h volume snapshot (flat estimate).
 * Produces enough points for PDP volume charts when only `volume24h` is present locally.
 */
export function synthesizePoolHistoricalVolumeFromVolume24h(
  volume24hUsd: number,
  duration: HistoryDuration,
  nowSec: number = Math.floor(Date.now() / 1000),
): PoolHistoricalVolumePoint[] {
  if (!Number.isFinite(volume24hUsd) || volume24hUsd <= 0) {
    return []
  }

  if (poolHistoricalVolumeUsesHourBuckets(duration)) {
    const hours = duration === HistoryDurationEnum.FiveMinute ? 1 : 24
    const perHour = volume24hUsd / hours
    const points: PoolHistoricalVolumePoint[] = []
    for (let i = hours - 1; i >= 0; i--) {
      points.push({
        timestamp: nowSec - i * 3600,
        value: perHour,
      })
    }
    return points
  }

  const days = Math.max(MIN_CHART_POINTS, Math.ceil(durationToDaysForPoolVolume(duration)))
  const perDay = volume24hUsd
  const points: PoolHistoricalVolumePoint[] = []
  for (let i = days - 1; i >= 0; i--) {
    points.push({
      timestamp: nowSec - i * 86400,
      value: perDay,
    })
  }
  return points
}

export type PoolPriceHistoryPoint = { timestamp: number; token0Price: number; token1Price: number }

/**
 * Synthesize a flat price history from a single on-chain / local spot price (StateView or parent snapshot).
 * Produces enough points for PDP charts when subgraph series are unavailable.
 */
export function synthesizePoolPriceHistoryFromSpotPrice(
  token0Price: number,
  token1Price: number,
  duration: HistoryDuration,
  nowSec: number = Math.floor(Date.now() / 1000),
): PoolPriceHistoryPoint[] {
  if (
    !Number.isFinite(token0Price) ||
    !Number.isFinite(token1Price) ||
    token0Price <= 0 ||
    token1Price <= 0
  ) {
    return []
  }

  if (poolHistoricalVolumeUsesHourBuckets(duration)) {
    const hours = duration === HistoryDurationEnum.FiveMinute ? 1 : 24
    const points: PoolPriceHistoryPoint[] = []
    for (let i = hours - 1; i >= 0; i--) {
      points.push({
        timestamp: nowSec - i * 3600,
        token0Price,
        token1Price,
      })
    }
    return points
  }

  const days = Math.max(MIN_CHART_POINTS, Math.ceil(durationToDaysForPoolVolume(duration)))
  const points: PoolPriceHistoryPoint[] = []
  for (let i = days - 1; i >= 0; i--) {
    points.push({
      timestamp: nowSec - i * 86400,
      token0Price,
      token1Price,
    })
  }
  return points
}
