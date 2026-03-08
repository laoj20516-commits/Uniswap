/**
 * Script to add volume30d field to existing localPools.json
 *
 * This script reads localPools.json and adds volume30d field to each pool
 * by calculating it from volumeUSD (24h volume * 30).
 *
 * Usage:
 *   tsx server/src/scripts/addVolume30dToLocalPools.ts
 */

import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { dirname } from 'path'
import logger from '../utils/logger.js'

// Get __dirname equivalent for ES modules
const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

// File paths
const WEB_DATA_DIR = path.resolve(__dirname, '../web')
const LOCAL_POOLS_PATH = path.join(WEB_DATA_DIR, 'localPools.json')
const BACKUP_PATH = path.join(WEB_DATA_DIR, 'localPools.json.backup')

/**
 * Extract numeric value from various formats
 */
function extractNumericValue(value: any): number {
  if (typeof value === 'number') {
    return isFinite(value) ? value : 0
  }
  if (typeof value === 'string') {
    const parsed = parseFloat(value)
    return isFinite(parsed) ? parsed : 0
  }
  if (value && typeof value === 'object' && 'value' in value) {
    return extractNumericValue(value.value)
  }
  return 0
}

/**
 * Add volume30d field to pools
 */
async function addVolume30dToLocalPools(): Promise<void> {
  try {
    logger.info('Reading localPools.json...')

    if (!fs.existsSync(LOCAL_POOLS_PATH)) {
      logger.error(`File not found: ${LOCAL_POOLS_PATH}`)
      process.exit(1)
    }

    // Read existing data
    const dataContent = fs.readFileSync(LOCAL_POOLS_PATH, 'utf-8')
    const pools = JSON.parse(dataContent) as any[]

    logger.info(`Found ${pools.length} pools`)

    // Create backup
    logger.info(`Creating backup: ${BACKUP_PATH}`)
    fs.writeFileSync(BACKUP_PATH, dataContent, 'utf-8')

    // Process pools
    let updatedCount = 0
    let skippedCount = 0

    for (const pool of pools) {
      // Skip if volume30d already exists
      if (pool.volume30d) {
        skippedCount++
        continue
      }

      // Calculate volume30d from volumeUSD
      const volume24h = extractNumericValue(pool.volumeUSD)

      if (volume24h > 0) {
        const volume30d = volume24h * 30
        const poolId = pool.id || 'unknown'

        pool.volume30d = {
          __typename: 'Amount',
          id: `${poolId}_volume30d`,
          value: volume30d,
          currency: 'USD',
        }
        updatedCount++
      } else {
        // If volume24h is 0 or missing, don't add volume30d (will be undefined)
        skippedCount++
      }
    }

    // Save updated data
    logger.info(`Saving updated data...`)
    logger.info(`Updated: ${updatedCount} pools`)
    logger.info(`Skipped: ${skippedCount} pools (already have volume30d or volume24h is 0)`)

    fs.writeFileSync(LOCAL_POOLS_PATH, JSON.stringify(pools, null, 2), 'utf-8')

    logger.info(`✅ Successfully updated localPools.json`)
    logger.info(`📁 Backup saved to: ${BACKUP_PATH}`)
  } catch (error) {
    logger.error(`Error: ${error instanceof Error ? error.message : String(error)}`)
    process.exit(1)
  }
}

// Run the script
addVolume30dToLocalPools()
  .then(() => {
    process.exit(0)
  })
  .catch((error) => {
    logger.error(`Script failed: ${error instanceof Error ? error.message : String(error)}`)
    process.exit(1)
  })

