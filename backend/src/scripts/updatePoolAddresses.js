/**
 * Script to manually update pool addresses in localPools.json
 *
 * Usage:
 *   node server/src/scripts/updatePoolAddresses.js
 *
 * This script allows you to specify real pool addresses to replace
 * truncated or padded addresses in localPools.json
 */

import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { dirname } from 'path'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

import { getCurrentTimestamp } from '../services/time-helpers/index.js'

const LOCAL_POOLS_PATH = path.resolve(__dirname, '../web/localPools.json')

/**
 * Address mapping: old address -> new real address
 * Add your real pool addresses here
 */
const ADDRESS_MAPPINGS = {
  // SONEIUM pools
  '0xe13b9eaccb78d000000000000000000000000000': null, // ETH/USDC 3000 - Replace with real address
  '0x27ab5d3bd83e2000000000000000000000000000': null, // ETH/USDT 500 - Replace with real address
  '0x14b11da4437ae000000000000000000000000000': null, // USDC/USDT 100 - Replace with real address

  // WORLDCHAIN pools
  '0xa06e5d26e8086000000000000000000000000000': null, // ETH/USDC 3000 - Replace with real address
  '0x0253196d18075000000000000000000000000000': null, // ETH/USDT 500 - Replace with real address
  '0xef7ce49a83e39000000000000000000000000000': null, // USDC/USDT 100 - Replace with real address
}

/**
 * Validate Ethereum address format
 */
function isValidAddress(address) {
  if (!address || typeof address !== 'string') {
    return false
  }
  const trimmed = address.trim().toLowerCase()
  return /^0x[a-f0-9]{40}$/.test(trimmed)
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

  // Find pools that need address updates
  const poolsToUpdate = []
  pools.forEach((pool, index) => {
    if (!pool.id || typeof pool.id !== 'string') {
      return
    }

    const poolId = pool.id.toLowerCase()
    const mapping = ADDRESS_MAPPINGS[poolId]

    if (mapping !== undefined) {
      if (mapping === null) {
        console.log(`\n⚠️  Pool at index ${index} needs address mapping:`)
        console.log(`   Current ID: ${pool.id}`)
        console.log(`   Chain: ${pool.chain} (chainId: ${pool.chainId})`)
        console.log(`   Protocol: ${pool.protocolVersion}, Fee: ${pool.feeTier}`)
        console.log(`   Pair: ${pool.token0?.symbol || '?'}/${pool.token1?.symbol || '?'}`)
        console.log(`   → Add real address to ADDRESS_MAPPINGS in updatePoolAddresses.js`)
        poolsToUpdate.push({ pool, index, newAddress: null })
      } else if (isValidAddress(mapping)) {
        poolsToUpdate.push({ pool, index, newAddress: mapping })
      } else {
        console.error(`\n❌ Invalid address mapping for ${pool.id}: ${mapping}`)
        console.error(`   Address must be 42 characters (0x + 40 hex characters)`)
      }
    }
  })

  if (poolsToUpdate.length === 0) {
    console.log('\nNo pools found that match ADDRESS_MAPPINGS.')
    console.log('Add address mappings to ADDRESS_MAPPINGS in updatePoolAddresses.js')
    return
  }

  // Check if all mappings are provided
  const missingMappings = poolsToUpdate.filter(p => p.newAddress === null)
  if (missingMappings.length > 0) {
    console.log(`\n⚠️  ${missingMappings.length} pools need address mappings:`)
    missingMappings.forEach(({ pool }) => {
      console.log(`   - ${pool.id} (${pool.chain}, ${pool.protocolVersion}, Fee: ${pool.feeTier})`)
    })
    console.log('\nPlease add real addresses to ADDRESS_MAPPINGS in updatePoolAddresses.js')
    console.log('Then run this script again.')
    return
  }

  // Update pools with real addresses
  console.log(`\nUpdating ${poolsToUpdate.length} pools with real addresses...`)
  const updatedPools = pools.map((pool, index) => {
    const update = poolsToUpdate.find(u => u.index === index)
    if (update && update.newAddress) {
      console.log(`\n✅ Updating pool:`)
      console.log(`   Old ID: ${pool.id}`)
      console.log(`   New ID: ${update.newAddress}`)
      console.log(`   Chain: ${pool.chain}, Protocol: ${pool.protocolVersion}, Fee: ${pool.feeTier}`)
      console.log(`   Pair: ${pool.token0?.symbol}/${pool.token1?.symbol}`)

      return {
        ...pool,
        id: update.newAddress,
        // Also update address field if it exists and matches the old id
        address: pool.address && pool.address.toLowerCase() === pool.id.toLowerCase()
          ? update.newAddress
          : pool.address,
      }
    }
    return pool
  })

  // Create backup
  const backupPath = LOCAL_POOLS_PATH + '.backup.' + getCurrentTimestamp()
  console.log(`\nCreating backup: ${backupPath}`)
  fs.writeFileSync(backupPath, poolsContent, 'utf-8')

  // Write updated pools
  console.log(`\nWriting updated pools to ${LOCAL_POOLS_PATH}...`)
  fs.writeFileSync(LOCAL_POOLS_PATH, JSON.stringify(updatedPools, null, 2), 'utf-8')

  console.log(`\n✅ Successfully updated ${poolsToUpdate.length} pool addresses`)
  console.log(`   Backup saved to: ${backupPath}`)
}

if (import.meta.url === `file://${process.argv[1]}` || import.meta.url.endsWith(process.argv[1])) {
  main().catch(console.error)
}

