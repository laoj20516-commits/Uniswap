/**
 * Script to add missing token TVL data to localTokens.json
 *
 * This script extracts TVL data from localPools.json for tokens that are missing
 * TVL data in localTokens.json, then updates the local data source
 */

import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { dirname } from 'path'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

const LOCAL_TOKENS_PATH = path.resolve(__dirname, '../web/localTokens.json')
const LOCAL_POOLS_PATH = path.resolve(__dirname, '../web/localPools.json')

// Tokens that need TVL data (from logs - ARBITRUM chainId: 42161)
const MISSING_TVL_TOKENS = [
  {
    chain: 'ARBITRUM',
    chainId: 42161,
    address: '0xda10009cbd5d07dd0cecc66161fc93d7c9000da1',
  },
  {
    chain: 'ARBITRUM',
    chainId: 42161,
    address: '0xe4164a07941c1ab087563726bfb4686c997aef59',
  },
  {
    chain: 'ARBITRUM',
    chainId: 42161,
    address: '0x454f676d44df315eef9b5425178d5a8b524cea03',
  },
  {
    chain: 'ARBITRUM',
    chainId: 42161,
    address: '0xb1c3960aeeaf4c255a877da04b06487bba698386',
  },
  {
    chain: 'ARBITRUM',
    chainId: 42161,
    address: '0x330bd769382cfc6d50175903434ccc8d206dcae5',
  },
  {
    chain: 'ARBITRUM',
    chainId: 42161,
    address: '0x87b40e0cc30755ecb93ac1eb07a3636c9fa18149',
  },
  {
    chain: 'ARBITRUM',
    chainId: 42161,
    address: '0xe0a87be0e45e5790d602f7f8ebd6d15a40083de7',
  },
  {
    chain: 'ARBITRUM',
    chainId: 42161,
    address: '0x527e8d368298dea5a53be257e5300f4dbafb7a97',
  },
  {
    chain: 'ARBITRUM',
    chainId: 42161,
    address: '0xcb8b5cd20bdcaea9a010ac1f8d835824f5c87a04',
  },
  {
    chain: 'ARBITRUM',
    chainId: 42161,
    address: '0xb139400e664144908bf5c9f7a757dc2993ecb139',
  },
  {
    chain: 'ARBITRUM',
    chainId: 42161,
    address: '0x30a538effd91acefb1b12ce9bc0074ed18c9dfc9',
  },
  {
    chain: 'ARBITRUM',
    chainId: 42161,
    address: '0x8b37a40f2cc327b8e814dd3e1d5feccfa122178e',
  },
  {
    chain: 'ARBITRUM',
    chainId: 42161,
    address: '0xf929de51d91c77e42f5090069e0ad7a09e513c73',
  },
  {
    chain: 'ARBITRUM',
    chainId: 42161,
    address: '0x2f2115399cf9fcd1f347d71bd764f5e3e1737bd9',
  },
]

/**
 * Extract TVL from local pools data
 * Aggregates TVL from all pools containing this token
 */
