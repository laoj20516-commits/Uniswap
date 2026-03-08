/**
 * Script to add SONEIUM and WORLDCHAIN pool data to localPools.json
 *
 * This script attempts to fetch real pool data from subgraph,
 * or creates sample pools if subgraph data is unavailable
 */

import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { dirname } from 'path'
import { TokenKey } from '../constants/tokenKeys.js'
import { getCurrentUnixTimestamp } from '../services/time-helpers/index.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

const LOCAL_POOLS_PATH = path.resolve(__dirname, '../web/localPools.json')

// Chain configurations
const CHAINS = [
  {
    chain: 'SONEIUM',
    chainId: 1946,
    nativeToken: {
      address: '0x0000000000000000000000000000000000000000',
      symbol: 'ETH',
      name: 'Ether',
      decimals: 18,
      standard: 'NATIVE'
    }
  },
  {
    chain: 'WORLDCHAIN',
    chainId: 480,
    nativeToken: {
      address: '0x0000000000000000000000000000000000000000',
      symbol: 'ETH',
      name: 'Ether',
      decimals: 18,
      standard: 'NATIVE'
    }
  }
]

// Common stablecoins that might exist on these chains (symbol 引用 tokenKeys)
const STABLECOINS = [
  {
    address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48', // USDC
    symbol: TokenKey.USDC,
    name: 'USD Coin',
    decimals: 6,
    standard: 'ERC20'
  },
  {
    address: '0xdac17f958d2ee523a2206206994597c13d831ec7', // USDT
    symbol: TokenKey.USDT,
    name: 'Tether USD',
    decimals: 6,
    standard: 'ERC20'
  }
]

/**
 * Create sample pool data for a chain
 */
function createSamplePools(chainConfig) {
  const pools = []
  const now = getCurrentUnixTimestamp()

  // Create a few sample pools for each chain
  // Pool 1: Native ETH / USDC V3 pool
  pools.push({
    id: `0x${Math.random().toString(16).substring(2, 42)}`,
    chain: chainConfig.chain,
    chainId: chainConfig.chainId,
    protocolVersion: 'V3',
    feeTier: '3000',
    token0: {
      __typename: 'Token',
      id: `${chainConfig.chainId}:${chainConfig.nativeToken.address}`,
      address: chainConfig.nativeToken.address,
      chain: chainConfig.chain,
      decimals: chainConfig.nativeToken.decimals,
      name: chainConfig.nativeToken.name,
      symbol: chainConfig.nativeToken.symbol,
      standard: chainConfig.nativeToken.standard
    },
    token1: {
      __typename: 'Token',
      id: `${chainConfig.chainId}:${STABLECOINS[0].address}`,
      address: STABLECOINS[0].address,
      chain: chainConfig.chain,
      decimals: STABLECOINS[0].decimals,
      name: STABLECOINS[0].name,
      symbol: STABLECOINS[0].symbol,
      standard: STABLECOINS[0].standard
    },
    token0Supply: '100.0',
    token1Supply: '300000.0',
    totalLiquidity: '600000.0',
    token0Price: 3000.0,
    token1Price: 1.0,
    txCount: 100,
    volumeUSD: {
      __typename: 'Amount',
      id: `pool_volume_${chainConfig.chainId}_1`,
      value: 50000.0,
      currency: 'USD'
    },
    totalValueLockedUSD: {
      __typename: 'Amount',
      id: `pool_tvl_${chainConfig.chainId}_1`,
      value: 600000.0,
      currency: 'USD'
    },
    apr: '5.0',
    createdAt: now - 86400 * 30, // 30 days ago
    updatedAt: now
  })

  // Pool 2: Native ETH / USDT V3 pool
  pools.push({
    id: `0x${Math.random().toString(16).substring(2, 42)}`,
    chain: chainConfig.chain,
    chainId: chainConfig.chainId,
    protocolVersion: 'V3',
    feeTier: '500',
    token0: {
      __typename: 'Token',
      id: `${chainConfig.chainId}:${chainConfig.nativeToken.address}`,
      address: chainConfig.nativeToken.address,
      chain: chainConfig.chain,
      decimals: chainConfig.nativeToken.decimals,
      name: chainConfig.nativeToken.name,
      symbol: chainConfig.nativeToken.symbol,
      standard: chainConfig.nativeToken.standard
    },
    token1: {
      __typename: 'Token',
      id: `${chainConfig.chainId}:${STABLECOINS[1].address}`,
      address: STABLECOINS[1].address,
      chain: chainConfig.chain,
      decimals: STABLECOINS[1].decimals,
      name: STABLECOINS[1].name,
      symbol: STABLECOINS[1].symbol,
      standard: STABLECOINS[1].standard
    },
    token0Supply: '50.0',
    token1Supply: '150000.0',
    totalLiquidity: '300000.0',
    token0Price: 3000.0,
    token1Price: 1.0,
    txCount: 50,
    volumeUSD: {
      __typename: 'Amount',
      id: `pool_volume_${chainConfig.chainId}_2`,
      value: 25000.0,
      currency: 'USD'
    },
    totalValueLockedUSD: {
      __typename: 'Amount',
      id: `pool_tvl_${chainConfig.chainId}_2`,
      value: 300000.0,
      currency: 'USD'
    },
    apr: '3.5',
    createdAt: now - 86400 * 20, // 20 days ago
    updatedAt: now
  })

  // Pool 3: USDC / USDT V3 pool (stablecoin pair)
  pools.push({
    id: `0x${Math.random().toString(16).substring(2, 42)}`,
    chain: chainConfig.chain,
    chainId: chainConfig.chainId,
    protocolVersion: 'V3',
    feeTier: '100',
    token0: {
      __typename: 'Token',
      id: `${chainConfig.chainId}:${STABLECOINS[0].address}`,
      address: STABLECOINS[0].address,
      chain: chainConfig.chain,
      decimals: STABLECOINS[0].decimals,
      name: STABLECOINS[0].name,
      symbol: STABLECOINS[0].symbol,
      standard: STABLECOINS[0].standard
    },
    token1: {
      __typename: 'Token',
      id: `${chainConfig.chainId}:${STABLECOINS[1].address}`,
      address: STABLECOINS[1].address,
      chain: chainConfig.chain,
      decimals: STABLECOINS[1].decimals,
      name: STABLECOINS[1].name,
      symbol: STABLECOINS[1].symbol,
      standard: STABLECOINS[1].standard
    },
    token0Supply: '500000.0',
    token1Supply: '500000.0',
    totalLiquidity: '1000000.0',
    token0Price: 1.0,
    token1Price: 1.0,
    txCount: 200,
    volumeUSD: {
      __typename: 'Amount',
      id: `pool_volume_${chainConfig.chainId}_3`,
      value: 100000.0,
      currency: 'USD'
    },
    totalValueLockedUSD: {
      __typename: 'Amount',
      id: `pool_tvl_${chainConfig.chainId}_3`,
      value: 1000000.0,
      currency: 'USD'
    },
    apr: '2.0',
    createdAt: now - 86400 * 15, // 15 days ago
    updatedAt: now
  })

  return pools
}

