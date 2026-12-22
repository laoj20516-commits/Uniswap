/**
 * Blockaid Token Scan → localFeeData.json (+ optional localTokens.json) with feeData + protectionInfo.
 *
 * Requires BLOCKAID_API_KEY (or BLOCKAID_CLIENT_API_KEY). Run consolidate after to merge into unified.
 *
 * Usage (backend):
 *   yarn enrich:local-fee-data-blockaid
 *   yarn enrich:local-fee-data-blockaid --dry-run
 *   yarn enrich:local-fee-data-blockaid --limit 50 --chain-id 1
 *   yarn enrich:local-fee-data-blockaid --only-missing
 *   yarn enrich:local-fee-data-blockaid --patch-local-tokens
 */
import fs from 'fs'
import path from 'path'
import { config } from '../config/env.js'
import { getBackendWebDir } from '../utils/runtimePaths.js'
import { getLogger } from '../utils/logger.js'
import { validateChainFromChainIdSafe, isSupportedChainForLocalData } from '../graphql/utils/validation.js'
import type { Chain } from '../types/graphql.js'
import type { LocalFeeDataSource, LocalTokenDataSource, ProtectionInfo, FeeData } from '../types/dataSource.types.js'
import { GraphQLTypename } from '../types/graphql.js'
import { resolveBlockaidTokenScanChainSlug } from '../services/blockaid/blockaidTokenScanChain.js'
import { postBlockaidTokenScan, BlockaidTokenScanHttpError } from '../services/blockaid/blockaidTokenScanClient.js'
import { normalizeBlockaidScanPayload } from '../services/blockaid/blockaidScanNormalize.js'

const WEB = getBackendWebDir()
const LOCAL_FEEDATA_PATH = path.join(WEB, 'localFeeData.json')
const LOCAL_TOKENS_PATH = path.join(WEB, 'localTokens.json')

type ScanTarget = { chain: Chain; chainId: number; address: string; id: string }

function parseArgs(argv: string[]): {
  dryRun: boolean
  limit: number | null
  chainId: number | null
  onlyMissing: boolean
  patchLocalTokens: boolean
  delayMs: number
} {
  const limitIdx = argv.indexOf('--limit')
  const chainIdx = argv.indexOf('--chain-id')
  const delayIdx = argv.indexOf('--delay-ms')
  return {
    dryRun: argv.includes('--dry-run'),
    limit: limitIdx >= 0 ? Number.parseInt(argv[limitIdx + 1] ?? '', 10) : null,
    chainId: chainIdx >= 0 ? Number.parseInt(argv[chainIdx + 1] ?? '', 10) : null,
    onlyMissing: argv.includes('--only-missing'),
    patchLocalTokens: argv.includes('--patch-local-tokens'),
    delayMs: delayIdx >= 0 ? Number.parseInt(argv[delayIdx + 1] ?? '250', 10) : 250,
  }
}

function loadJsonArray<T>(filePath: string): T[] {
  if (!fs.existsSync(filePath)) {
    return []
  }
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf-8'))
  return Array.isArray(raw) ? raw : []
}

