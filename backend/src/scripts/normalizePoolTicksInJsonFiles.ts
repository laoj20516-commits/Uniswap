/**
 * 一次性脚本：就地修正 backend/src/web 下池 JSON 中 V3/V4 的 tick，
 * 使其与 deriveV3SqrtRatioX96FromLocalPoolData + TickMath 一致（v3-sdk PRICE_BOUNDS）。
 *
 * 默认处理范围：
 * - localPools.json（顶层为池数组）
 * - unifiedDataSource.json（含顶层 pools 数组）
 *
 * 可选：`--legacy-pools-files` 同时处理已弃用的 pools-*.json（若仍存在）。
 *
 * 用法（在 backend 目录）：
 *   yarn normalize:pool-ticks              # 写回全部目标文件
 *   yarn normalize:pool-ticks -- --dry-run # 只打印统计，不写盘
 *   yarn normalize:pool-ticks -- --backup  # 每个写回的文件先复制为 *.<timestamp>.bak
 *
 * 可选跳过（例如 unified 极大、仅改分链文件时）：
 *   yarn normalize:pool-ticks -- --no-local-pools
 *   yarn normalize:pool-ticks -- --no-unified
 */

import fs from 'fs'
import path from 'path'

import type { LocalPoolDataSource } from '../types/dataSource.types.js'
import { normalizeLocalPoolsV3V4TicksInPlace } from '../services/quoteService.calculations.js'
import { getBackendWebDir } from '../utils/runtimePaths.js'

const POOLS_FILE_RE = /^pools-(\d+)\.json$/i

/** 除 pools-*.json 外，同样含 pools 或池数组的固定文件名 */
const EXTRA_POOL_JSON_FILES = ['localPools.json', 'unifiedDataSource.json'] as const

function discoverPoolJsonFiles(webDir: string): string[] {
  if (!fs.existsSync(webDir)) {
    return []
  }
  return fs
    .readdirSync(webDir)
    .filter((name) => POOLS_FILE_RE.test(name))
    .map((name) => path.join(webDir, name))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
}

function discoverExtraPoolJsonFiles(webDir: string): string[] {
  return EXTRA_POOL_JSON_FILES.map((name) => path.join(webDir, name)).filter((p) => fs.existsSync(p))
}

function discoverAllTargetFiles(
  webDir: string,
  opts: { includeLocalPools: boolean; includeUnified: boolean; includeLegacyPoolsFiles: boolean }
): string[] {
  const fromGlob = opts.includeLegacyPoolsFiles ? discoverPoolJsonFiles(webDir) : []
  const extras = discoverExtraPoolJsonFiles(webDir).filter((p) => {
    const base = path.basename(p)
    if (base === 'localPools.json' && !opts.includeLocalPools) {return false}
    if (base === 'unifiedDataSource.json' && !opts.includeUnified) {return false}
    return true
  })
  return [...new Set([...fromGlob, ...extras])].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
}

type ParsedShape =
  | { kind: 'array'; pools: LocalPoolDataSource[] }
  | { kind: 'object'; wrapper: Record<string, unknown>; pools: LocalPoolDataSource[] }

function parsePoolsJson(raw: unknown): ParsedShape | null {
  if (Array.isArray(raw)) {
    return { kind: 'array', pools: raw as LocalPoolDataSource[] }
  }
  if (raw !== null && typeof raw === 'object' && 'pools' in raw && Array.isArray((raw as { pools: unknown }).pools)) {
    return {
      kind: 'object',
      wrapper: { ...(raw as Record<string, unknown>) },
      pools: (raw as { pools: LocalPoolDataSource[] }).pools,
    }
  }
  return null
}

function serializePoolsJson(shape: ParsedShape): string {
  if (shape.kind === 'array') {
    return `${JSON.stringify(shape.pools, null, 2)}\n`
  }
  const out = { ...shape.wrapper, pools: shape.pools }
  return `${JSON.stringify(out, null, 2)}\n`
}

function countV3V4(pools: LocalPoolDataSource[]): number {
  return pools.filter((p) => {
    const v = String(p.protocolVersion ?? '').toUpperCase()
    return v === 'V3' || v === 'V4'
  }).length
}

function processOnePoolJsonFile(
  filePath: string,
  dryRun: boolean,
  backup: boolean
): 'ok' | 'skip' | 'error' {
  const rawText = fs.readFileSync(filePath, 'utf-8')
  let parsedJson: unknown
  try {
    parsedJson = JSON.parse(rawText) as unknown
  } catch (e) {
    console.error(`[normalize-pool-ticks] SKIP (invalid JSON): ${filePath}`, e)
    return 'error'
  }

  const shape = parsePoolsJson(parsedJson)
  if (!shape) {
    console.warn(`[normalize-pool-ticks] SKIP (expected array or { pools: [] }): ${filePath}`)
    return 'skip'
  }

  const v3v4 = countV3V4(shape.pools)
  console.log(`  ${path.basename(filePath)}: ${shape.pools.length} pools (${v3v4} V3/V4)`)

  if (dryRun) {
    return 'ok'
  }

  if (backup) {
    const bak = `${filePath}.${Date.now()}.bak`
    fs.copyFileSync(filePath, bak)
    console.log(`    backup -> ${path.basename(bak)}`)
  }

  normalizeLocalPoolsV3V4TicksInPlace(shape.pools)
  const out = serializePoolsJson(shape)
  fs.writeFileSync(filePath, out, 'utf-8')
  console.log(`    written`)
  return 'ok'
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2)
  const dryRun = argv.includes('--dry-run')
  const backup = argv.includes('--backup')
  const includeLocalPools = !argv.includes('--no-local-pools')
  const includeUnified = !argv.includes('--no-unified')
  const includeLegacyPoolsFiles = argv.includes('--legacy-pools-files')

  const webDir = getBackendWebDir()
  const files = discoverAllTargetFiles(webDir, {
    includeLocalPools,
    includeUnified,
    includeLegacyPoolsFiles,
  })

  if (files.length === 0) {
    console.log(`[normalize-pool-ticks] No target files under ${webDir}`)
    console.log(
      '  (localPools.json / unifiedDataSource.json; or add --legacy-pools-files for pools-*.json; check --no-local-pools / --no-unified)'
    )
    return
  }

  console.log(`[normalize-pool-ticks] WEB_DATA_DIR=${webDir}`)
  console.log(
    `[normalize-pool-ticks] Files: ${files.length} (${dryRun ? 'DRY-RUN' : 'WRITE'})${backup ? ' + backup' : ''}` +
      `${!includeLocalPools ? ' [skip localPools.json]' : ''}` +
      `${!includeUnified ? ' [skip unifiedDataSource.json]' : ''}` +
      `${includeLegacyPoolsFiles ? ' [+ legacy pools-*.json]' : ''}`
  )

  for (const filePath of files) {
    processOnePoolJsonFile(filePath, dryRun, backup)
  }

  console.log('[normalize-pool-ticks] Done.')
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('[normalize-pool-ticks] Fatal:', err)
    process.exit(1)
  })
