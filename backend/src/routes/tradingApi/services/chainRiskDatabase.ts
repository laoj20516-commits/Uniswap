/**
 * Chain-specific Risk Database
 *
 * Service for managing chain-specific risk databases that contain
 * known malicious addresses, sanctioned addresses, and other risk indicators.
 */

import { getLogger } from '../../../utils/logger.js'
import { parseSafe } from '../../../types/scalars.js'
import { readFile, writeFile, stat } from 'fs/promises'
import { existsSync } from 'fs'
import { join } from 'path'
import type { ChainRiskDatabaseConfig } from '../config/trmConfig.js'
import type { Chain } from '../../../types/chain.js'
import { getCurrentTimestamp } from '../../../services/time-helpers/index.js'

/**
 * Risk Database Entry
 */
export interface RiskDatabaseEntry {
  /** Address (lowercase) */
  address: string
  /** Chain identifier */
  chain: string
  /** Risk level: 'high', 'medium', 'low' */
  riskLevel: 'high' | 'medium' | 'low'
  /** Risk categories */
  categories: string[]
  /** Block this address */
  block: boolean
  /** Last updated timestamp */
  updatedAt: number
  /** Source of the risk data */
  source: string
}

/**
 * Risk Database Structure
 */
export interface RiskDatabase {
  /** Database version */
  version: string
  /** Last updated timestamp */
  updatedAt: number
  /** Entries by chain */
  entries: Record<string, RiskDatabaseEntry[]>
}

/**
 * In-memory risk database cache
 */
let riskDatabaseCache: RiskDatabase | null = null
let lastUpdateTime = 0

function isRiskDatabase(value: unknown): value is RiskDatabase {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false
  }
  const o = value as Record<string, unknown>
  if (typeof o.version !== 'string' || typeof o.updatedAt !== 'number') {
    return false
  }
  if (!o.entries || typeof o.entries !== 'object' || Array.isArray(o.entries)) {
    return false
  }
  return true
}

/**
 * Load risk database from file or URL
 *
 * @param config - Chain risk database configuration
 * @returns Risk database or null if loading failed
 */
export async function loadRiskDatabase(
  config: ChainRiskDatabaseConfig
): Promise<RiskDatabase | null> {
  if (!config.enabled || !config.source) {
    return null
  }

  try {
    // Check if source is a URL
    if (config.source.startsWith('http://') || config.source.startsWith('https://')) {
      const response = await fetch(config.source)
      if (!response.ok) {
        getLogger().warn('Chain Risk Database: Failed to fetch from URL', {
          url: config.source,
          status: response.status,
        })
        return null
      }
      const data: unknown = await response.json()
      if (!isRiskDatabase(data)) {
        throw new Error('Invalid risk database structure from URL')
      }
      riskDatabaseCache = data
      lastUpdateTime = getCurrentTimestamp()
      return riskDatabaseCache
    }

    // Check if source is a file path
    const filePath = config.source.startsWith('/')
      ? config.source
      : join(process.cwd(), config.source)

    if (!existsSync(filePath)) {
      getLogger().debug('Chain Risk Database: File does not exist, creating empty database', {
        filePath,
      })
      // Create empty database
      const emptyDatabase: RiskDatabase = {
        version: '1.0.0',
        updatedAt: getCurrentTimestamp(),
        entries: {},
      }
      await saveRiskDatabase(emptyDatabase, filePath)
      riskDatabaseCache = emptyDatabase
      lastUpdateTime = getCurrentTimestamp()
      return emptyDatabase
    }

    const fileContent = await readFile(filePath, 'utf-8')
    const parsed = parseSafe(fileContent)
    if (!isRiskDatabase(parsed)) {
      throw new Error('Invalid JSON or non-object structure in risk database file')
    }
    riskDatabaseCache = parsed
    lastUpdateTime = getCurrentTimestamp()

    getLogger().debug('Chain Risk Database: Loaded from file', {
      filePath,
      entryCount: Object.keys(parsed.entries).reduce((sum, chain) => sum + parsed.entries[chain].length, 0),
      chains: Object.keys(parsed.entries),
    })

    return parsed
  } catch (error) {
    getLogger().error('Chain Risk Database: Failed to load', {
      error: error instanceof Error ? error.message : String(error),
      source: config.source,
    })
    return null
  }
}

/**
 * Save risk database to file
 *
 * @param database - Risk database to save
 * @param filePath - File path to save to
 */
export async function saveRiskDatabase(
  database: RiskDatabase,
  filePath: string
): Promise<void> {
  try {
    const content = JSON.stringify(database, null, 2)
    await writeFile(filePath, content, 'utf-8')
    getLogger().debug('Chain Risk Database: Saved to file', { filePath })
  } catch (error) {
    getLogger().error('Chain Risk Database: Failed to save', {
      error: error instanceof Error ? error.message : String(error),
      filePath,
    })
  }
}

