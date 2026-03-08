/**
 * Script to fetch real pool addresses from subgraph for SONEIUM and WORLDCHAIN
 * and update localPools.json with the correct addresses
 */

import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { dirname } from 'path'
import { ApolloClient, InMemoryCache, gql, createHttpLink } from '@apollo/client'
import { setContext } from '@apollo/client/link/context'
import { SUBGRAPH_URLS } from '../config/graphql.js'
import { getCurrentTimestamp } from '../services/time-helpers/index.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

const LOCAL_POOLS_PATH = path.resolve(__dirname, '../web/localPools.json')

// Get subgraph URLs from config
const SUBGRAPH_CONFIG = {
  SONEIUM: SUBGRAPH_URLS.soneium?.mainnet || process.env.SONEIUM_SUBGRAPH_URL || '',
  WORLDCHAIN: SUBGRAPH_URLS.worldchain?.mainnet || process.env.WORLDCHAIN_SUBGRAPH_URL || '',
}

// GraphQL query to get top pools
const GET_TOP_POOLS_QUERY = gql`
  query GetTopPools($first: Int!) {
    pools(
      first: $first
      orderBy: totalValueLockedUSD
      orderDirection: desc
      where: { totalValueLockedUSD_gt: "0" }
    ) {
      id
      token0 {
        id
        symbol
      }
      token1 {
        id
        symbol
      }
      feeTier
      totalValueLockedUSD
    }
  }
`

/**
 * Create Apollo Client for a chain
 */
function createClient(subgraphUrl) {
  if (!subgraphUrl) {
    return null
  }

  const httpLink = createHttpLink({
    uri: subgraphUrl,
    fetchOptions: {
      signal: AbortSignal.timeout(30000),
    },
  })

  const authLink = setContext((_, { headers }) => {
    const token = process.env.THEGRAPH_API_KEY
    return {
      headers: {
        ...headers,
        ...(token && { authorization: `Bearer ${token}` }),
      }
    }
  })

  return new ApolloClient({
    link: authLink.concat(httpLink),
    cache: new InMemoryCache(),
    defaultOptions: {
      query: {
        errorPolicy: 'all',
      },
    },
  })
}

/**
 * Fetch pools from subgraph
 */
async function fetchPoolsFromSubgraph(chain, subgraphUrl) {
  const client = createClient(subgraphUrl)
  if (!client) {
    console.log(`No subgraph URL configured for ${chain}`)
    return []
  }

  try {
    console.log(`Fetching pools from subgraph for ${chain}...`)
    const result = await client.query({
      query: GET_TOP_POOLS_QUERY,
      variables: { first: 100 },
      fetchPolicy: 'network-only',
    })

    const pools = result.data?.pools || []
    console.log(`Found ${pools.length} pools from subgraph for ${chain}`)
    return pools
  } catch (error) {
    console.error(`Error fetching pools from subgraph for ${chain}:`, error.message)
    return []
  }
}

/**
 * Find matching pools by token pair and fee tier
 */
function findMatchingPool(subgraphPools, token0Address, token1Address, feeTier) {
  const lowerToken0 = token0Address.toLowerCase()
  const lowerToken1 = token1Address.toLowerCase()

  return subgraphPools.find(pool => {
    const poolToken0 = pool.token0?.id?.split(':')[1]?.toLowerCase() || pool.token0?.id?.toLowerCase()
    const poolToken1 = pool.token1?.id?.split(':')[1]?.toLowerCase() || pool.token1?.id?.toLowerCase()
    const poolFeeTier = pool.feeTier?.toString()

    return (
      ((poolToken0 === lowerToken0 && poolToken1 === lowerToken1) ||
       (poolToken0 === lowerToken1 && poolToken1 === lowerToken0)) &&
      poolFeeTier === feeTier?.toString()
    )
  })
}

/**
 * Main function
 */
