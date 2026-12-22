/**
 * Backfill historicalPrice.json from official interface GraphQL TokenPrice (production gateway).
 *
 * Closes the loop: runtime `getTokenPriceHistory` reads local historicalPrice first,
 * avoiding per-request upstream gateway latency when local rows >= minPoints.
 *
 * Usage:
 *   yarn backfill:historical-price-upstream
 *   yarn backfill:historical-price-upstream --dry-run
 *   yarn backfill:historical-price-upstream --chain ETHEREUM --duration DAY
 *
 * Requires TOKEN_MARKET_UPSTREAM_FALLBACK_ENABLED=true (tier C / .env.defaults) and network.
 */

import { getChainId } from '../constants/chainAddresses.js'
import {
  TOKEN_CHART_CRITICAL_WARMUP_DURATIONS,
  getTokenChartWarmupTargets,
  type TokenChartWarmupTarget,
} from '../graphql/services/tokenChartWarmupCatalog.js'
import { mergeHistoricalPricePoints } from '../graphql/services/historicalPriceLocalStore.js'
import { Chain } from '../types/chain.js'
import type { HistoricalPriceDataPointStructure } from '../types/dataSource.types.js'
import { HistoryDuration } from '../types/graphql.js'
import {
  DEFAULT_HISTORICAL_PRICE_PATH,
  fetchUpstreamHistoricalPointsForToken,
  loadHistoricalPriceFile,
  saveHistoricalPriceFile,
} from './historicalPriceUpstreamBackfillCore.js'

process.env.TOKEN_MARKET_UPSTREAM_MAX_CONCURRENT = '1'

const DEFAULT_CHAINS: Chain[] = [
  Chain.Ethereum,
  Chain.Polygon,
  Chain.Arbitrum,
  Chain.Optimism,
  Chain.Base,
  Chain.Bnb,
  Chain.Avalanche,
  Chain.Solana,
]

function parseChainArg(raw: string): Chain | null {
  const want = raw.trim().toUpperCase()
  return (Object.values(Chain) as string[]).find((c) => c === want) as Chain | null ?? null
}

function parseDurationArg(raw: string): HistoryDuration | null {
  const want = raw.trim().toUpperCase()
  return (Object.values(HistoryDuration) as string[]).find((d) => d === want) as HistoryDuration | null ?? null
}

async function fetchPointsForTarget(
  target: TokenChartWarmupTarget,
  duration: HistoryDuration,
): Promise<HistoricalPriceDataPointStructure[]> {
  return fetchUpstreamHistoricalPointsForToken(target.chain, target.address, [duration], {
    delayBetweenDurationsMs: 0,
    delayAfterRequestMs: 2000,
    durationRetryDelayMs: 15_000,
    maxAttempts: 4,
  })
}

async function main(): Promise<void> {
  const dryRun = process.argv.includes('--dry-run')
  const chainArgIdx = process.argv.indexOf('--chain')
  const durationArgIdx = process.argv.indexOf('--duration')
  const chains =
    chainArgIdx >= 0 && process.argv[chainArgIdx + 1]
      ? [parseChainArg(process.argv[chainArgIdx + 1]!)].filter((c): c is Chain => c != null)
      : DEFAULT_CHAINS
  const durations =
    durationArgIdx >= 0 && process.argv[durationArgIdx + 1]
      ? [parseDurationArg(process.argv[durationArgIdx + 1]!)].filter((d): d is HistoryDuration => d != null)
      : [...TOKEN_CHART_CRITICAL_WARMUP_DURATIONS]

  if (chains.length === 0) {
    console.error('Invalid --chain')
    process.exit(1)
  }
  if (durations.length === 0) {
    console.error('Invalid --duration')
    process.exit(1)
  }

  const data = loadHistoricalPriceFile(DEFAULT_HISTORICAL_PRICE_PATH)
  let updatedTokens = 0
  let fetchedPoints = 0

  for (const chain of chains) {
    const chainId = getChainId(chain)
    const chainKey = String(chainId)
    if (!data[chainKey]) {
      data[chainKey] = {}
    }
    const targets = getTokenChartWarmupTargets(chain, 35)
    console.log(`\n${chain} (${chainId}): ${targets.length} chart targets`)

    for (const target of targets) {
      let mergedForToken = data[chainKey]![target.address] ?? []
      let tokenUpdated = false

      for (const duration of durations) {
        const points = await fetchPointsForTarget(target, duration)
        if (points.length === 0) {
          console.log(
            `  skip ${target.symbol ?? target.address} ${duration} (no upstream data — often transient 429; re-run: yarn backfill:historical-price-upstream --chain ${chain} --duration ${duration})`,
          )
          await new Promise((r) => setTimeout(r, 3000))
          continue
        }
        const before = mergedForToken.length
        mergedForToken = mergeHistoricalPricePoints(mergedForToken, points)
        if (mergedForToken.length > before) {
          tokenUpdated = true
          fetchedPoints += mergedForToken.length - before
        }
        console.log(
          `  ok ${target.symbol ?? target.address} ${duration}: +${mergedForToken.length - before} pts (total ${mergedForToken.length})`,
        )
        await new Promise((r) => setTimeout(r, 2500))
      }

      if (tokenUpdated) {
        data[chainKey]![target.address] = mergedForToken
        updatedTokens++
      }
    }
  }

  console.log(`\nSummary: tokens updated=${updatedTokens}, points merged≈${fetchedPoints}`)

  if (dryRun) {
    console.log('Dry run — no files written.')
    return
  }

  saveHistoricalPriceFile(data)
  console.log(`Wrote ${DEFAULT_HISTORICAL_PRICE_PATH}`)
}

void main()
