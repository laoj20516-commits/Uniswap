/**
 * 离线回填 localPools.json 中 `totalLiquidityPercentChange24h`（Explore 池子 24h TVL 变化 %）。
 * 避免运行时 getExploreStats 对每池打子图（~150 池 × 2 次查询 → 分钟级阻塞）。
 *
 * Usage（backend 目录）:
 *   yarn backfill:pool-liquidity-change-24h --dry-run
 *   yarn backfill:pool-liquidity-change-24h --write
 *   yarn backfill:pool-liquidity-change-24h --write --top-per-chain=80
 *   yarn backfill:pool-liquidity-change-24h --write --chain-id=1
 *   yarn backfill:pool-liquidity-change-24h --write --force   # 重跑已有字段（含误写的 0）
 *   yarn backfill:pool-liquidity-change-24h --write --include-unconfigured-chains
 */

import fs from 'fs'
import path from 'path'
import { getChainFromChainId } from '../constants/chainAddresses.js'
import { chainHasConfiguredSubgraph } from '../graphql/client.js'
import type { Chain } from '../types/chain.js'
import type { LocalPoolData } from '../services/exploreStatsService.types.js'
import { extractNumericValue } from '../services/exploreStatsNumeric.js'
import {
  buildPoolLiquidityChange24hInputFromLocalPool,
  calculatePoolLiquidityChange24hPercent,
  parseLiquidityChange24hFromPool,
} from '../services/poolLiquidityChange24h.js'
import { getBackendWebDir } from '../utils/runtimePaths.js'

const LOCAL_POOLS_PATH = path.join(getBackendWebDir(), 'localPools.json')

function parseArgs(argv: string[]): {
  dryRun: boolean
  write: boolean
  topPerChain: number
  chainId: number | null
  concurrency: number
  force: boolean
  includeUnconfiguredChains: boolean
} {
  let topPerChain = 100
  let chainId: number | null = null
  let concurrency = 4
  for (const arg of argv) {
    if (arg.startsWith('--top-per-chain=')) {
      topPerChain = Math.max(1, parseInt(arg.split('=')[1] || '100', 10))
    }
    if (arg.startsWith('--chain-id=')) {
      const n = parseInt(arg.split('=')[1] || '', 10)
      chainId = Number.isFinite(n) ? n : null
    }
    if (arg.startsWith('--concurrency=')) {
      concurrency = Math.max(1, parseInt(arg.split('=')[1] || '4', 10))
    }
  }
  return {
    dryRun: argv.includes('--dry-run'),
    write: argv.includes('--write'),
    topPerChain,
    chainId,
    concurrency,
    force: argv.includes('--force'),
    includeUnconfiguredChains: argv.includes('--include-unconfigured-chains'),
  }
}

function rankScore(pool: LocalPoolData): number {
  const tvlStr =
    extractNumericValue(pool.totalLiquidity) ||
    extractNumericValue(pool.totalValueLockedUSD) ||
    ''
  const tvl = tvlStr ? parseFloat(tvlStr) : 0
  return Number.isFinite(tvl) && tvl > 0 ? tvl : 0
}

function shouldSkipExisting(pool: LocalPoolData, force: boolean): boolean {
  if (force) {
    return false
  }
  return parseLiquidityChange24hFromPool(pool) !== null
}