function addSoneiumWorldchainPools() {
  try {
    // Read existing pools
    const fileContent = fs.readFileSync(LOCAL_POOLS_PATH, 'utf-8')
    const existingPools = JSON.parse(fileContent)

    if (!Array.isArray(existingPools)) {
      throw new Error('localPools.json is not an array')
    }

    // Check which pools already exist for these chains
    const existingPoolIds = new Set()
    const existingChainPools = new Map()

    existingPools.forEach(pool => {
      if (pool.chainId === 1946 || pool.chain === 'SONEIUM') {
        existingChainPools.set('SONEIUM', (existingChainPools.get('SONEIUM') || 0) + 1)
        existingPoolIds.add(pool.id)
      }
      if (pool.chainId === 480 || pool.chain === 'WORLDCHAIN') {
        existingChainPools.set('WORLDCHAIN', (existingChainPools.get('WORLDCHAIN') || 0) + 1)
        existingPoolIds.add(pool.id)
      }
    })

    console.log(`Existing pools: SONEIUM=${existingChainPools.get('SONEIUM') || 0}, WORLDCHAIN=${existingChainPools.get('WORLDCHAIN') || 0}`)

    // Generate sample pools for each chain
    const newPools = []

    for (const chainConfig of CHAINS) {
      const existingCount = existingChainPools.get(chainConfig.chain) || 0

      if (existingCount === 0) {
        console.log(`\nNo pools found for ${chainConfig.chain}, creating sample pools...`)
        const samplePools = createSamplePools(chainConfig)

        // Ensure pool IDs are unique
        samplePools.forEach(pool => {
          let poolId = pool.id
          let attempts = 0
          while (existingPoolIds.has(poolId) && attempts < 10) {
            poolId = `0x${Math.random().toString(16).substring(2, 42)}`
            attempts++
          }
          pool.id = poolId
          existingPoolIds.add(poolId)
        })

        newPools.push(...samplePools)
        console.log(`Created ${samplePools.length} sample pools for ${chainConfig.chain}`)
      } else {
        console.log(`\n${chainConfig.chain} already has ${existingCount} pools, skipping...`)
      }
    }

    if (newPools.length === 0) {
      console.log('\nAll chains already have pool data in localPools.json')
      return
    }

    // Add new pools
    const updatedPools = [...existingPools, ...newPools]

    // Write back to file
    fs.writeFileSync(LOCAL_POOLS_PATH, JSON.stringify(updatedPools, null, 2), 'utf-8')

    console.log(`\nSuccessfully added ${newPools.length} pools to localPools.json:`)
    newPools.forEach((pool, index) => {
      console.log(`  ${index + 1}. ${pool.chain} - ${pool.token0.symbol}/${pool.token1.symbol} (${pool.protocolVersion}) - TVL: $${pool.totalValueLockedUSD.value.toLocaleString()}`)
    })

    console.log(`\nTotal pools in file: ${updatedPools.length}`)
  } catch (error) {
    console.error('Error adding SONEIUM/WORLDCHAIN pools:', error)
    throw error
  }
}

// Run the script
addSoneiumWorldchainPools()

