/**
 * 为 Explore / getExploreStats 准备本地静态数据，使运行时尽量走「读 JSON」而不是 subgraph/CoinGecko。
 *
 * Explore 在开启价历时会对每个 token 调用 getTokenPriceHistory → fetchPriceHistoryFromLocalData，
 * 优先读 historicalPrice.json，其次 unifiedDataSource.historical.price（由 consolidate 从 historicalPrice.json 合并）。
 * 若这两处为空，才会走慢路径（GraphQL/CoinGecko）。
 *
 * 推荐顺序（与 maximize 流水线中 Explore 段一致）：
 *   1. 已有 localTokens.json（及可选 localPools 等）
 *   2. Project：`generate:token-info-from-rpc` → `enrich:local-tokens-from-rpc`
 *   3. 价历：`generate:historical-price-data`
 *   4. Market 价量：`enrich:local-tokens-market`（子图/CoinGecko 等；依赖已更新的 historicalPrice / localPools）
 *   5. `consolidate`（historical 等进 unified）
 *
 * Usage（在 backend 目录）:
 *   yarn prepare:explore-stats-local-data
 *   yarn prepare:explore-stats-local-data --skip-project-prefetch    # 跳过 RPC token-info + enrich-from-rpc
 *   yarn prepare:explore-stats-local-data --skip-historical-fetch   # 跳过价历子图
 *   yarn prepare:explore-stats-local-data --skip-market-enrich      # 跳过 market 价量补齐（子图重）
 *   yarn prepare:explore-stats-local-data --pull-v4-rewards          # consolidate 前从 V4 子图写入 localPools.rewardsCampaign
 *   yarn prepare:explore-stats-local-data --dry-run
 *
 * 子脚本：generateTokenInfoFromRpc、enrichLocalTokensFromTokenInfoRpc、generateHistoricalPriceData、
 * enrichLocalTokensMarketFromSources、consolidateDataSource。
 */

import fs from 'fs'
import path from 'path'
import { spawn } from 'child_process'
import { getBackendRootDir, getBackendWebDir } from '../utils/runtimePaths.js'

const WEB = getBackendWebDir()
const HISTORICAL_PRICE = path.join(WEB, 'historicalPrice.json')
const LOCAL_TOKENS = path.join(WEB, 'localTokens.json')
const TOKEN_INFO_RPC = path.join(WEB, 'tokenInfoFromRpc.json')

function parseArgs(argv: string[]): {
  dryRun: boolean
  skipHistoricalFetch: boolean
  skipPoolVolumeFetch: boolean
  skipProjectPrefetch: boolean
  skipMarketEnrich: boolean
  pullV4Rewards: boolean
} {
  return {
    dryRun: argv.includes('--dry-run'),
    skipHistoricalFetch: argv.includes('--skip-historical-fetch'),
    skipPoolVolumeFetch: argv.includes('--skip-pool-volume-fetch'),
    skipProjectPrefetch: argv.includes('--skip-project-prefetch'),
    skipMarketEnrich: argv.includes('--skip-market-enrich'),
    pullV4Rewards: argv.includes('--pull-v4-rewards'),
  }
}

function countHistoricalEntries(raw: string): { chains: number; tokenSeries: number } {
  try {
    const data = JSON.parse(raw) as Record<string, Record<string, unknown>>
    if (!data || typeof data !== 'object') {return { chains: 0, tokenSeries: 0 }}
    let tokenSeries = 0
    const chains = Object.keys(data).length
    for (const byAddr of Object.values(data)) {
      if (byAddr && typeof byAddr === 'object' && !Array.isArray(byAddr)) {
        tokenSeries += Object.keys(byAddr).length
      }
    }
    return { chains, tokenSeries }
  } catch {
    return { chains: 0, tokenSeries: 0 }
  }
}

function printLocalSnapshot(): void {
  const tokensExist = fs.existsSync(LOCAL_TOKENS)
  const histExist = fs.existsSync(HISTORICAL_PRICE)
  console.log('\n📋 本地快照（Explore：project + 价历 + market）')
  console.log(`   localTokens.json: ${tokensExist ? '存在' : '缺失'}`)
  console.log(`   tokenInfoFromRpc.json: ${fs.existsSync(TOKEN_INFO_RPC) ? '存在' : '缺失（需 generate:token-info-from-rpc）'}`)
  if (histExist) {
    const stat = countHistoricalEntries(fs.readFileSync(HISTORICAL_PRICE, 'utf-8'))
    console.log(`   historicalPrice.json: ${stat.chains} 条链, ${stat.tokenSeries} 个 token 价格序列`)
  } else {
    console.log('   historicalPrice.json: 缺失（将依赖 generate:historical-price-data 生成）')
  }
}

function runYarn(script: string): Promise<number> {
  const cwd = getBackendRootDir()
  return new Promise((resolve, reject) => {
    const child = spawn('yarn', [script], {
      cwd,
      stdio: 'inherit',
      shell: true,
      env: process.env,
    })
    child.on('error', reject)
    child.on('close', (code) => resolve(code ?? 1))
  })
}

