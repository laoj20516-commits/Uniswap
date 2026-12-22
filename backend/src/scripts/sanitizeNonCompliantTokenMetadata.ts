/**
 * Fix or remove localTokens.json rows whose symbol/name fail consolidate TokenInfo validation.
 *
 * - Spam-like metadata (URLs, claim bait, homoglyphs): removed (or --mark-spam)
 * - Non-compliant rows: resolve from official tokenlist / compliant RPC first, then normalize
 * - Tokens dropped by a prior consolidate run are restored from localTokens.json.bak when fixable
 *
 * Usage:
 *   yarn sanitize:non-compliant-token-metadata:dry-run
 *   yarn sanitize:non-compliant-token-metadata
 *
 * Afterward: yarn consolidate:unified-data-source
 */

import fs from 'fs'
import path from 'path'
import { getBackendWebDir } from '../utils/runtimePaths.js'
import { tokenInfoRpcKey, resolveCompliantOfficialTokenMetadata } from './tokenMetadataFromRpc.js'
import { isUnresolvablePlaceholderToken } from './sanitizeUnresolvablePlaceholderTokens.js'
import {
  classifyTokenInfoFieldReject,
  isSpamLikeTokenMetadata,
  normalizeTokenInfoFields,
  resolveNonCompliantTokenMetadata,
} from './tokenInfoConsolidateValidation.js'

const WEB_DIR = getBackendWebDir()
const LOCAL_TOKENS_FILE = path.join(WEB_DIR, 'localTokens.json')
const LOCAL_TOKENS_BAK_FILE = path.join(WEB_DIR, 'localTokens.json.bak')
const LOCAL_FEE_DATA_FILE = path.join(WEB_DIR, 'localFeeData.json')

const dryRun = process.argv.includes('--dry-run')
const markSpam = process.argv.includes('--mark-spam')

type TokenRow = Record<string, unknown>

function isEvmAddress(a: string | undefined): boolean {
  return typeof a === 'string' && /^0x[a-f0-9]{40}$/i.test(a.trim())
}

function tokenKey(token: { chainId?: unknown; address?: unknown }): string | null {
  const chainId = typeof token.chainId === 'number' ? token.chainId : undefined
  const address = typeof token.address === 'string' ? token.address.trim().toLowerCase() : ''
  if (chainId == null || !isEvmAddress(address)) {
    return null
  }
  return tokenInfoRpcKey(chainId, address)
}

function loadTokenArray(filePath: string): { isArrayFormat: boolean; tokens: TokenRow[]; raw: unknown } | null {
  if (!fs.existsSync(filePath)) {
    return null
  }
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as unknown
  const isArrayFormat = Array.isArray(raw)
  const tokens: TokenRow[] = isArrayFormat
    ? (raw as TokenRow[])
    : (((raw as { tokens?: unknown[] }).tokens ?? []) as TokenRow[])
  return { isArrayFormat, tokens, raw }
}

function markTokenAsSpam(token: TokenRow, spamCode: string): void {
  const proj = token.project
  if (proj && typeof proj === 'object' && proj !== null) {
    const p = proj as Record<string, unknown>
    p.isSpam = true
    p.safetyLevel = 'SPAM'
    p.spamCode = p.spamCode ?? spamCode
  } else {
    token.project = {
      id: 'spam',
      name: String(token.name ?? 'Unknown'),
      safetyLevel: 'SPAM',
      isSpam: true,
      spamCode,
    }
  }
}

export type { SanitizeNonCompliantTokenResult } from './tokenInfoConsolidateValidation.js'
export { resolveNonCompliantTokenMetadata } from './tokenInfoConsolidateValidation.js'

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

function mergeRestoredFromBackup(current: TokenRow[], backup: TokenRow[] | null): TokenRow[] {
  if (!backup) {
    return current
  }
  const keys = new Set(current.map((t) => tokenKey(t)).filter(Boolean) as string[])
  const restored: TokenRow[] = []
  for (const token of backup) {
    const key = tokenKey(token)
    if (!key || keys.has(key)) {
      continue
    }
    const sym = typeof token.symbol === 'string' ? token.symbol : ''
    const nm = typeof token.name === 'string' ? token.name : ''
    if (classifyTokenInfoFieldReject(nm, sym) === null) {
      continue
    }
    if (isUnresolvablePlaceholderToken(token)) {
      continue
    }
    if (isSpamLikeTokenMetadata(sym, nm)) {
      continue
    }
    const chainId = typeof token.chainId === 'number' ? token.chainId : undefined
    const address = typeof token.address === 'string' ? token.address.trim().toLowerCase() : ''
    const official =
      chainId != null && isEvmAddress(address)
        ? resolveCompliantOfficialTokenMetadata(chainId, address)
        : undefined
    if (official || normalizeTokenInfoFields(sym, nm)) {
      restored.push({ ...token })
      keys.add(key)
      continue
    }
  }
  if (restored.length > 0) {
    console.log(`  从 localTokens.json.bak 恢复 ${restored.length} 条曾被 consolidate 剔除、可修复的 token`)
  }
  return [...current, ...restored]
}