async function main(): Promise<void> {
  const { dryRun, write, topPerChain, chainId, concurrency, force, includeUnconfiguredChains } = parseArgs(
    process.argv.slice(2),
  )
  if (!dryRun && !write) {
    console.error('Specify --dry-run or --write')
    process.exit(1)
  }
  if (!fs.existsSync(LOCAL_POOLS_PATH)) {
    console.error(`Missing ${LOCAL_POOLS_PATH}`)
    process.exit(1)
  }

  const raw = JSON.parse(fs.readFileSync(LOCAL_POOLS_PATH, 'utf-8')) as LocalPoolData[] | { pools: LocalPoolData[] }
  const pools: LocalPoolData[] = Array.isArray(raw) ? raw : raw.pools ?? []
  const byChain = new Map<number, Array<{ index: number; pool: LocalPoolData; score: number }>>()

  let skippedExisting = 0
  let skippedUnconfiguredChain = 0

  pools.forEach((pool, index) => {
    const cid = pool.chainId != null ? Number(pool.chainId) : NaN
    if (!Number.isFinite(cid)) {
      return
    }
    if (chainId != null && cid !== chainId) {
      return
    }
    if (shouldSkipExisting(pool, force)) {
      skippedExisting++
      return
    }
    const score = rankScore(pool)
    if (score <= 0) {
      return
    }
    if (!byChain.has(cid)) {
      byChain.set(cid, [])
    }
    byChain.get(cid)!.push({ index, pool, score })
  })

  const work: Array<{ index: number; pool: LocalPoolData; chain: Chain; chainId: number }> = []
  for (const [cid, rows] of byChain.entries()) {
    rows.sort((a, b) => b.score - a.score)
    const chain = getChainFromChainId(cid)
    if (!chain) {
      continue
    }
    if (!includeUnconfiguredChains && !chainHasConfiguredSubgraph(chain)) {
      skippedUnconfiguredChain += rows.slice(0, topPerChain).length
      continue
    }
    for (const row of rows.slice(0, topPerChain)) {
      work.push({ index: row.index, pool: row.pool, chain, chainId: cid })
    }
  }

  console.log(
    `backfillPoolLiquidityPercentChange24h: ${work.length} pools to fetch (top ${topPerChain}/chain, concurrency ${concurrency}, force=${force})`,
  )
  if (skippedExisting > 0) {
    console.log(`  skipped ${skippedExisting} pool(s) with existing totalLiquidityPercentChange24h (use --force to retry)`)
  }
  if (skippedUnconfiguredChain > 0) {
    console.log(
      `  skipped ${skippedUnconfiguredChain} pool(s) on chains without SUBGRAPH_URLS entry (use --include-unconfigured-chains to include)`,
    )
  }

  let updated = 0
  let failed = 0
  let skippedInvalid = 0

  for (let i = 0; i < work.length; i += concurrency) {
    const chunk = work.slice(i, i + concurrency)
    const results = await Promise.all(
      chunk.map(async (item) => {
        const stub = buildPoolLiquidityChange24hInputFromLocalPool(item.pool, item.chain, item.chainId)
        if (!stub) {
          return { kind: 'invalid' as const }
        }
        const pct = await calculatePoolLiquidityChange24hPercent(stub, {
          ignoreLocalField: true,
          onSubgraphFailure: 'null',
        })
        if (pct === null) {
          return { kind: 'failed' as const }
        }
        return { kind: 'ok' as const, index: item.index, value: pct.toString() }
      }),
    )
    for (const r of results) {
      if (r.kind === 'invalid') {
        skippedInvalid++
        continue
      }
      if (r.kind === 'failed') {
        failed++
        continue
      }
      if (!dryRun) {
        pools[r.index] = {
          ...pools[r.index],
          totalLiquidityPercentChange24h: { value: r.value },
        }
      }
      updated++
    }
    if ((i + concurrency) % 40 === 0 || i + concurrency >= work.length) {
      console.log(`  progress ${Math.min(i + concurrency, work.length)}/${work.length}`)
    }
  }

  console.log(
    `Done. ${updated} pool(s) ${dryRun ? 'would be ' : ''}updated, ${failed} subgraph failure(s) (not written), ${skippedInvalid} invalid id(s).`,
  )
  if (write && !dryRun) {
    fs.writeFileSync(LOCAL_POOLS_PATH, `${JSON.stringify(pools, null, 2)}\n`, 'utf-8')
    console.log(`Wrote ${LOCAL_POOLS_PATH}`)
    console.log('Next: yarn consolidate:unified-data-source  (sync pools into unifiedDataSource)')
  }
}

const isMain =
  process.argv[1]?.replace(/\\/g, '/').endsWith('backfillPoolLiquidityPercentChange24h.ts') ||
  process.argv[1]?.replace(/\\/g, '/').endsWith('backfillPoolLiquidityPercentChange24h.js')

if (isMain) {
  main().catch((e) => {
    console.error(e)
    process.exit(1)
  })
}
