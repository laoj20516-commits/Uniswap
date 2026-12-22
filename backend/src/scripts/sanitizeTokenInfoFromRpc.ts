/**
 * Repair or remove placeholder rows in tokenInfoFromRpc.json (Unknown Token / T+hex / TOKEN).
 *
 *   yarn sanitize:token-info-from-rpc:dry-run
 *   yarn sanitize:token-info-from-rpc
 *
 * Run after generate:token-info-from-rpc and before enrich:local-tokens-from-rpc.
 */

import fs from 'fs'
import path from 'path'
import { getBackendWebDir } from '../utils/runtimePaths.js'
import {
  pruneAndRepairTokenInfoRpcMap,
  resolveCompliantOfficialTokenMetadata,
  type TokenInfoRpcEntry,
} from './tokenMetadataFromRpc.js'

const DEFAULT_FILE = path.join(getBackendWebDir(), 'tokenInfoFromRpc.json')
const dryRun = process.argv.includes('--dry-run')

function writeWithBackup(filePath: string, data: unknown): void {
  const bak = `${filePath}.bak`
  try {
    fs.copyFileSync(filePath, bak)
  } catch (e) {
    console.warn(`  备份失败（仍尝试写入）: ${e instanceof Error ? e.message : e}`)
  }
  fs.writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`, 'utf-8')
  console.log(`  已写回 ${path.relative(process.cwd(), filePath)}，备份 -> ${path.basename(bak)}`)
}

export function sanitizeTokenInfoFromRpcFile(
  filePath: string = DEFAULT_FILE,
): { before: number; after: number; repaired: number; resolvedOfficial: number; removed: number } {
  if (!fs.existsSync(filePath)) {
    console.error(`❌ 未找到 ${filePath}`)
    process.exit(1)
  }

  const raw = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as Record<string, TokenInfoRpcEntry>
  const before = Object.keys(raw).length
  let unknownBefore = 0
  for (const entry of Object.values(raw)) {
    if (entry?.name === 'Unknown Token') {
      unknownBefore += 1
    }
  }

  const { map, repaired, resolvedOfficial, removed } = pruneAndRepairTokenInfoRpcMap(raw, {
    resolveOfficial: resolveCompliantOfficialTokenMetadata,
  })

  const after = Object.keys(map).length
  let unknownAfter = 0
  for (const entry of Object.values(map)) {
    if (entry?.name === 'Unknown Token') {
      unknownAfter += 1
    }
  }

  console.log(
    `${dryRun ? '[dry-run] ' : ''}tokenInfoFromRpc.json: ` +
      `${before} → ${after} 条；` +
      `修复 ${repaired}，官方元数据 ${resolvedOfficial}，移除 ${removed}；` +
      `Unknown Token: ${unknownBefore} → ${unknownAfter}`,
  )

  if (!dryRun && (repaired > 0 || resolvedOfficial > 0 || removed > 0)) {
    writeWithBackup(filePath, map)
  }

  return { before, after, repaired, resolvedOfficial, removed }
}

function main(): void {
  console.log(`${dryRun ? '[dry-run] ' : ''}Sanitize tokenInfoFromRpc.json placeholders…\n`)
  const stats = sanitizeTokenInfoFromRpcFile()
  if (dryRun) {
    console.log('[dry-run] 未写入任何文件')
  } else if (stats.repaired + stats.resolvedOfficial + stats.removed === 0) {
    console.log('✅ 无需修改（无占位符条目）')
  } else {
    console.log('✅ 完成。建议接着运行: yarn enrich:local-tokens-from-rpc')
  }
}

const isMain =
  import.meta.url === `file://${process.argv[1]?.replace(/\\/g, '/')}` ||
  process.argv[1]?.endsWith('sanitizeTokenInfoFromRpc.ts') ||
  process.argv[1]?.endsWith('sanitizeTokenInfoFromRpc.js')

if (isMain) {
  main()
}
