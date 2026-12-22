/**
 * Local persistence for TokenMarket price history (historicalPrice.json).
 * Closes the loop: upstream gateway enrichments are merged to disk so repeat
 * chart requests read local data instead of re-hitting graphql.interface.gateway.
 */

import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import { config } from '../../config/env.js'
import { getChainId } from '../../constants/chainAddresses.js'
import { mirrorNativeTokenTimeSeriesToWrappedInPlace } from '../../scripts/mirrorHistoricalTokenSeriesNativeToWrapped.js'
import type { HistoricalPriceDataPointStructure } from '../../types/dataSource.types.js'
import type { Chain, Currency } from '../../types/graphql.js'
import { Chain as ChainEnum } from '../../types/graphql.js'
import { getLogger } from '../../utils/logger.js'
import { getBackendWebDir } from '../../utils/runtimePaths.js'
import { invalidateHistoricalPriceCache } from './localDataService.js'

const HISTORICAL_PRICE_PATH = path.join(getBackendWebDir(), 'historicalPrice.json')
const HISTORICAL_PRICE_RUNTIME_BACKUP_PATH = path.join(
  getBackendWebDir(),
  'historicalPrice.backup.runtime.json',
)
const FLUSH_DEBOUNCE_MS = 2_500

export type HistoricalPriceFileShape = Record<
  string,
  Record<string, HistoricalPriceDataPointStructure[]>
>

export function mergeHistoricalPricePoints(
  existing: HistoricalPriceDataPointStructure[],
  incoming: HistoricalPriceDataPointStructure[],
): HistoricalPriceDataPointStructure[] {
  const byTs = new Map<number, HistoricalPriceDataPointStructure>()
  for (const p of existing) {
    if (Number.isFinite(p.timestamp) && Number.isFinite(p.price)) {
      byTs.set(p.timestamp, p)
    }
  }
  for (const p of incoming) {
    if (Number.isFinite(p.timestamp) && Number.isFinite(p.price)) {
      byTs.set(p.timestamp, p)
    }
  }
  return [...byTs.values()].sort((a, b) => a.timestamp - b.timestamp)
}

export function normalizeHistoricalPriceStorageAddress(chain: Chain, tokenAddress: string): string {
  const trimmed = typeof tokenAddress === 'string' ? tokenAddress.trim() : ''
  return chain === ChainEnum.Solana ? trimmed : trimmed.toLowerCase()
}

function shouldPersistUpstreamToLocal(): boolean {
  if (
    process.env.NODE_ENV === 'test' ||
    process.env.JEST_WORKER_ID != null ||
    process.env.VITEST === 'true'
  ) {
    return false
  }
  return config.tokenMarketUpstream.persistUpstreamToLocal
}

let fileData: HistoricalPriceFileShape | null = null
let flushTimer: ReturnType<typeof setTimeout> | null = null
let flushInFlight: Promise<void> | null = null

/**
 * Atomically replace `targetPath` with `content` (write temp → rename).
 * On Windows, moves the existing target aside before rename so a crash cannot
 * leave a truncated primary file.
 */
export async function atomicReplaceTextFile(targetPath: string, content: string): Promise<void> {
  const dir = path.dirname(targetPath)
  await fsp.mkdir(dir, { recursive: true })
  const tmpPath = `${targetPath}.${process.pid}.${Date.now()}.tmp`
  const prevPath = `${targetPath}.${process.pid}.prev`
  await fsp.writeFile(tmpPath, content, 'utf-8')
  try {
    if (fs.existsSync(targetPath)) {
      try {
        await fsp.unlink(prevPath)
      } catch {
        // ignore missing prev
      }
      await fsp.rename(targetPath, prevPath)
    }
    try {
      await fsp.rename(tmpPath, targetPath)
    } catch (renameErr) {
      if (fs.existsSync(prevPath)) {
        try {
          await fsp.rename(prevPath, targetPath)
        } catch {
          // best-effort restore
        }
      }
      throw renameErr
    }
    try {
      await fsp.unlink(prevPath)
    } catch {
      // ignore
    }
  } catch (err) {
    try {
      await fsp.unlink(tmpPath)
    } catch {
      // ignore
    }
    throw err
  }
}

/**
 * Load historicalPrice-shaped JSON from disk. Corrupt / non-object files yield `{}`
 * (same “unavailable data” contract as localDataService.readJsonFile).
 */