function extractTVLFromPools(chainId, tokenAddress) {
  try {
    const poolsContent = fs.readFileSync(LOCAL_POOLS_PATH, 'utf-8')
    const pools = JSON.parse(poolsContent)

    if (!Array.isArray(pools)) {
      return null
    }

    const lowerAddress = tokenAddress.toLowerCase()
    let totalTVL = 0
    let poolCount = 0
    let tokenInfo = null

    // Find all pools containing this token and aggregate TVL
    for (const pool of pools) {
      const poolChainId = pool.chainId
      if (poolChainId !== chainId) continue

      const token0Address = pool.token0?.address?.toLowerCase()
      const token1Address = pool.token1?.address?.toLowerCase()

      // Check if token is token0 or token1
      if (token0Address === lowerAddress || token1Address === lowerAddress) {
        // Extract TVL from pool
        const poolTVL = pool.totalValueLockedUSD?.value || pool.totalValueLockedUSD || pool.tvl || 0
        const tvlValue = typeof poolTVL === 'string' ? parseFloat(poolTVL) : poolTVL

        if (!isNaN(tvlValue) && isFinite(tvlValue) && tvlValue > 0) {
          // Add half of pool TVL (assuming 50/50 split, or proportional to token supply)
          // For more accuracy, we could calculate based on token supply ratio
          totalTVL += tvlValue / 2 // Simplified: assume equal value for both tokens
          poolCount++

          // Capture token info from pool
          if (!tokenInfo) {
            tokenInfo = token0Address === lowerAddress ? pool.token0 : pool.token1
          }
        }
      }
    }

    if (totalTVL > 0 && poolCount > 0) {
      return {
        tvl: totalTVL,
        poolCount,
        symbol: tokenInfo?.symbol,
        name: tokenInfo?.name,
        decimals: typeof tokenInfo?.decimals === 'string' ? parseInt(tokenInfo.decimals, 10) : (tokenInfo?.decimals || 18),
        source: 'pool_aggregated'
      }
    }

    return null
  } catch (error) {
    console.error(`Error extracting TVL from pools for ${chainId}:${tokenAddress}:`, error.message)
    return null
  }
}

/**
 * Update token in localTokens.json with TVL data
 */
function updateTokenTVL(localTokens, chainId, address, tvlData) {
  const lowerAddress = address.toLowerCase()
  let updated = false

  for (let i = 0; i < localTokens.length; i++) {
    const token = localTokens[i]
    const tokenChainId = token.chainId || (token.chain ? getChainIdFromChain(token.chain) : null)
    const tokenAddress = token.address?.toLowerCase()

    // Match by chainId and address
    if (tokenChainId === chainId && tokenAddress === lowerAddress) {
      // Update TVL data
      if (!token.market) {
        token.market = {}
      }
      if (!token.market.totalValueLocked) {
        token.market.totalValueLocked = {
          __typename: 'Amount',
          id: `${chainId}:${lowerAddress}:tvl`,
          value: tvlData.tvl,
          currency: 'USD',
        }
      } else {
        token.market.totalValueLocked.value = tvlData.tvl
      }

      // Also update root level TVL for backward compatibility
      token.totalValueLockedUSD = tvlData.tvl

      // Update symbol/name/decimals if missing
      if (tvlData.symbol && !token.symbol) {
        token.symbol = tvlData.symbol
      }
      if (tvlData.name && !token.name) {
        token.name = tvlData.name
      }
      if (tvlData.decimals !== undefined && !token.decimals) {
        token.decimals = tvlData.decimals
      }

      updated = true
      console.log(`  ✓ Updated ${token.symbol || address} (${chainId}:${address}) with TVL: $${tvlData.tvl.toFixed(2)} (from ${tvlData.poolCount} pools)`)
      break
    }

    // Also check tokenId format: "chainId:address"
    if (token.id && typeof token.id === 'string') {
      const [idChainId, idAddress] = token.id.split(':')
      if (idChainId && idAddress) {
        const parsedChainId = parseInt(idChainId, 10)
        if (parsedChainId === chainId && idAddress.toLowerCase() === lowerAddress) {
          // Update TVL data
          if (!token.market) {
            token.market = {}
          }
          if (!token.market.totalValueLocked) {
            token.market.totalValueLocked = {
              __typename: 'Amount',
              id: `${chainId}:${lowerAddress}:tvl`,
              value: tvlData.tvl,
              currency: 'USD',
            }
          } else {
            token.market.totalValueLocked.value = tvlData.tvl
          }

          token.totalValueLockedUSD = tvlData.tvl

          if (tvlData.symbol && !token.symbol) {
            token.symbol = tvlData.symbol
          }
          if (tvlData.name && !token.name) {
            token.name = tvlData.name
          }
          if (tvlData.decimals !== undefined && !token.decimals) {
            token.decimals = tvlData.decimals
          }

          updated = true
          console.log(`  ✓ Updated ${token.symbol || address} (${chainId}:${address}) with TVL: $${tvlData.tvl.toFixed(2)} (from ${tvlData.poolCount} pools)`)
          break
        }
      }
    }
  }

  return updated
}