/**
 * Check if risk database needs to be updated
 *
 * @param config - Chain risk database configuration
 * @returns True if database should be updated
 */
export async function shouldUpdateRiskDatabase(
  config: ChainRiskDatabaseConfig
): Promise<boolean> {
  if (!config.enabled || !config.updateInterval || !config.source) {
    return false
  }

  // Check time-based update interval
  const now = getCurrentTimestamp()
  const timeSinceUpdate = now - lastUpdateTime
  if (timeSinceUpdate >= config.updateInterval) {
    return true
  }

  // For file-based sources, also check file modification time
  if (!config.source.startsWith('http://') && !config.source.startsWith('https://')) {
    try {
      const filePath = config.source.startsWith('/')
        ? config.source
        : join(process.cwd(), config.source)

      if (existsSync(filePath)) {
        const fileStats = await stat(filePath)
        const fileModifiedTime = fileStats.mtimeMs

        // If file was modified after last update, we need to reload
        if (fileModifiedTime > lastUpdateTime) {
          getLogger().debug('Chain Risk Database: File modified, needs update', {
            filePath,
            fileModifiedTime,
            lastUpdateTime,
          })
          return true
        }
      }
    } catch (error) {
      getLogger().warn('Chain Risk Database: Failed to check file modification time', {
        error: error instanceof Error ? error.message : String(error),
        source: config.source,
      })
      // Fall back to time-based check
    }
  }

  return false
}

/**
 * Get risk database entry for an address
 *
 * @param address - Address to check
 * @param chain - Chain identifier
 * @param config - Chain risk database configuration
 * @returns Risk database entry or null if not found
 */
export async function getRiskDatabaseEntry(
  address: string,
  chain: Chain | string,
  config: ChainRiskDatabaseConfig
): Promise<RiskDatabaseEntry | null> {
  if (!config.enabled) {
    return null
  }

  // Check if database needs to be updated
  if (await shouldUpdateRiskDatabase(config)) {
    await loadRiskDatabase(config)
  }

  // Load database if not cached
  if (!riskDatabaseCache) {
    await loadRiskDatabase(config)
  }

  if (!riskDatabaseCache) {
    return null
  }

  const chainStr = typeof chain === 'string' ? chain : chain
  const chainEntries = riskDatabaseCache.entries[chainStr] || []
  const normalizedAddress = address.toLowerCase().trim()

  const entry = chainEntries.find((e) => e.address === normalizedAddress)

  if (entry) {
    getLogger().debug('Chain Risk Database: Found entry', {
      address: normalizedAddress,
      chain: chainStr,
      riskLevel: entry.riskLevel,
      block: entry.block,
    })
  }

  return entry || null
}

/**
 * Add or update risk database entry
 *
 * @param entry - Risk database entry to add or update
 * @param config - Chain risk database configuration
 */
export async function upsertRiskDatabaseEntry(
  entry: RiskDatabaseEntry,
  config: ChainRiskDatabaseConfig
): Promise<void> {
  if (!config.enabled || !config.source) {
    return
  }

  // Load database if not cached
  if (!riskDatabaseCache) {
    await loadRiskDatabase(config)
  }

  if (!riskDatabaseCache) {
    getLogger().warn('Chain Risk Database: Cannot upsert, database not loaded')
    return
  }

  const chainStr = entry.chain
  if (!riskDatabaseCache.entries[chainStr]) {
    riskDatabaseCache.entries[chainStr] = []
  }

  const existingIndex = riskDatabaseCache.entries[chainStr].findIndex(
    (e) => e.address === entry.address
  )

  if (existingIndex >= 0) {
    // Update existing entry
    riskDatabaseCache.entries[chainStr][existingIndex] = {
      ...entry,
      updatedAt: getCurrentTimestamp(),
    }
  } else {
    // Add new entry
    riskDatabaseCache.entries[chainStr].push({
      ...entry,
      updatedAt: getCurrentTimestamp(),
    })
  }

  riskDatabaseCache.updatedAt = getCurrentTimestamp()

  // Save to file if source is a file path
  if (!config.source.startsWith('http://') && !config.source.startsWith('https://')) {
    const filePath = config.source.startsWith('/')
      ? config.source
      : join(process.cwd(), config.source)
    await saveRiskDatabase(riskDatabaseCache, filePath)
  }

  getLogger().debug('Chain Risk Database: Upserted entry', {
    address: entry.address,
    chain: chainStr,
    riskLevel: entry.riskLevel,
  })
}

