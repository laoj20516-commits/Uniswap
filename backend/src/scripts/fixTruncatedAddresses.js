/**
 * Script to fix truncated pool addresses in localPools.json
 *
 * This script identifies and fixes pools with truncated addresses (less than 42 characters)
 * by padding them with zeros to create valid Ethereum addresses.
 */

import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { dirname } from 'path'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

import { getCurrentTimestamp } from '../services/time-helpers/index.js'

const LOCAL_POOLS_PATH = path.resolve(__dirname, '../web/localPools.json')

function fixTruncatedAddress(address) {
  if (!address || typeof address !== 'string') {
    return null
  }

  const trimmed = address.trim().toLowerCase()

  // If already valid (42 chars: 0x + 40 hex), return as-is
  if (/^0x[a-f0-9]{40}$/.test(trimmed)) {
    return trimmed
  }

  // If it starts with 0x but is shorter, try to pad it with zeros
  if (trimmed.startsWith('0x') && trimmed.length > 2 && trimmed.length < 42) {
    const hexPart = trimmed.slice(2)
    // Only pad if it's valid hex and has at least 8 characters (reasonable minimum)
    if (/^[a-f0-9]+$/.test(hexPart) && hexPart.length >= 8) {
      const padded = '0x' + hexPart.padEnd(40, '0')
      if (/^0x[a-f0-9]{40}$/.test(padded)) {
        return padded
      }
    }
  }

  return null
}

function main() {
  console.log('Reading localPools.json...')
  const poolsContent = fs.readFileSync(LOCAL_POOLS_PATH, 'utf-8')
  const pools = JSON.parse(poolsContent)

  if (!Array.isArray(pools)) {
    console.error('Error: localPools.json is not an array')
    process.exit(1)
  }

  console.log(`Found ${pools.length} pools`)

  // Find truncated addresses
  const truncatedPools = pools.filter(p => {
    if (!p.id || typeof p.id !== 'string') {
      return false
    }
    return p.id.startsWith('0x') && p.id.length < 42
  })

  console.log(`\nFound ${truncatedPools.length} pools with truncated addresses:`)
  truncatedPools.forEach(p => {
    console.log(`  - ${p.id} (${p.id.length} chars) - ${p.chain} (chainId: ${p.chainId}) - ${p.protocolVersion}`)
  })

  if (truncatedPools.length === 0) {
    console.log('\nNo truncated addresses found. Exiting.')
    return
  }

  // Fix truncated addresses
  let fixedCount = 0
  const fixedPools = pools.map(pool => {
    if (!pool.id || typeof pool.id !== 'string') {
      return pool
    }

    if (pool.id.startsWith('0x') && pool.id.length < 42) {
      const fixed = fixTruncatedAddress(pool.id)
      if (fixed) {
        console.log(`Fixing: ${pool.id} -> ${fixed} (${pool.chain}, ${pool.protocolVersion})`)
        fixedCount++
        return {
          ...pool,
          id: fixed,
          // Also update address field if it exists and is the same
          address: pool.address === pool.id ? fixed : pool.address,
        }
      } else {
        console.warn(`Warning: Could not fix truncated address: ${pool.id} (${pool.chain}, ${pool.protocolVersion})`)
      }
    }

    return pool
  })

  if (fixedCount > 0) {
    // Create backup
    const backupPath = LOCAL_POOLS_PATH + '.backup.' + getCurrentTimestamp()
    console.log(`\nCreating backup: ${backupPath}`)
    fs.writeFileSync(backupPath, poolsContent, 'utf-8')

    // Write fixed pools
    console.log(`\nWriting fixed pools to ${LOCAL_POOLS_PATH}...`)
    fs.writeFileSync(LOCAL_POOLS_PATH, JSON.stringify(fixedPools, null, 2), 'utf-8')

    console.log(`\n✅ Successfully fixed ${fixedCount} truncated addresses`)
    console.log(`   Backup saved to: ${backupPath}`)
  } else {
    console.log('\n⚠️  No addresses could be automatically fixed')
  }
}

// Run if executed directly
main()

export { fixTruncatedAddress }