function collectScanTargets(opts: ReturnType<typeof parseArgs>): ScanTarget[] {
  const feeRows = loadJsonArray<LocalFeeDataSource>(LOCAL_FEEDATA_PATH)
  const tokenRows = loadJsonArray<LocalTokenDataSource>(LOCAL_TOKENS_PATH)
  const seen = new Set<string>()
  const out: ScanTarget[] = []

  const add = (chainId: number, chain: Chain, address: string, id: string) => {
    const addr = address.trim().toLowerCase()
    if (!addr || !addr.startsWith('0x') || addr.length !== 42) {
      return
    }
    if (opts.chainId != null && chainId !== opts.chainId) {
      return
    }
    const key = `${chainId}:${addr}`
    if (seen.has(key)) {
      return
    }
    seen.add(key)
    out.push({ chain, chainId, address: addr, id: id || key })
  }

  for (const row of feeRows) {
    if (!row.chainId || !row.address) {
      continue
    }
    const chain = validateChainFromChainIdSafe(row.chainId, 'chainId')
    if (!chain || !isSupportedChainForLocalData(chain)) {
      continue
    }
    add(row.chainId, chain, row.address, row.id ?? `${row.chainId}:${row.address}`)
  }

  for (const token of tokenRows) {
    const chainId =
      typeof token.chainId === 'number'
        ? token.chainId
        : token.chain
          ? Number.parseInt(String(token.chain), 10)
          : null
    if (chainId == null || !token.address) {
      continue
    }
    const chain = validateChainFromChainIdSafe(chainId, 'chainId') ?? (token.chain as Chain)
    if (!chain || !isSupportedChainForLocalData(chain)) {
      continue
    }
    add(chainId, chain, token.address, token.id ?? `${chainId}:${token.address.toLowerCase()}`)
  }

  if (opts.limit != null && opts.limit > 0) {
    return out.slice(0, opts.limit)
  }
  return out
}

