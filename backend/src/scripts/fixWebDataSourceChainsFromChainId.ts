/**
 * 批量按 chainId 对齐 `chain`（与 unifiedDataSourceChainAlignment 相同规则）。
 * 处理 consolidate 使用的 web 目录下各 JSON 源文件（不含 unifiedDataSource.json，请用 fixUnifiedDataSourceChainFromChainId）。
 *
 * 路径列表需与 consolidateDataSource.ts 中 DATA_SOURCE_FILES 保持一致。
 *
 *   tsx src/scripts/fixWebDataSourceChainsFromChainId.ts
 *   tsx src/scripts/fixWebDataSourceChainsFromChainId.ts --dry-run
 */

import fs from 'fs'
import path from 'path'
import { getBackendWebDir } from '../utils/runtimePaths.js'
import { alignChainFieldsFromChainIdInPlace } from './unifiedDataSourceChainAlignment.js'

/** 与 consolidateDataSource.ts → DATA_SOURCE_FILES 的 basename 一致（不含 unifiedDataSource.json） */
const WEB_SOURCE_JSON_BASENAMES = [
  'localTokens.json',
  'localPools.json',
  'localPortfolios.json',
  'localNfts.json',
  'localTransactions.json',
  'localFeeData.json',
  'localActivities.json',
  'tokenlist.json',
  'stablecoins.json',
  'historicalPrice.json',
  'historicalTVL.json',
  'historicalVolume.json',
  'historicalProtocolStats.json',
  'v2-ethereum-subgraph-data.json',
  'volume-mainnet-subgraph-data.json',
  'crvusd-mainnet-subgraph-data.json',
] as const

const dryRun = process.argv.includes('--dry-run')

function processFile(absPath: string): { fixes: number; unknown: number; written: boolean } {
  const raw = fs.readFileSync(absPath, 'utf-8')
  let data: unknown
  try {
    data = JSON.parse(raw) as unknown
  } catch (e) {
    console.error(`跳过（JSON 解析失败）: ${absPath}`, e instanceof Error ? e.message : e)
    return { fixes: 0, unknown: 0, written: false }
  }

  const stats = alignChainFieldsFromChainIdInPlace(data, dryRun)
  const rel = path.relative(process.cwd(), absPath)

  if (stats.chainFieldFixes === 0 && stats.unknownChainIdNodes === 0) {
    console.log(`${rel}: 无需修改`)
    return { fixes: 0, unknown: 0, written: false }
  }

  console.log(
    `${rel}: 对齐 ${stats.chainFieldFixes} 处` +
      (stats.unknownChainIdNodes > 0 ? `；非 Universe chainId 节点 ${stats.unknownChainIdNodes}` : ''),
  )

  if (dryRun || stats.chainFieldFixes === 0) {
    return { fixes: stats.chainFieldFixes, unknown: stats.unknownChainIdNodes, written: false }
  }

  const bak = `${absPath}.bak`
  try {
    fs.copyFileSync(absPath, bak)
  } catch (e) {
    console.warn(`  备份失败（仍尝试写入）: ${e instanceof Error ? e.message : e}`)
  }

  fs.writeFileSync(absPath, `${JSON.stringify(data, null, 2)}\n`, 'utf-8')
  console.log(`  已写回，备份 -> ${path.basename(bak)}`)
  return { fixes: stats.chainFieldFixes, unknown: stats.unknownChainIdNodes, written: true }
}

function main(): void {
  const webDir = getBackendWebDir()
  let totalFixes = 0
  let totalUnknown = 0

  for (const base of WEB_SOURCE_JSON_BASENAMES) {
    const absPath = path.join(webDir, base)
    if (!fs.existsSync(absPath)) {
      console.log(`跳过（不存在）: ${base}`)
      continue
    }
    const r = processFile(absPath)
    totalFixes += r.fixes
    totalUnknown += r.unknown
  }

  console.log()
  console.log(
    `${dryRun ? '[dry-run] ' : ''}合计: 对齐 ${totalFixes} 处，非 Universe chainId 节点 ${totalUnknown}`,
  )
  if (dryRun) {
    console.log('dry-run：未写入任何文件')
  }
}

main()