async function main() {
  console.log('Reading localPools.json...')
  const poolsContent = fs.readFileSync(LOCAL_POOLS_PATH, 'utf-8')
  const pools = JSON.parse(poolsContent)

  if (!Array.isArray(pools)) {
    console.error('Error: localPools.json is not an array')
    process.exit(1)
  }

  // Find pools with truncated or padded addresses
  const poolsToFix = pools.filter(p => {
    if (!p.id || typeof p.id !== 'string') {
      return false
    }
    // Check if address ends with many zeros (likely padded)
    const id = p.id.toLowerCase()
    return id.startsWith('0x') && (id.endsWith('000000000000000000000000000') || id.length !== 42)
  })

  console.log(`\nFound ${poolsToFix.length} pools that may need address fixes:`)
  poolsToFix.forEach(p => {
    console.log(`  - ${p.id} (${p.id.length} chars) - ${p.chain} (chainId: ${p.chainId}) - ${p.protocolVersion} - Fee: ${p.feeTier}`)
    console.log(`    Token0: ${p.token0?.symbol || p.token0?.address} | Token1: ${p.token1?.symbol || p.token1?.address}`)
  })

  if (poolsToFix.length === 0) {
    console.log('\nNo pools need fixing. Exiting.')
    return
  }

  // Group by chain
  const poolsByChain = {}
  poolsToFix.forEach(pool => {
    const chain = pool.chain
    if (!poolsByChain[chain]) {
      poolsByChain[chain] = []
    }
    poolsByChain[chain].push(pool)
  })

  // Fetch pools from subgraph for each chain
  const subgraphPoolsByChain = {}
  for (const [chain, chainPools] of Object.entries(poolsByChain)) {
    const subgraphUrl = SUBGRAPH_URLS[chain]
    if (subgraphUrl) {
      subgraphPoolsByChain[chain] = await fetchPoolsFromSubgraph(chain, subgraphUrl)
    } else {
      console.log(`\n⚠️  No subgraph URL configured for ${chain}`)
      console.log(`   Set ${chain}_SUBGRAPH_URL environment variable to fetch real addresses`)
      subgraphPoolsByChain[chain] = []
    }
  }

  // Update pools with real addresses
  let fixedCount = 0
  const updatedPools = pools.map(pool => {
    // Check if this pool needs fixing
    const needsFix = poolsToFix.some(p => p.id === pool.id)
    if (!needsFix) {
      return pool
    }

    const chain = pool.chain
    const subgraphPools = subgraphPoolsByChain[chain] || []

    if (subgraphPools.length === 0) {
      console.log(`\n⚠️  No subgraph data available for ${chain}, cannot fix pool: ${pool.id}`)
      return pool
    }

    // Try to find matching pool
    const token0Address = pool.token0?.address
    const token1Address = pool.token1?.address
    const feeTier = pool.feeTier

    if (!token0Address || !token1Address) {
      console.log(`\n⚠️  Missing token addresses for pool: ${pool.id}`)
      return pool
    }

    const matchingPool = findMatchingPool(subgraphPools, token0Address, token1Address, feeTier)

    if (matchingPool && matchingPool.id) {
      const realAddress = matchingPool.id.toLowerCase()
      if (realAddress.length === 42 && /^0x[a-f0-9]{40}$/.test(realAddress)) {
        console.log(`\n✅ Found real address for pool:`)
        console.log(`   Old: ${pool.id}`)
        console.log(`   New: ${realAddress}`)
        console.log(`   Chain: ${chain}, Fee: ${feeTier}, Pair: ${pool.token0?.symbol}/${pool.token1?.symbol}`)

        fixedCount++
        return {
          ...pool,
          id: realAddress,
          address: pool.address === pool.id ? realAddress : pool.address,
        }
      }
    } else {
      console.log(`\n⚠️  No matching pool found in subgraph for:`)
      console.log(`   Pool ID: ${pool.id}`)
      console.log(`   Chain: ${chain}, Fee: ${feeTier}, Pair: ${pool.token0?.symbol}/${pool.token1?.symbol}`)
    }

    return pool
  })

  if (fixedCount > 0) {
    // Create backup
    const backupPath = LOCAL_POOLS_PATH + '.backup.' + getCurrentTimestamp()
    console.log(`\nCreating backup: ${backupPath}`)
    fs.writeFileSync(backupPath, poolsContent, 'utf-8')

    // Write updated pools
    console.log(`\nWriting updated pools to ${LOCAL_POOLS_PATH}...`)
    fs.writeFileSync(LOCAL_POOLS_PATH, JSON.stringify(updatedPools, null, 2), 'utf-8')

    console.log(`\n✅ Successfully updated ${fixedCount} pool addresses with real addresses from subgraph`)
    console.log(`   Backup saved to: ${backupPath}`)
  } else {
    console.log(`\n⚠️  No pools were updated. Possible reasons:`)
    console.log(`   1. No subgraph URLs configured (set SONEIUM_SUBGRAPH_URL, WORLDCHAIN_SUBGRAPH_URL)`)
    console.log(`   2. No matching pools found in subgraph`)
    console.log(`   3. Subgraph query failed`)
    console.log(`\n   You can manually update addresses in localPools.json if you know the real addresses.`)
  }
}

main().catch(console.error)

