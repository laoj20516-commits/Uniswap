/**
 * Production-aligned historical price backfill — same path as runtime
 * `upstreamTokenPriceGateway` + apps/web `TokenPrice` (OHLC → priceHistory fallback).
 *
 * Used by `backfill:historical-price-upstream` and `generate:historical-price-data`
 * when TOKEN_MARKET_UPSTREAM_FALLBACK_ENABLED=true.
 */

import fs from 'node:fs'
import path from 'node:path'
import { config } from '../config/env.js'
import { mergeHistoricalPricePoints } from '../graphql/services/historicalPriceLocalStore.js'
import { fetchPriceHistoryPointsFromUpstreamGateway } from '../graphql/services/upstreamTokenPriceGateway.js'
import { TOKEN_CHART_WARMUP_DURATIONS } from '../graphql/services/tokenChartWarmupCatalog.js'
import type { Chain } from '../types/chain.js'
import type { HistoricalPriceDataPointStructure } from '../types/dataSource.types.js'
import { HistoryDuration } from '../types/graphql.js'
import { getBackendWebDir } from '../utils/runtimePaths.js'
import { mirrorNativeTokenTimeSeriesToWrappedInPlace } from './mirrorHistoricalTokenSeriesNativeToWrapped.js'

export const DEFAULT_HISTORICAL_PRICE_PATH = path.join(getBackendWebDir(), 'historicalPrice.json')

/** Map script `maxDays` to official TokenPrice durations (merged into one series). */
export function upstreamDurationsForMaxDays(maxDays: number): HistoryDuration[] {
  const durations: HistoryDuration[] = [HistoryDuration.Day]
  if (maxDays >= 7) {
    durations.push(HistoryDuration.Week)
  }
  if (maxDays >= 30) {
    durations.push(HistoryDuration.Month)
  }
  if (maxDays >= 365) {
    durations.push(HistoryDuration.Year)
  }
  return durations
}

/** Durations used by cacheWarmup / TDP default charts when maxDays is not specified. */
export function defaultUpstreamBackfillDurations(): HistoryDuration[] {
  return [...TOKEN_CHART_WARMUP_DURATIONS]
}

export function loadHistoricalPriceFile(
  filePath: string = DEFAULT_HISTORICAL_PRICE_PATH,
): Record<string, Record<string, HistoricalPriceDataPointStructure[]>> {
  if (!fs.existsSync(filePath)) {
    return {}
  }
  const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as unknown
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('historicalPrice.json must be a JSON object')
  }
  return parsed as Record<string, Record<string, HistoricalPriceDataPointStructure[]>>
}

export function saveHistoricalPriceFile(
  data: Record<string, Record<string, HistoricalPriceDataPointStructure[]>>,
  options?: { filePath?: string; backupSuffix?: string },
): void {
  const filePath = options?.filePath ?? DEFAULT_HISTORICAL_PRICE_PATH
  const backupPath =
    options?.backupSuffix != null
      ? `${filePath}.backup.${options.backupSuffix}.json`
      : `${filePath}.backup.upstream.json`

  mirrorNativeTokenTimeSeriesToWrappedInPlace(
    data as unknown as Record<string, Record<string, unknown[]>>,
  )

  const dir = path.dirname(filePath)
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true })
  }
  if (fs.existsSync(filePath)) {
    fs.copyFileSync(filePath, backupPath)
  }
  fs.writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`, 'utf-8')
}

export function assertUpstreamBackfillEnv(): { graphqlUrl: string; origin: string } {
  const upstream = config.tokenMarketUpstream
  if (!upstream.fallbackEnabled || !upstream.graphqlUrl) {
    throw new Error(
      'TOKEN_MARKET_UPSTREAM_FALLBACK_ENABLED must be true and TOKEN_MARKET_UPSTREAM_GRAPHQL_URL set (see .env.defaults). ' +
        'Production-aligned price history requires the official interface GraphQL TokenPrice gateway — not subgraph/CoinGecko.',
    )
  }
  return { graphqlUrl: upstream.graphqlUrl, origin: upstream.origin }
}

/**
 * Fetch and merge upstream TokenPrice points for one token across durations.
 * Address resolution matches runtime `officialInterfaceTokenPriceAddress`.
 */
export async function fetchUpstreamHistoricalPointsForToken(
  chain: Chain,
  tokenAddress: string,
  durations: readonly HistoryDuration[],
  options?: {
    delayBetweenDurationsMs?: number
    timeoutMs?: number
    /** Extra pause after each gateway round-trip (bulk scripts — avoids HTTP 429). */
    delayAfterRequestMs?: number
    /** Backoff between attempts when a duration returns empty (transient 429 / TLS). */
    durationRetryDelayMs?: number
    /** Per-duration gateway attempts (official data exists; empty usually means rate limit). */
    maxAttempts?: number
  },
): Promise<HistoricalPriceDataPointStructure[]> {
  const { graphqlUrl, origin } = assertUpstreamBackfillEnv()
  const delayMs = options?.delayBetweenDurationsMs ?? 2000
  const delayAfterRequestMs = options?.delayAfterRequestMs ?? 800
  const durationRetryDelayMs = options?.durationRetryDelayMs ?? 15_000
  const maxAttempts = Math.max(1, options?.maxAttempts ?? 3)
  const timeoutMs = options?.timeoutMs ?? 25_000

  let merged: HistoricalPriceDataPointStructure[] = []

  for (const duration of durations) {
    let raw: Awaited<ReturnType<typeof fetchPriceHistoryPointsFromUpstreamGateway>> = null

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      raw = await fetchPriceHistoryPointsFromUpstreamGateway({
        graphqlUrl,
        origin,
        chain,
        tokenAddress,
        duration,
        timeoutMs,
      })
      if (raw?.length) {
        break
      }
      if (attempt < maxAttempts - 1 && durationRetryDelayMs > 0) {
        await new Promise((r) => setTimeout(r, durationRetryDelayMs * (attempt + 1)))
      }
    }

    if (raw?.length) {
      merged = mergeHistoricalPricePoints(
        merged,
        raw.map((p) => ({ timestamp: p.timestamp, price: p.price })),
      )
    }
    if (delayAfterRequestMs > 0) {
      await new Promise((r) => setTimeout(r, delayAfterRequestMs))
    }
    if (delayMs > 0) {
      await new Promise((r) => setTimeout(r, delayMs))
    }
  }

  return merged
}
