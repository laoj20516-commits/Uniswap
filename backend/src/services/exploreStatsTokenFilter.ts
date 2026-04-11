/**
 * Explore token list filtering (getExploreStats) — shared with offline data coverage checks.
 * Must stay in sync with historical behavior in exploreStatsService (token ranking / spam filter runs after this).
 */

import type { LocalTokenData } from './exploreStatsService.types.js'
import { extractNumericValue, toFiniteNonNegativeOrDefault } from './exploreStatsNumeric.js'

export function getTokenVolumeForExplore(token: LocalTokenData): number {
  const volumeValue = extractNumericValue(
    (token.market?.volume24H && typeof token.market.volume24H === 'object' && 'value' in token.market.volume24H
      ? token.market.volume24H
      : (token.market?.volume24H ?? null)) ||
      (token.market?.volume && typeof token.market.volume === 'object' && 'value' in token.market.volume
        ? token.market.volume
        : (token.market?.volume ?? null)) ||
      (token.market?.volumeUSD ?? null) ||
      (token.volumeUSD ?? null) ||
      null
  )
  return toFiniteNonNegativeOrDefault(volumeValue, 0)
}

export function getTokenTVLForExplore(token: LocalTokenData): number {
  const tvlValue = extractNumericValue(
    (token.market?.totalValueLocked && typeof token.market.totalValueLocked === 'object' && 'value' in token.market.totalValueLocked
      ? token.market.totalValueLocked
      : (token.market?.totalValueLocked ?? null)) ||
      (token.market?.tvl && typeof token.market.tvl === 'object' && 'value' in token.market.tvl
        ? token.market.tvl
        : (token.market?.tvl ?? null)) ||
      (token.totalValueLocked && typeof token.totalValueLocked === 'object' && 'value' in token.totalValueLocked
        ? token.totalValueLocked
        : (token.totalValueLocked ?? null)) ||
      (token.totalValueLockedUSD ?? null) ||
      0
  )
  return toFiniteNonNegativeOrDefault(tvlValue, 0)
}

/** True if token would pass Explore activity filter (volume / TVL / price). */
export function tokenPassesExploreActivityFilter(token: LocalTokenData): boolean {
  const volume = getTokenVolumeForExplore(token)
  const tvl = getTokenTVLForExplore(token)
  const priceStr = extractNumericValue(
    (token.market?.price && typeof token.market.price === 'object' && 'value' in token.market.price
      ? token.market.price
      : (token.market?.price ?? null)) ??
      (token.price && typeof token.price === 'object' && 'value' in token.price ? token.price : (token.price ?? null)) ??
      (token.market?.priceUSD ?? null) ??
      (token.priceUSD ?? null) ??
      null
  )
  const price = priceStr ? parseFloat(priceStr) : 0
  const hasVolume = !isNaN(volume) && volume > 0
  const hasTvl = tvl > 0
  const hasPrice = isFinite(price) && price > 0
  return hasVolume || hasTvl || hasPrice
}
