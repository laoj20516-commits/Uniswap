import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { dirname } from 'path'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

import { getCurrentTimestamp, getCurrentUnixTimestamp } from '../services/time-helpers/index.js'

const LOCAL_POOLS_PATH = path.resolve(__dirname, '../web/localPools.json')

/**
 * Add V2 pairs for WORLDCHAIN based on existing V3 pools
 * V2 pairs use reserveUSD instead of totalValueLockedUSD
 * and reserve0/reserve1 instead of token0Supply/token1Supply
 */
function main() {
  console.log('Reading localPools.json...')
  const poolsContent = fs.readFileSync(LOCAL_POOLS_PATH, 'utf-8')
  const pools = JSON.parse(poolsContent)

  if (!Array.isArray(pools)) {
    console.error('Error: localPools.json is not an array')
    process.exit(1)
  }

  // Check if WORLDCHAIN V2 pairs already exist
  const existingV2Pairs = pools.filter(
    (p) => p.chain === 'WORLDCHAIN' && p.protocolVersion === 'V2'
  )

  if (existingV2Pairs.length > 0) {
    console.log(`Found ${existingV2Pairs.length} existing V2 pairs for WORLDCHAIN. Skipping.`)
    return
  }

  // Find existing V3 pools for WORLDCHAIN
  const worldchainV3Pools = pools.filter(
    (p) => p.chain === 'WORLDCHAIN' && p.protocolVersion === 'V3'
  )

  console.log(`Found ${worldchainV3Pools.length} V3 pools for WORLDCHAIN`)

  if (worldchainV3Pools.length === 0) {
    console.log('No V3 pools found for WORLDCHAIN. Cannot create V2 pairs.')
    return
  }

  // Generate V2 pairs based on V3 pools
  // Use different pool addresses (add 'v2' suffix to make them unique)
  const v2Pairs = worldchainV3Pools.map((v3Pool, index) => {
    // Generate a unique V2 pair address (use a different pattern)
    // For V2, we'll use a modified address format
    const baseAddress = v3Pool.id.toLowerCase()
    // Create a V2-specific address by modifying the last few characters
    const v2Address = baseAddress.slice(0, -2) + 'v2'

    // Extract values from V3 pool
    const tvlValue =
      typeof v3Pool.totalValueLockedUSD === 'object'
        ? v3Pool.totalValueLockedUSD.value
        : parseFloat(v3Pool.totalValueLockedUSD || '0')

    const volumeValue =
      typeof v3Pool.volumeUSD === 'object'
        ? v3Pool.volumeUSD.value
        : parseFloat(v3Pool.volumeUSD || '0')

    // For V2, use reserveUSD (same as TVL) and calculate reserves
    const reserveUSD = tvlValue
    const token0Supply = parseFloat(v3Pool.token0Supply || '0')
    const token1Supply = parseFloat(v3Pool.token1Supply || '0')

    // V2 pairs use reserve0 and reserve1 (same as token0Supply/token1Supply)
    const reserve0 = token0Supply.toString()
    const reserve1 = token1Supply.toString()

    return {
      id: v2Address,
      chain: 'WORLDCHAIN',
      chainId: 480,
      protocolVersion: 'V2',
      feeTier: '3000', // V2 typically uses 0.3% fee (3000 basis points)
      token0: {
        __typename: 'Token',
        id: v3Pool.token0.id,
        address: v3Pool.token0.address,
        chain: 'WORLDCHAIN',
        decimals: v3Pool.token0.decimals,
        name: v3Pool.token0.name,
        symbol: v3Pool.token0.symbol,
        standard: v3Pool.token0.standard,
      },
      token1: {
        __typename: 'Token',
        id: v3Pool.token1.id,
        address: v3Pool.token1.address,
        chain: 'WORLDCHAIN',
        decimals: v3Pool.token1.decimals,
        name: v3Pool.token1.name,
        symbol: v3Pool.token1.symbol,
        standard: v3Pool.token1.standard,
      },
      // V2-specific fields
      reserve0: reserve0,
      reserve1: reserve1,
      reserveUSD: reserveUSD.toString(),
      totalSupply: (parseFloat(reserve0) + parseFloat(reserve1)).toString(),
      // Also include token0Supply/token1Supply for compatibility
      token0Supply: reserve0,
      token1Supply: reserve1,
      totalLiquidity: reserveUSD.toString(),
      token0Price: v3Pool.token0Price || 0,
      token1Price: v3Pool.token1Price || 0,
      txCount: Math.floor((v3Pool.txCount || 0) * 0.8), // V2 typically has fewer transactions
      volumeUSD: {
        __typename: 'Amount',
        id: `${v2Address}_volumeUSD`,
        value: volumeValue * 0.7, // V2 typically has less volume
        currency: 'USD',
      },
      totalValueLockedUSD: {
        __typename: 'Amount',
        id: `${v2Address}_tvlUSD`,
        value: reserveUSD,
        currency: 'USD',
      },
      apr: v3Pool.apr ? (parseFloat(v3Pool.apr) * 0.9).toString() : '4.0', // Slightly lower APR for V2
      createdAt: v3Pool.createdAt || getCurrentUnixTimestamp() - 86400 * 30, // 30 days ago
      updatedAt: v3Pool.updatedAt || getCurrentUnixTimestamp(),
    }
  })

  console.log(`\nGenerated ${v2Pairs.length} V2 pairs for WORLDCHAIN:`)
  v2Pairs.forEach((pair, index) => {
    console.log(
      `  ${index + 1}. ${pair.token0.symbol}/${pair.token1.symbol} - ${pair.id} (TVL: $${pair.totalValueLockedUSD.value})`
    )
  })

  // Add V2 pairs to the pools array
  const updatedPools = [...pools, ...v2Pairs]

  // Create backup
  const backupPath = `${LOCAL_POOLS_PATH}.backup.${getCurrentTimestamp()}`
  fs.writeFileSync(backupPath, JSON.stringify(pools, null, 2), 'utf-8')
  console.log(`\nCreating backup: ${backupPath}`)

  // Write updated pools
  fs.writeFileSync(LOCAL_POOLS_PATH, JSON.stringify(updatedPools, null, 2), 'utf-8')

  console.log(`\n✅ Successfully added ${v2Pairs.length} V2 pairs for WORLDCHAIN`)
  console.log(`   Backup saved to: ${backupPath}`)
  console.log(`   Total pools in localPools.json: ${updatedPools.length}`)
}

try {
  main()
} catch (error) {
  console.error('Error:', error)
  process.exit(1)
}