export function readHistoricalPriceFileFromDisk(filePath: string): HistoricalPriceFileShape {
  if (!fs.existsSync(filePath)) {
    return {}
  }
  try {
    const raw = fs.readFileSync(filePath, 'utf-8')
    let parsed: unknown
    try {
      parsed = JSON.parse(raw)
    } catch (parseErr) {
      getLogger().warn(
        `historicalPriceLocalStore.readHistoricalPriceFileFromDisk: JSON parse failed, treat as empty (${filePath}): ${
          parseErr instanceof Error ? parseErr.message : String(parseErr)
        }`,
      )
      return {}
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      getLogger().warn(
        `historicalPriceLocalStore.readHistoricalPriceFileFromDisk: invalid shape, treat as empty (${filePath})`,
      )
      return {}
    }
    return parsed as HistoricalPriceFileShape
  } catch (error) {
    getLogger().warn(
      `historicalPriceLocalStore.readHistoricalPriceFileFromDisk: read failed, treat as empty (${filePath})`,
      { error: error instanceof Error ? error.message : String(error) },
    )
    return {}
  }
}

function loadHistoricalPriceFile(): HistoricalPriceFileShape {
  if (fileData) {
    return fileData
  }
  fileData = readHistoricalPriceFileFromDisk(HISTORICAL_PRICE_PATH)
  return fileData
}

async function flushHistoricalPriceFile(): Promise<void> {
  if (flushInFlight) {
    return flushInFlight
  }
  flushInFlight = (async () => {
    if (!fileData) {
      return
    }
    const data = fileData
    try {
      const payload = `${JSON.stringify(data, null, 2)}\n`
      // Write primary first (atomic). Only then refresh runtime backup from the good file.
      await atomicReplaceTextFile(HISTORICAL_PRICE_PATH, payload)
      try {
        await fsp.copyFile(HISTORICAL_PRICE_PATH, HISTORICAL_PRICE_RUNTIME_BACKUP_PATH)
      } catch (backupErr) {
        getLogger().warn(
          'historicalPriceLocalStore: runtime backup copy failed (primary write ok)',
          {
            error: backupErr instanceof Error ? backupErr.message : String(backupErr),
          },
        )
      }
      invalidateHistoricalPriceCache()
      getLogger().debug(
        'historicalPriceLocalStore: flushed upstream price history to historicalPrice.json',
      )
    } catch (e) {
      getLogger().warn('historicalPriceLocalStore: flush failed', {
        error: e instanceof Error ? e.message : String(e),
      })
    } finally {
      flushInFlight = null
    }
  })()
  return flushInFlight
}

function scheduleFlush(): void {
  if (flushTimer != null) {
    clearTimeout(flushTimer)
  }
  flushTimer = setTimeout(() => {
    flushTimer = null
    void flushHistoricalPriceFile()
  }, FLUSH_DEBOUNCE_MS)
}

/** Test-only: cancel pending flush and reset in-memory buffer. */
export function resetHistoricalPriceLocalStoreForTests(): void {
  if (flushTimer != null) {
    clearTimeout(flushTimer)
    flushTimer = null
  }
  fileData = null
  flushInFlight = null
}

/**
 * Merge upstream gateway points into historicalPrice.json (debounced disk write).
 * No-op when persist is disabled or incoming is empty.
 */
export function persistUpstreamHistoricalPricePoints(params: {
  chain: Chain
  tokenAddress: string
  points: Array<{ timestamp: number; price: number; currency?: Currency }>
}): void {
  if (!shouldPersistUpstreamToLocal()) {
    return
  }
  const { chain, tokenAddress, points } = params
  if (!points.length) {
    return
  }

  const storageAddress = normalizeHistoricalPriceStorageAddress(chain, tokenAddress)
  if (!storageAddress && chain !== ChainEnum.Solana) {
    return
  }

  const chainId = getChainId(chain)
  const chainKey = String(chainId)
  const data = loadHistoricalPriceFile()
  if (!data[chainKey]) {
    data[chainKey] = {}
  }

  const incoming: HistoricalPriceDataPointStructure[] = points
    .filter((p) => Number.isFinite(p.timestamp) && Number.isFinite(p.price))
    .map((p) => ({
      timestamp: p.timestamp,
      price: p.price,
      ...(p.currency ? { currency: p.currency } : {}),
    }))

  if (incoming.length === 0) {
    return
  }

  const existing = data[chainKey]![storageAddress] ?? []
  const merged = mergeHistoricalPricePoints(existing, incoming)
  if (merged.length <= existing.length) {
    return
  }

  data[chainKey]![storageAddress] = merged

  if (chain !== ChainEnum.Solana) {
    mirrorNativeTokenTimeSeriesToWrappedInPlace(data as Record<string, Record<string, unknown[]>>)
  }

  scheduleFlush()

  getLogger().debug('historicalPriceLocalStore: queued upstream price history persist', {
    chain,
    address: storageAddress,
    added: merged.length - existing.length,
    total: merged.length,
  })
}

/** Immediate flush (scripts / shutdown hooks). */
export async function flushPendingHistoricalPriceWrites(): Promise<void> {
  if (flushTimer != null) {
    clearTimeout(flushTimer)
    flushTimer = null
  }
  await flushHistoricalPriceFile()
}