function feeRowHasProtection(row: LocalFeeDataSource): boolean {
  return row.protectionInfo?.result != null
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function mergeIntoFeeDataFile(
  feeRows: LocalFeeDataSource[],
  feeMap: Map<string, LocalFeeDataSource>,
  target: ScanTarget,
  protectionInfo: ProtectionInfo,
  feeDataFromScan: FeeData | null,
): LocalFeeDataSource {
  const key = `${target.chainId}:${target.address}`
  let row = feeMap.get(key)
  if (!row) {
    const newRow: LocalFeeDataSource = {
      chain: target.chain,
      chainId: target.chainId,
      address: target.address,
      id: target.id,
      sellFeeBps: null,
      buyFeeBps: null,
      feeTakenOnTransfer: null,
      externalTransferFailed: null,
      sellReverted: null,
      __typename: GraphQLTypename.FeeData,
    }
    feeRows.push(newRow)
    feeMap.set(key, newRow)
    row = newRow
  }
  row.protectionInfo = protectionInfo
  if (feeDataFromScan) {
    row.sellFeeBps = feeDataFromScan.sellFeeBps ?? row.sellFeeBps ?? null
    row.buyFeeBps = feeDataFromScan.buyFeeBps ?? row.buyFeeBps ?? null
    row.feeTakenOnTransfer = feeDataFromScan.feeTakenOnTransfer ?? row.feeTakenOnTransfer ?? null
    row.externalTransferFailed = feeDataFromScan.externalTransferFailed ?? row.externalTransferFailed ?? null
    row.sellReverted = feeDataFromScan.sellReverted ?? row.sellReverted ?? null
  }
  row.blockaidScannedAt = new Date().toISOString()
  return row
}

export async function enrichLocalFeeDataFromBlockaid(argv: string[] = process.argv.slice(2)): Promise<void> {
  const opts = parseArgs(argv)
  const apiKey = config.feeData.blockaidApiKey
  if (!apiKey) {
    console.error('BLOCKAID_API_KEY (or BLOCKAID_CLIENT_API_KEY) is required.')
    process.exit(1)
  }

  const targets = collectScanTargets(opts)
  const feeRows = loadJsonArray<LocalFeeDataSource>(LOCAL_FEEDATA_PATH)
  const feeMap = new Map(feeRows.map((r) => [`${r.chainId}:${r.address?.toLowerCase()}`, r]))

  let scanned = 0
  let skipped = 0
  let failed = 0

  for (const target of targets) {
    const key = `${target.chainId}:${target.address}`
    const existing = feeMap.get(key)
    if (opts.onlyMissing && existing && feeRowHasProtection(existing)) {
      skipped++
      continue
    }

    if (opts.dryRun) {
      console.log(`[dry-run] would scan ${key}`)
      continue
    }

    try {
      const raw = await postBlockaidTokenScan(
        apiKey,
        config.feeData.blockaidBaseUrl,
        {
          address: target.address,
          chain: resolveBlockaidTokenScanChainSlug({
            chain: target.chain,
            chainId: target.chainId,
            address: target.address,
          })!,
        },
        config.feeData.externalTimeoutMs ?? 8000,
      )
      const normalized = normalizeBlockaidScanPayload(raw)
      if (!normalized?.protectionInfo) {
        skipped++
        continue
      }
      mergeIntoFeeDataFile(feeRows, feeMap, target, normalized.protectionInfo, normalized.feeData)
      scanned++
      if (opts.delayMs > 0) {
        await sleep(opts.delayMs)
      }
    } catch (e) {
      failed++
      if (e instanceof BlockaidTokenScanHttpError) {
        getLogger().warn('enrichLocalFeeDataFromBlockaid: Blockaid HTTP error', {
          key,
          status: e.status,
        })
      } else {
        getLogger().warn('enrichLocalFeeDataFromBlockaid: scan failed', {
          key,
          error: e instanceof Error ? e.message : String(e),
        })
      }
    }
  }

  if (!opts.dryRun && scanned > 0) {
    feeRows.sort((a, b) => (a.chainId !== b.chainId ? a.chainId - b.chainId : a.address.localeCompare(b.address)))
    fs.writeFileSync(LOCAL_FEEDATA_PATH, `${JSON.stringify(feeRows, null, 2)}\n`, 'utf-8')
    getLogger().info(`Wrote ${feeRows.length} rows to localFeeData.json (${scanned} scanned)`)

    if (opts.patchLocalTokens && fs.existsSync(LOCAL_TOKENS_PATH)) {
      const tokens = loadJsonArray<LocalTokenDataSource>(LOCAL_TOKENS_PATH)
      let patched = 0
      for (const token of tokens) {
        const chainId = token.chainId ?? (token.chain ? Number.parseInt(String(token.chain), 10) : null)
        const addr = token.address?.toLowerCase()
        if (chainId == null || !addr) {
          continue
        }
        const row = feeMap.get(`${chainId}:${addr}`) ?? feeRows.find((r) => r.chainId === chainId && r.address?.toLowerCase() === addr)
        if (!row?.protectionInfo) {
          continue
        }
        token.protectionInfo = row.protectionInfo
        if (row.sellFeeBps != null || row.buyFeeBps != null) {
          token.feeData = {
            sellFeeBps: row.sellFeeBps ?? undefined,
            buyFeeBps: row.buyFeeBps ?? undefined,
            feeTakenOnTransfer: row.feeTakenOnTransfer ?? undefined,
            externalTransferFailed: row.externalTransferFailed ?? undefined,
            sellReverted: row.sellReverted ?? undefined,
          }
        }
        patched++
      }
      if (patched > 0) {
        fs.writeFileSync(LOCAL_TOKENS_PATH, `${JSON.stringify(tokens, null, 2)}\n`, 'utf-8')
        getLogger().info(`Patched protectionInfo/feeData on ${patched} localTokens.json entries`)
      }
    }
  }

  console.log(
    `\nBlockaid enrich: targets=${targets.length} scanned=${scanned} skipped=${skipped} failed=${failed}${opts.dryRun ? ' (dry-run)' : ''}`,
  )
  console.log('Next: yarn consolidate:unified-data-source')
}

const isMain =
  process.argv[1]?.replace(/\\/g, '/').endsWith('enrichLocalFeeDataFromBlockaid.ts') ||
  process.argv[1]?.replace(/\\/g, '/').endsWith('enrichLocalFeeDataFromBlockaid.js')

if (isMain) {
  enrichLocalFeeDataFromBlockaid().catch((e) => {
    console.error(e)
    process.exit(1)
  })
}
