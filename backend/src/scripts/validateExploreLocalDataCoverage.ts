/**
 * 校验 Explore 本地 JSON 是否满足 getExploreStats 代币过滤与池子「可排序」信号，避免误以为代码坏了。
 *
 * 代币：与 exploreStatsTokenFilter.tokenPassesExploreActivityFilter 一致（需 volume / TVL / price 至少其一 > 0）。
 * 池子：需 totalLiquidity 或 volumeUSD/volume24h 可解析且 > 0（与 transformLocalPoolDataToPoolStats 粗对齐）。
 *
 * Usage（backend 目录）:
 *   yarn validate:explore-local-data
 *   yarn validate:explore-local-data --strict              # 代币未通过率 >15% 或池子未通过率 >25% 时 exit 1
 *   yarn validate:explore-local-data --strict --max-token-fail-rate=0.1
 */

import fs from 'fs'
import path from 'path'
import { getBackendWebDir } from '../utils/runtimePaths.js'
import type { LocalPoolData, LocalTokenData } from '../services/exploreStatsService.types.js'
import { extractNumericValue } from '../services/exploreStatsNumeric.js'
import { tokenPassesExploreActivityFilter } from '../services/exploreStatsTokenFilter.js'

function parseArgs(argv: string[]): { strict: boolean; maxTokenFailRate: number; maxPoolFailRate: number } {
  const strict = argv.includes('--strict')
  let maxTokenFailRate = 0.15
  let maxPoolFailRate = 0.25
  for (const a of argv) {
    if (a.startsWith('--max-token-fail-rate=')) {
      maxTokenFailRate = Math.min(1, Math.max(0, parseFloat(a.split('=')[1] || '0.15')))
    }
    if (a.startsWith('--max-pool-fail-rate=')) {
      maxPoolFailRate = Math.min(1, Math.max(0, parseFloat(a.split('=')[1] || '0.25')))
    }
  }
  return { strict, maxTokenFailRate, maxPoolFailRate }
}

function readJsonArray<T>(file: string): T[] {
  if (!fs.existsSync(file)) {
    return []
  }
  try {
    const raw = fs.readFileSync(file, 'utf-8')
    const data = JSON.parse(raw) as unknown
    if (Array.isArray(data)) {
      return data as T[]
    }
    if (data && typeof data === 'object' && 'tokens' in data && Array.isArray((data as { tokens: unknown }).tokens)) {
      return (data as { tokens: T[] }).tokens
    }
  } catch {
    return []
  }
  return []
}

function poolHasExploreSignals(pool: LocalPoolData): boolean {
  const tvlStr =
    extractNumericValue(pool.totalLiquidity) ||
    extractNumericValue(pool.totalValueLockedUSD) ||
    ''
  const tvl = tvlStr ? parseFloat(tvlStr) : 0
  const volStr =
    extractNumericValue(pool.volumeUSD) ||
    extractNumericValue(pool.volume24h) ||
    ''
  const vol = volStr ? parseFloat(volStr) : NaN
  const hasTvl = Number.isFinite(tvl) && tvl > 0
  const hasVol = Number.isFinite(vol) && vol > 0
  return hasTvl || hasVol
}

function countHistoricalSeries(file: string): { chains: number; series: number } {
  if (!fs.existsSync(file)) {
    return { chains: 0, series: 0 }
  }
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf-8')) as Record<string, Record<string, unknown>>
    let series = 0
    const chains = Object.keys(data || {}).length
    for (const byAddr of Object.values(data || {})) {
      if (byAddr && typeof byAddr === 'object' && !Array.isArray(byAddr)) {
        series += Object.keys(byAddr).length
      }
    }
    return { chains, series }
  } catch {
    return { chains: 0, series: 0 }
  }
}

function main(): void {
  const { strict, maxTokenFailRate, maxPoolFailRate } = parseArgs(process.argv)
  const web = getBackendWebDir()
  const localTokensPath = path.join(web, 'localTokens.json')
  const localPoolsPath = path.join(web, 'localPools.json')
  const unifiedPath = path.join(web, 'unifiedDataSource.json')
  const historicalPath = path.join(web, 'historicalPrice.json')

  const tokens = readJsonArray<LocalTokenData>(localTokensPath)
  const unifiedTokens = readJsonArray<LocalTokenData>(unifiedPath)

  let pass = 0
  for (const t of tokens) {
    if (tokenPassesExploreActivityFilter(t)) {pass++}
  }
  const tokenTotal = tokens.length
  const tokenFailRate = tokenTotal > 0 ? 1 - pass / tokenTotal : 0

  let uPass = 0
  for (const t of unifiedTokens) {
    if (tokenPassesExploreActivityFilter(t)) {uPass++}
  }
  const uTotal = unifiedTokens.length
  const uFailRate = uTotal > 0 ? 1 - uPass / uTotal : 0

  const pools = readJsonArray<LocalPoolData>(localPoolsPath)
  let poolPass = 0
  for (const p of pools) {
    if (poolHasExploreSignals(p)) {poolPass++}
  }
  const poolTotal = pools.length
  const poolFailRate = poolTotal > 0 ? 1 - poolPass / poolTotal : 0

  const hist = countHistoricalSeries(historicalPath)

  console.log('\n📊 validateExploreLocalDataCoverage')
  console.log(`   localTokens.json:     ${tokenTotal} 条, Explore 活动过滤通过 ${pass} (${tokenTotal ? ((100 * pass) / tokenTotal).toFixed(1) : 0}%)`)
  if (uTotal > 0) {
    console.log(`   unified tokens 段:   ${uTotal} 条, 通过 ${uPass} (${((100 * uPass) / uTotal).toFixed(1)}%)`)
  } else {
    console.log('   unifiedDataSource.json: 无 tokens 数组或文件不存在（可 consolidate 后重跑）')
  }
  console.log(`   localPools.json:      ${poolTotal} 条, 有 TVL/成交量信号 ${poolPass} (${poolTotal ? ((100 * poolPass) / poolTotal).toFixed(1) : 0}%)`)
  console.log(`   historicalPrice.json: ${hist.chains} 链, ${hist.series} 个 token 序列（K 线本地源）`)
  console.log('\n   说明: 列表「空/瘦」多为数据未满足 exploreStatsTokenFilter；管线见 prepareExploreStatsLocalData、backend/docs/EXPLORE_LOCAL_DATA_PARITY.md')
  console.log('   与前端静态一致: 根目录 yarn sync:public-web-to-backend-web\n')

  if (strict) {
    const badTokens = tokenTotal > 0 && tokenFailRate > maxTokenFailRate
    const badPools = poolTotal > 0 && poolFailRate > maxPoolFailRate
    if (badTokens || badPools) {
      console.error(
        `❌ --strict: token 未通过率 ${(100 * tokenFailRate).toFixed(1)}% (阈值 ${(100 * maxTokenFailRate).toFixed(0)}%)` +
          `；pool 未通过率 ${(100 * poolFailRate).toFixed(1)}% (阈值 ${(100 * maxPoolFailRate).toFixed(0)}%)`,
      )
      process.exit(1)
    }
  }
}

const isMain =
  process.argv[1]?.replace(/\\/g, '/').endsWith('validateExploreLocalDataCoverage.ts') ||
  process.argv[1]?.replace(/\\/g, '/').endsWith('validateExploreLocalDataCoverage.js')

if (isMain) {
  try {
    main()
  } catch (e) {
    console.error(e)
    process.exit(1)
  }
}

export { main as validateExploreLocalDataCoverage }
