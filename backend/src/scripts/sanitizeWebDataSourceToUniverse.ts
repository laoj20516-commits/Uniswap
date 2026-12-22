/**
 * Remove web JSON rows whose chainId is outside frontend Universe (ALL_CHAIN_IDS),
 * then align `chain` from chainId. Matches production: local data only serves Universe chains.
 *
 *   tsx src/scripts/sanitizeWebDataSourceToUniverse.ts
 *   tsx src/scripts/sanitizeWebDataSourceToUniverse.ts --dry-run
 */

import fs from 'fs'
import path from 'path'
import { getBackendWebDir } from '../utils/runtimePaths.js'
import { isUniverseChainId } from '../constants/universeChains.js'
import { alignChainFieldsFromChainIdInPlace } from './unifiedDataSourceChainAlignment.js'

const dryRun = process.argv.includes('--dry-run')

function parseChainId(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value)
    if (Number.isFinite(n)) {
      return n
    }
  }
  return null
}

function filterTokenArray<T extends { chainId?: unknown }>(items: T[], label: string): { kept: T[]; removed: number } {
  const kept: T[] = []
  let removed = 0
  for (const item of items) {
    const chainId = parseChainId(item.chainId)
    if (chainId !== null && !isUniverseChainId(chainId)) {
      removed++
      continue
    }
    kept.push(item)
  }
  if (removed > 0) {
    console.log(`  ${label}: removed ${removed} non-Universe rows`)
  }
  return { kept, removed }
}

function processFile(absPath: string): { removed: number; chainFixes: number; written: boolean } {
  const rel = path.relative(process.cwd(), absPath)
  if (!fs.existsSync(absPath)) {
    console.log(`跳过（不存在）: ${rel}`)
    return { removed: 0, chainFixes: 0, written: false }
  }

  const raw = fs.readFileSync(absPath, 'utf-8')
  let data: unknown
  try {
    data = JSON.parse(raw) as unknown
  } catch (e) {
    console.error(`跳过（JSON 解析失败）: ${rel}`, e instanceof Error ? e.message : e)
    return { removed: 0, chainFixes: 0, written: false }
  }

  let removed = 0
  const base = path.basename(absPath)

  if (base === 'localTokens.json' && Array.isArray(data)) {
    const r = filterTokenArray(data as { chainId?: unknown }[], 'localTokens')
    data = r.kept
    removed += r.removed
  } else if (base === 'localFeeData.json' && Array.isArray(data)) {
    const r = filterTokenArray(data as { chainId?: unknown }[], 'localFeeData')
    data = r.kept
    removed += r.removed
  } else if (base === 'stablecoins.json') {
    if (Array.isArray(data)) {
      const r = filterTokenArray(data as { chainId?: unknown }[], 'stablecoins')
      data = r.kept
      removed += r.removed
    } else if (data && typeof data === 'object' && Array.isArray((data as { tokens?: unknown[] }).tokens)) {
      const obj = data as { tokens: { chainId?: unknown }[] }
      const r = filterTokenArray(obj.tokens, 'stablecoins.tokens')
      obj.tokens = r.kept
      removed += r.removed
    }
  }

  const stats = alignChainFieldsFromChainIdInPlace(data, dryRun)
  const changed = removed > 0 || stats.chainFieldFixes > 0

  if (!changed) {
    console.log(`${rel}: 无需修改`)
    return { removed, chainFixes: stats.chainFieldFixes, written: false }
  }

  console.log(
    `${rel}: removed ${removed} non-Universe` +
      (stats.chainFieldFixes > 0 ? `, aligned chain ${stats.chainFieldFixes}` : '') +
      (stats.unknownChainIdNodes > 0 ? `, remaining unknown nodes ${stats.unknownChainIdNodes}` : ''),
  )

  if (dryRun) {
    return { removed, chainFixes: stats.chainFieldFixes, written: false }
  }

  const bak = `${absPath}.bak`
  try {
    fs.copyFileSync(absPath, bak)
  } catch (e) {
    console.warn(`  备份失败（仍尝试写入）: ${e instanceof Error ? e.message : e}`)
  }
  fs.writeFileSync(absPath, `${JSON.stringify(data, null, 2)}\n`, 'utf-8')
  console.log(`  已写回，备份 -> ${path.basename(bak)}`)
  return { removed, chainFixes: stats.chainFieldFixes, written: true }
}

function main(): void {
  const webDir = getBackendWebDir()
  const targets = ['localTokens.json', 'localFeeData.json', 'stablecoins.json'] as const

  let totalRemoved = 0
  let totalFixes = 0

  console.log(`${dryRun ? '[dry-run] ' : ''}Sanitize web data to Universe (ALL_CHAIN_IDS)…`)
  for (const base of targets) {
    const r = processFile(path.join(webDir, base))
    totalRemoved += r.removed
    totalFixes += r.chainFixes
  }

  console.log()
  console.log(`${dryRun ? '[dry-run] ' : ''}合计: 移除 ${totalRemoved} 条非 Universe，对齐 chain ${totalFixes} 处`)
  if (dryRun) {
    console.log('dry-run：未写入任何文件')
  }
}

main()