/**
 * Add new token if it doesn't exist
 */
function addNewToken(localTokens, chain, chainId, address, tvlData) {
  const lowerAddress = address.toLowerCase()
  const tokenId = `${chainId}:${lowerAddress}`

  const newToken = {
    chainId,
    chain,
    address: lowerAddress,
    id: tokenId,
    symbol: tvlData.symbol || 'UNKNOWN',
    name: tvlData.name || 'Unknown Token',
    decimals: tvlData.decimals || 18,
    standard: 'ERC20',
    totalValueLockedUSD: tvlData.tvl,
    market: {
      id: `${tokenId}:market`,
      totalValueLocked: {
        __typename: 'Amount',
        id: `${tokenId}:tvl`,
        value: tvlData.tvl,
        currency: 'USD',
      },
      __typename: 'TokenMarket',
      token: {
        __typename: 'Token',
        id: tokenId,
        address: lowerAddress,
        chain,
        decimals: tvlData.decimals || 18,
        name: tvlData.name || 'Unknown Token',
        symbol: tvlData.symbol || 'UNKNOWN',
        standard: 'ERC20',
      },
    },
  }

  localTokens.push(newToken)
  console.log(`  ✓ Added new token ${tvlData.symbol || address} (${chainId}:${address}) with TVL: $${tvlData.tvl.toFixed(2)} (from ${tvlData.poolCount} pools)`)
}

/**
 * Get chainId from chain name (simple mapping)
 */
function getChainIdFromChain(chain) {
  const mapping = {
    OPTIMISM: 10,
    ETHEREUM: 1,
    POLYGON: 137,
    ARBITRUM: 42161,
    BASE: 8453,
    BNB: 56,
    AVALANCHE: 43114,
    CELO: 42220,
    BLAST: 81457,
    ZORA: 7777777,
    ZKSYNC: 324,
    UNICHAIN: 130,
    SONEIUM: 1946,
    WORLDCHAIN: 480,
  }
  return mapping[chain] || null
}

/**
 * Main function to add missing token TVL
 */
async function addMissingTokenTVL() {
  try {
    // Read existing tokens
    const fileContent = fs.readFileSync(LOCAL_TOKENS_PATH, 'utf-8')
    const localTokens = JSON.parse(fileContent)

    if (!Array.isArray(localTokens)) {
      throw new Error('localTokens.json is not an array')
    }

    console.log(`Loaded ${localTokens.length} tokens from localTokens.json`)
    console.log(`\nExtracting TVL for ${MISSING_TVL_TOKENS.length} tokens from pools...\n`)

    let updatedCount = 0
    let addedCount = 0
    let failedCount = 0

    for (const tokenInfo of MISSING_TVL_TOKENS) {
      const { chain, chainId, address } = tokenInfo
      console.log(`Extracting TVL for ${chain} (${chainId}):${address}...`)

      // Extract TVL from local pools data
      const tvlData = extractTVLFromPools(chainId, address)

      if (tvlData && tvlData.tvl) {
        // Try to update existing token
        const updated = updateTokenTVL(localTokens, chainId, address, tvlData)

        if (updated) {
          updatedCount++
        } else {
          // Token doesn't exist, add it
          addNewToken(localTokens, chain, chainId, address, tvlData)
          addedCount++
        }
      } else {
        console.log(`  ✗ Failed to extract TVL for ${address} (not found in pools or no valid TVL)`)
        failedCount++
      }
    }

    // Write back to file
    fs.writeFileSync(LOCAL_TOKENS_PATH, JSON.stringify(localTokens, null, 2), 'utf-8')

    console.log(`\n✅ Successfully updated localTokens.json:`)
    console.log(`  - Updated: ${updatedCount} tokens`)
    console.log(`  - Added: ${addedCount} tokens`)
    console.log(`  - Failed: ${failedCount} tokens`)
    console.log(`  - Total tokens in file: ${localTokens.length}`)
  } catch (error) {
    console.error('Error adding missing token TVL:', error)
    throw error
  }
}

// Run the script
addMissingTokenTVL()