async function main(): Promise<void> {
  const { dryRun, skipHistoricalFetch, skipPoolVolumeFetch, skipProjectPrefetch, skipMarketEnrich, pullV4Rewards } =
    parseArgs(process.argv)

  console.log('prepareExploreStatsLocalData — Explore：project + 价历 + market + consolidate\n')
  console.log(
    '说明: 先 RPC project、再价历；market 价量在价历之后跑，便于用 historicalPrice 最新点补价（见 enrichLocalTokensMarketFromSources）。',
  )
  console.log('     consolidate 将 historical 等写入 unifiedDataSource。')
  printLocalSnapshot()

  if (dryRun) {
    console.log('\n--dry-run：不执行子命令。')
    console.log('  将运行: yarn generate:token-info-from-rpc（除非 --skip-project-prefetch）')
    console.log('  将运行: yarn enrich:local-tokens-from-rpc（除非 --skip-project-prefetch）')
    console.log('  将运行: yarn generate:historical-price-data（除非 --skip-historical-fetch）')
    console.log('  将运行: yarn generate:pool-historical-volume-data（除非 --skip-pool-volume-fetch）')
    console.log('  将运行: yarn enrich:local-tokens-market（除非 --skip-market-enrich）')
    console.log(
      '  将运行: consolidateDataSource()（等同 yarn consolidate:unified-data-source' +
        (pullV4Rewards ? '，且 CONSOLIDATE_PULL_V4_REWARDS_FROM_SUBGRAPH=1 拉 V4 奖励' : '') +
        '）',
    )
    return
  }

  if (!skipProjectPrefetch) {
    console.log('\n▶ [project] yarn generate:token-info-from-rpc …')
    let code = await runYarn('generate:token-info-from-rpc')
    if (code !== 0) {
      console.error(
        `\n❌ generate:token-info-from-rpc 退出码 ${code}。检查 RPC / 网络，或改用 --skip-project-prefetch 跳过 project 预拉取。`,
      )
      process.exit(code)
    }

    console.log('\n▶ [project] yarn enrich:local-tokens-from-rpc …')
    code = await runYarn('enrich:local-tokens-from-rpc')
    if (code !== 0) {
      console.error(`\n❌ enrich:local-tokens-from-rpc 退出码 ${code}。`)
      process.exit(code)
    }
  } else {
    console.log('\n▶ [project] 已跳过（--skip-project-prefetch）')
  }

  if (!skipHistoricalFetch) {
    console.log('\n▶ [price] yarn generate:historical-price-data …')
    const code = await runYarn('generate:historical-price-data')
    if (code !== 0) {
      console.error(`\n❌ generate:historical-price-data 退出码 ${code}。可改用 --skip-historical-fetch 仅合并已有文件。`)
      process.exit(code)
    }
  } else {
    console.log('\n▶ [price] 已跳过（--skip-historical-fetch）')
  }

  if (!skipPoolVolumeFetch) {
    console.log('\n▶ [pool-volume] yarn generate:pool-historical-volume-data …')
    const pvCode = await runYarn('generate:pool-historical-volume-data')
    if (pvCode !== 0) {
      console.error(
        `\n❌ generate:pool-historical-volume-data 退出码 ${pvCode}。可改用 --skip-pool-volume-fetch 仅合并已有文件。`,
      )
      process.exit(pvCode)
    }
  } else {
    console.log('\n▶ [pool-volume] 已跳过（--skip-pool-volume-fetch）')
  }

  if (!skipMarketEnrich) {
    console.log('\n▶ [market] yarn enrich:local-tokens-market …')
    const mcode = await runYarn('enrich:local-tokens-market')
    if (mcode !== 0) {
      console.error(
        `\n❌ enrich:local-tokens-market 退出码 ${mcode}。检查子图/ENABLE_COINGECKO_PRICE_API 等，或改用 --skip-market-enrich 跳过。`,
      )
      process.exit(mcode)
    }
  } else {
    console.log('\n▶ [market] 已跳过（--skip-market-enrich）')
  }

  if (pullV4Rewards) {
    process.env.CONSOLIDATE_PULL_V4_REWARDS_FROM_SUBGRAPH = '1'
    console.log('\n▶ [rewards] 已设置 CONSOLIDATE_PULL_V4_REWARDS_FROM_SUBGRAPH=1（consolidate 将从 V4 子图写入 localPools.rewardsCampaign）')
  }

  console.log('\n▶ [merge] consolidateDataSource() …')
  const { consolidateDataSource } = await import('./consolidateDataSource.js')
  await consolidateDataSource()

  printLocalSnapshot()
  console.log(
    '\n✅ 完成。Explore 读 localTokens：价历走 historical/unified；价量/TVL/涨跌幅由 enrich:local-tokens-market（子图+可选 CoinGecko）与 consolidate（historical 序列推算）写入 market.* / priceChange1h（仍可能需运行时 tokenProject 补 logo）。',
  )
  console.log('   建议随后运行: yarn validate:explore-local-data（可加 --strict 做阈值门禁）')
  console.log('   字段与「无子图等价线上」边界见: backend/docs/EXPLORE_LOCAL_DATA_PARITY.md')
}

const isMain =
  process.argv[1]?.replace(/\\/g, '/').endsWith('prepareExploreStatsLocalData.ts') ||
  process.argv[1]?.replace(/\\/g, '/').endsWith('prepareExploreStatsLocalData.js')

if (isMain) {
  main().catch((e) => {
    console.error(e)
    process.exit(1)
  })
}

export { main as prepareExploreStatsLocalData }
