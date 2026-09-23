/**
 * Remove (or mark spam) localTokens.json rows that still use placeholder symbol/name
 * after the official metadata pipeline (tokenInfoFromRpc → tokenlist → cross-chain list → local sibling).
 *
 * Usage:
 *   yarn sanitize:unresolvable-placeholder-tokens:dry-run
 *   yarn sanitize:unresolvable-placeholder-tokens
 *   yarn sanitize:unresolvable-placeholder-tokens --mark-spam   # keep rows, set project.isSpam
 *
 * After removal, run: yarn consolidate:unified-data-source
 */

import fs from 'fs'
import path from 'path'
import { getBackendWebDir } from '../utils/runtimePaths.js'
import {
  isPlaceholderName,
  isPlaceholderSymbol,
  resolveTokenMetadata,
  tokenInfoRpcKey,
} from './tokenMetadataFromRpc.js'

const WEB_DIR = getBackendWebDir()
const LOCAL_TOKENS_FILE = path.join(WEB_DIR, 'localTokens.json')
const LOCAL_FEE_DATA_FILE = path.join(WEB_DIR, 'localFeeData.json')

const dryRun = process.argv.includes('--dry-run')
const markSpam = process.argv.includes('--mark-spam')

function isEvmAddress(a: string | undefined): boolean {
  return typeof a === 'string' && /^0x[a-f0-9]{40}$/i.test(a.trim())
}

export function isPlaceholderTokenRow(symbol: unknown, name: unknown): boolean {
  return (
    isPlaceholderSymbol(typeof symbol === 'string' ? symbol : String(symbol ?? '')) ||
    isPlaceholderName(typeof name === 'string' ? name : String(name ?? ''))
  )
}

/** Placeholder EVM token with no trustworthy metadata from the official resolve chain. */
export function isUnresolvablePlaceholderToken(token: {
  chainId?: unknown
  address?: unknown
  symbol?: unknown
  name?: unknown
}): boolean {
  if (!isPlaceholderTokenRow(token.symbol, token.name)) {
    return false
  }
  const chainId = typeof token.chainId === 'number' ? token.chainId : undefined
  const addressLower = typeof token.address === 'string' ? token.address.trim().toLowerCase() : ''
  if (chainId == null || !isEvmAddress(addressLower)) {
    return false
  }
  return resolveTokenMetadata(chainId, addressLower) === undefined
}

function markTokenAsSpam(token: Record<string, unknown>): void {
  const proj = token.project
  if (proj && typeof proj === 'object' && proj !== null) {
    const p = proj as Record<string, unknown>
    p.isSpam = true
    p.safetyLevel = 'SPAM'
    p.spamCode = p.spamCode ?? 'UNRESOLVABLE_PLACEHOLDER'
  } else {
    token.project = {
      id: 'spam',
      name: String(token.name ?? 'Unknown'),
      safetyLevel: 'SPAM',
      isSpam: true,
      spamCode: 'UNRESOLVABLE_PLACEHOLDER',
    }
  }
}

type TokenRow = Record<string, unknown>

function loadTokenArray(filePath: string): { isArrayFormat: boolean; tokens: TokenRow[]; raw: unknown } {
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as unknown
  const isArrayFormat = Array.isArray(raw)
  const tokens: TokenRow[] = isArrayFormat
    ? (raw as TokenRow[])
    : (((raw as { tokens?: unknown }).tokens ?? []) as TokenRow[])
  return { isArrayFormat, tokens, raw }
}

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

function sanitizeLocalTokens(): {
  removed: number
  markedSpam: number
  kept: number
  removedKeys: Set<string>
} {
  if (!fs.existsSync(LOCAL_TOKENS_FILE)) {
    console.error(`❌ 未找到 ${LOCAL_TOKENS_FILE}`)
    process.exit(1)
  }

  const { isArrayFormat, tokens, raw } = loadTokenArray(LOCAL_TOKENS_FILE)
  const removedKeys = new Set<string>()
  let removed = 0
  let markedSpam = 0
  const kept: TokenRow[] = []

  for (const token of tokens) {
    if (isUnresolvablePlaceholderToken(token)) {
      const chainId = token.chainId as number
      const addressLower = String(token.address).trim().toLowerCase()
      removedKeys.add(tokenInfoRpcKey(chainId, addressLower))
      if (markSpam) {
        markTokenAsSpam(token)
        kept.push(token)
        markedSpam += 1
      } else {
        removed += 1
      }
      continue
    }
    kept.push(token)
  }

  console.log(
    `${dryRun ? '[dry-run] ' : ''}localTokens.json: ` +
      `${markSpam ? `标记 isSpam ${markedSpam}` : `移除 ${removed}`}，` +
      `保留 ${kept.length} / ${tokens.length}`,
  )

  if (!dryRun && (removed > 0 || markedSpam > 0)) {
    const out = isArrayFormat ? kept : { ...(raw as object), tokens: kept }
    writeWithBackup(LOCAL_TOKENS_FILE, out)
  }

  return { removed, markedSpam, kept: kept.length, removedKeys }
}

function sanitizeLocalFeeData(removedKeys: Set<string>): number {
  if (!fs.existsSync(LOCAL_FEE_DATA_FILE) || removedKeys.size === 0 || markSpam) {
    return 0
  }

  const raw = JSON.parse(fs.readFileSync(LOCAL_FEE_DATA_FILE, 'utf-8')) as unknown
  if (!Array.isArray(raw)) {
    return 0
  }

  const before = raw.length
  const kept = raw.filter((row) => {
    if (!row || typeof row !== 'object') {
      return true
    }
    const r = row as { chainId?: unknown; address?: unknown }
    const chainId = typeof r.chainId === 'number' ? r.chainId : undefined
    const address = typeof r.address === 'string' ? r.address.trim().toLowerCase() : ''
    if (chainId == null || !isEvmAddress(address)) {
      return true
    }
    return !removedKeys.has(tokenInfoRpcKey(chainId, address))
  })
  const removed = before - kept.length

  if (removed > 0) {
    console.log(`${dryRun ? '[dry-run] ' : ''}localFeeData.json: 移除 ${removed} 条对应 feeData`)
    if (!dryRun) {
      writeWithBackup(LOCAL_FEE_DATA_FILE, kept)
    }
  }

  return removed
}

function main(): void {
  console.log(
    `${dryRun ? '[dry-run] ' : ''}Sanitize unresolvable placeholder tokens` +
      (markSpam ? ' (mark-spam)' : ' (remove)') +
      '…\n',
  )

  const { removed, markedSpam, removedKeys } = sanitizeLocalTokens()
  sanitizeLocalFeeData(removedKeys)

  const touched = removed + markedSpam
  if (dryRun) {
    console.log('[dry-run] 未写入任何文件')
    console.log(`将${markSpam ? '标记' : '移除'} ${touched} 条无法解析的占位符 token`)
  } else if (touched === 0) {
    console.log('✅ 无需修改（无无法解析的占位符 token）')
  } else {
    console.log('✅ 完成。建议接着运行: yarn consolidate:unified-data-source')
  }
}

const isMain =
  import.meta.url === `file://${process.argv[1]?.replace(/\\/g, '/')}` ||
  process.argv[1]?.endsWith('sanitizeUnresolvablePlaceholderTokens.ts') ||
  process.argv[1]?.endsWith('sanitizeUnresolvablePlaceholderTokens.js')

if (isMain) {
  main()
}