function sanitizeLocalTokens(): {
  resolvedOfficial: number
  normalized: number
  removed: number
  markedSpam: number
  kept: number
  removedKeys: Set<string>
  isArrayFormat: boolean
  raw: unknown
  tokens: TokenRow[]
} {
  const loaded = loadTokenArray(LOCAL_TOKENS_FILE)
  if (!loaded) {
    console.error(`❌ 未找到 ${LOCAL_TOKENS_FILE}`)
    process.exit(1)
  }

  const backup = loadTokenArray(LOCAL_TOKENS_BAK_FILE)
  const merged = mergeRestoredFromBackup(loaded.tokens, backup?.tokens ?? null)

  const removedKeys = new Set<string>()
  let resolvedOfficial = 0
  let normalized = 0
  let removed = 0
  let markedSpam = 0
  const kept: TokenRow[] = []

  for (const token of merged) {
    const chainId = typeof token.chainId === 'number' ? token.chainId : undefined
    const address = typeof token.address === 'string' ? token.address.trim().toLowerCase() : ''
    const official =
      chainId != null && isEvmAddress(address)
        ? resolveCompliantOfficialTokenMetadata(chainId, address)
        : undefined
    const result = resolveNonCompliantTokenMetadata(token.symbol, token.name, {
      markSpam,
      officialMetadata: official,
    })
    const key = tokenKey(token)

    if (result.action === 'keep') {
      kept.push(token)
      continue
    }

    if (result.action === 'resolve_official' || result.action === 'normalize') {
      token.symbol = result.symbol
      token.name = result.name
      if (result.action === 'resolve_official') {
        resolvedOfficial += 1
      } else {
        normalized += 1
      }
      kept.push(token)
      continue
    }

    if (key) {
      removedKeys.add(key)
    }

    if (result.action === 'mark_spam') {
      markTokenAsSpam(token, result.reason.toUpperCase())
      kept.push(token)
      markedSpam += 1
      continue
    }

    removed += 1
  }

  console.log(
    `${dryRun ? '[dry-run] ' : ''}localTokens.json: ` +
      `官方元数据 ${resolvedOfficial}，` +
      `规范化 ${normalized}，` +
      `${markSpam ? `标记 isSpam ${markedSpam}` : `移除 ${removed}`}，` +
      `保留 ${kept.length} / ${merged.length}`,
  )

  if (!dryRun && (resolvedOfficial > 0 || normalized > 0 || removed > 0 || markedSpam > 0)) {
    const out = loaded.isArrayFormat ? kept : { ...(loaded.raw as object), tokens: kept }
    writeWithBackup(LOCAL_TOKENS_FILE, out)
  }

  return {
    resolvedOfficial,
    normalized,
    removed,
    markedSpam,
    kept: kept.length,
    removedKeys,
    isArrayFormat: loaded.isArrayFormat,
    raw: loaded.raw,
    tokens: kept,
  }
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
    `${dryRun ? '[dry-run] ' : ''}Sanitize non-compliant token metadata` +
      (markSpam ? ' (mark-spam)' : ' (remove)') +
      '…\n',
  )

  const { resolvedOfficial, normalized, removed, markedSpam, removedKeys } = sanitizeLocalTokens()
  sanitizeLocalFeeData(removedKeys)

  const touched = resolvedOfficial + normalized + removed + markedSpam
  if (dryRun) {
    console.log('[dry-run] 未写入任何文件')
    console.log(`将处理 ${touched} 条 symbol/name 不合规 token`)
  } else if (touched === 0) {
    console.log('✅ 无需修改（无不合规 symbol/name）')
  } else {
    console.log('✅ 完成。建议接着运行: yarn consolidate:unified-data-source')
  }
}

const isMain =
  import.meta.url === `file://${process.argv[1]?.replace(/\\/g, '/')}` ||
  process.argv[1]?.endsWith('sanitizeNonCompliantTokenMetadata.ts') ||
  process.argv[1]?.endsWith('sanitizeNonCompliantTokenMetadata.js')

if (isMain) {
  main()
}
