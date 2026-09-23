/**
 * Script to update stablecoin TVL (Total Value Locked) from subgraph
 *
 * This script fetches TVL data from subgraph for all stablecoins in stablecoins.json
 * and updates the totalValueLocked field in the market data.
 *
 * Features:
 * - Fetches TVL from subgraph using GET_TOKEN_TVL_QUERY
 * - Updates stablecoins.json with actual TVL values
 * - Handles multiple chains and subgraph schema differences
 * - Creates backup before updating
 *
 * Usage:
 *   npx tsx server/src/scripts/updateStablecoinTVL.ts
 *   npm run update:stablecoin-tvl
 */

import fs from 'fs'
import path from 'path'
import { ApolloClient, NormalizedCacheObject } from '@apollo/client'
import { createChainApolloClient, getChainId } from '../graphql/client.js'
import { resolveGraphqlChainFromTokenFields } from '../graphql/utils/validation.js'
import { TokenKey } from '../constants/tokenKeys.js'
import {
  GET_TOKEN_TVL_QUERY,
  GET_TOKEN_EXISTS_QUERY,
  GET_TOKEN_DAY_DATA_SIMPLE_QUERY,
  GET_TOKEN_TVL_WITH_DERIVED_QUERY,
} from '../graphql/queries/tokenQueries.js'
import {
  GET_V2_FACTORIES_AND_BUNDLES_ETH_QUERY,
  GET_V2_FACTORIES_AND_BUNDLES_MATIC_QUERY,
  GET_V2_FACTORIES_AND_BUNDLES_NATIVE_QUERY,
  GET_V2_UNISWAP_FACTORIES_AND_BUNDLES_ETH_QUERY,
  GET_V2_UNISWAP_FACTORIES_AND_BUNDLES_MATIC_QUERY,
  GET_V2_UNISWAP_FACTORIES_AND_BUNDLES_NATIVE_QUERY,
} from '../graphql/queries/protocolQueries.js'
import { DocumentNode } from 'graphql'
import { gql } from 'graphql-tag'
import { ProtocolVersion } from '../types/graphql.js'
import type {
  GetTokenTVLQuery,
  GetTokenDayDataQuery,
  GetTokenTVLWithDerivedQuery,
} from '../graphql/types.js'

/**
 * Query to get latest token day data (for volume)
 */
const GET_LATEST_TOKEN_DAY_DATA_QUERY: DocumentNode = gql`
  query GetLatestTokenDayData($tokenId: ID!) {
    tokenDayDatas(
      where: { token: $tokenId }
      orderBy: date
      orderDirection: desc
      first: 1
    ) {
      volumeUSD
      date
    }
  }
`
import type { Chain } from '../types/chain.js'
import type { LocalTokenDataSource } from '../types/dataSource.types.js'
import { getLogger } from '../utils/logger.js'
import { getBackendWebDir } from '../utils/runtimePaths.js'

const STABLECOINS_FILE = path.join(getBackendWebDir(), 'stablecoins.json')
const BACKUP_FILE = path.join(getBackendWebDir(), 'stablecoins.json.backup')

/** Cache for V2 subgraph probe (per chain). If false, skip heavy queries for that chain. */
const v2ProbeCache = new Map<Chain, boolean>()

/**
 * Fetch native token USD price from V2 subgraph (factories + bundles).
 * Polygon uses maticPriceUSD, others use ethPriceUSD; fallback to nativePriceUSD if needed.
 * Falls back to uniswapFactories when subgraph exposes uniswapFactories instead of factories.
 */
async function fetchBundlePriceForChain(chain: Chain): Promise<number | null> {
  const v2Client = createChainApolloClient(chain, ProtocolVersion.V2)
  const factoriesQuery =
    chain === 'POLYGON'
      ? GET_V2_FACTORIES_AND_BUNDLES_MATIC_QUERY
      : GET_V2_FACTORIES_AND_BUNDLES_ETH_QUERY
  const uniswapFactoriesQuery =
    chain === 'POLYGON'
      ? GET_V2_UNISWAP_FACTORIES_AND_BUNDLES_MATIC_QUERY
      : GET_V2_UNISWAP_FACTORIES_AND_BUNDLES_ETH_QUERY

  const extractPrice = (bundles: any[]): number | null => {
    if (!bundles?.length) {return null}
    const b = bundles[0]
    const price =
      chain === 'POLYGON'
        ? b.maticPriceUSD
        : (b.ethPriceUSD ?? b.nativePriceUSD)
    if (price == null) {return null}
    const num = typeof price === 'string' ? parseFloat(price) : price
    return Number.isFinite(num) ? num : null
  }

  // Try factories first, then uniswapFactories
  for (const query of [factoriesQuery, uniswapFactoriesQuery]) {
    try {
      const result = await v2Client.query({
        query,
        variables: { first: 1 },
        fetchPolicy: 'network-only',
      })
      const price = extractPrice((result.data as any)?.bundles)
      if (price != null) {return price}
    } catch {
      // continue to next query
    }
  }
  // Fallback: nativePriceUSD (may use factories or uniswapFactories)
  try {
    const result = await v2Client.query({
      query: GET_V2_FACTORIES_AND_BUNDLES_NATIVE_QUERY,
      variables: { first: 1 },
      fetchPolicy: 'network-only',
    })
    const bundles = (result.data as any)?.bundles
    if (!bundles?.length) {return null}
    const price = bundles[0].nativePriceUSD
    if (price == null) {return null}
    const num = typeof price === 'string' ? parseFloat(price) : price
    return Number.isFinite(num) ? num : null
  } catch {
    try {
      const result = await v2Client.query({
        query: GET_V2_UNISWAP_FACTORIES_AND_BUNDLES_NATIVE_QUERY,
        variables: { first: 1 },
        fetchPolicy: 'network-only',
      })
      const bundles = (result.data as any)?.bundles
      if (!bundles?.length) {return null}
      const price = bundles[0].nativePriceUSD
      if (price == null) {return null}
      const num = typeof price === 'string' ? parseFloat(price) : price
      return Number.isFinite(num) ? num : null
    } catch {
      return null
    }
  }
}

/**
 * Fetch TVL from subgraph for a token
 */
async function fetchTVLFromSubgraph(
  chainClient: ApolloClient<NormalizedCacheObject>,
  chainId: number,
  address: string,
  chain: Chain,
  tokenId: string
): Promise<number | null> {
  const lowerAddress = address.toLowerCase()

  // V2 subgraph probe (once per chain): skip heavy queries if subgraph is down.
  // Try factories first, then uniswapFactories when subgraph exposes that schema.
  let probeOk = v2ProbeCache.get(chain)
  if (probeOk === undefined) {
    try {
      await chainClient.query({
        query: GET_V2_FACTORIES_AND_BUNDLES_ETH_QUERY,
        variables: { first: 1 },
        fetchPolicy: 'network-only',
      })
      probeOk = true
    } catch {
      try {
        await chainClient.query({
          query: GET_V2_UNISWAP_FACTORIES_AND_BUNDLES_ETH_QUERY,
          variables: { first: 1 },
          fetchPolicy: 'network-only',
        })
        probeOk = true
      } catch {
        probeOk = false
        getLogger().debug(`V2 subgraph probe failed for ${chain} (chainId: ${chainId})`)
      }
    }
    v2ProbeCache.set(chain, probeOk)
  }
  if (!probeOk) {
    return null
  }

  // Try with the resolved tokenId first
  try {
    const result = await chainClient.query<GetTokenTVLQuery>({
      query: GET_TOKEN_TVL_QUERY,
      variables: { tokenId },
      fetchPolicy: 'network-only',
    })

    if (result.errors && result.errors.length > 0) {
      // Try with simplified query if priceUSD is not supported
      const simplifiedResult = await chainClient.query<GetTokenTVLQuery>({
        query: GET_TOKEN_EXISTS_QUERY,
        variables: { tokenId },
        fetchPolicy: 'network-only',
      })

      if (simplifiedResult.data?.token?.totalValueLockedUSD) {
        const tvlValue = simplifiedResult.data.token.totalValueLockedUSD
        return typeof tvlValue === 'string' ? parseFloat(tvlValue) : tvlValue
      }
      return null
    }

    if (result.data?.token?.totalValueLockedUSD) {
      const tvlValue = result.data.token.totalValueLockedUSD
      return typeof tvlValue === 'string' ? parseFloat(tvlValue) : tvlValue
    }
  } catch (error) {
    // Try with chainId prefix as fallback
    try {
      const tokenIdWithChain = `${chainId}:${lowerAddress}`
      const result = await chainClient.query<GetTokenTVLQuery>({
        query: GET_TOKEN_TVL_QUERY,
        variables: { tokenId: tokenIdWithChain },
        fetchPolicy: 'network-only',
      })

      if (result.data?.token?.totalValueLockedUSD) {
        const tvlValue = result.data.token.totalValueLockedUSD
        return typeof tvlValue === 'string' ? parseFloat(tvlValue) : tvlValue
      }
    } catch {
      // Silently fail - token may not exist in subgraph
      return null
    }
  }

  return null
}

/**
 * When totalValueLockedUSD is null, compute TVL in USD using totalValueLocked * derivedETH * bundlePrice.
 */
async function fetchTVLUsingBundlePrice(
  chainClient: ApolloClient<NormalizedCacheObject>,
  chainId: number,
  address: string,
  tokenId: string,
  bundlePrice: number
): Promise<number | null> {
  const lowerAddress = address.toLowerCase()
  const tryWithId = async (id: string): Promise<number | null> => {
    try {
      const result = await chainClient.query<GetTokenTVLWithDerivedQuery>({
        query: GET_TOKEN_TVL_WITH_DERIVED_QUERY,
        variables: { tokenId: id },
        fetchPolicy: 'network-only',
      })
      const token = result.data?.token
      if (!token) {return null}
      const tvlUSD = token.totalValueLockedUSD
      if (tvlUSD != null && Number(tvlUSD) > 0) {
        const v = typeof tvlUSD === 'string' ? parseFloat(tvlUSD) : tvlUSD
        return Number.isFinite(v) ? v : null
      }
      const totalLocked = token.totalValueLocked
      const derivedETH = token.derivedETH
      if (
        totalLocked == null ||
        derivedETH == null ||
        !Number.isFinite(bundlePrice) ||
        bundlePrice <= 0
      )
        {return null}
      const locked = typeof totalLocked === 'string' ? parseFloat(totalLocked) : totalLocked
      const derived = typeof derivedETH === 'string' ? parseFloat(derivedETH) : derivedETH
      if (!Number.isFinite(locked) || !Number.isFinite(derived)) {return null}
      const tvlUSDComputed = locked * derived * bundlePrice
      return tvlUSDComputed > 0 ? tvlUSDComputed : null
    } catch {
      return null
    }
  }
  const fromTokenId = await tryWithId(tokenId)
  if (fromTokenId != null) {return fromTokenId}
  const fromAddress = await tryWithId(lowerAddress)
  if (fromAddress != null) {return fromAddress}
  return tryWithId(`${chainId}:${lowerAddress}`)
}

/**
 * Find the correct token ID format by querying the token
 * Similar to findTokenId in generateHistoricalVolumeData.ts
 */
async function findTokenIdForVolume(
  chainClient: ApolloClient<NormalizedCacheObject>,
  chainId: number,
  lowerAddress: string,
  chain: Chain,
  tokenAddress: string
): Promise<string | null> {
  // Try without chainId prefix first (Uniswap V3 subgraph standard format)
  try {
    const result = await chainClient.query<GetTokenTVLQuery>({
      query: GET_TOKEN_EXISTS_QUERY,
      variables: { tokenId: lowerAddress },
      fetchPolicy: 'network-only',
    })

    if (result.data?.token?.id) {
      getLogger().debug(`Token found for ${chain} (chainId: ${chainId}):${tokenAddress.substring(0, 8)}... (tokenId: ${result.data.token.id})`)
      return result.data.token.id
    }
  } catch (error) {
    // Try with chainId prefix as fallback
    const tokenIdWithChain = `${chainId}:${lowerAddress}`
    try {
      const result = await chainClient.query<GetTokenTVLQuery>({
        query: GET_TOKEN_EXISTS_QUERY,
        variables: { tokenId: tokenIdWithChain },
        fetchPolicy: 'network-only',
      })

      if (result.data?.token?.id) {
        getLogger().debug(`Token found with chainId prefix for ${chain} (chainId: ${chainId}):${tokenAddress.substring(0, 8)}... (tokenId: ${result.data.token.id})`)
        return result.data.token.id
      }
    } catch {
      // Token may not exist in subgraph
      getLogger().debug(`Token not found in subgraph for ${chain} (chainId: ${chainId}):${tokenAddress.substring(0, 8)}... (tried: ${lowerAddress} and ${tokenIdWithChain})`)
      return null
    }
  }

  getLogger().debug(`Token query succeeded but token is null for ${chain} (chainId: ${chainId}):${tokenAddress.substring(0, 8)}... (tokenId: ${lowerAddress}) - token may not exist in V3 subgraph`)
  return null
}

/**
 * Fetch latest volume from subgraph tokenDayDatas
 * Uses GET_TOKEN_DAY_DATA_SIMPLE_QUERY as fallback if priceUSD is not supported
 * Uses the provided tokenId (should be found using findTokenIdForVolume first)
 */
async function fetchVolumeFromSubgraph(
  chainClient: ApolloClient<NormalizedCacheObject>,
  address: string,
  chain: Chain,
  tokenId: string
): Promise<number | null> {
  if (!tokenId) {
    // Token doesn't exist in subgraph
    return null
  }

  // Now query tokenDayDatas using the correct token ID
  let shouldRetryWithSimple = false

  // Try with GET_TOKEN_DAY_DATA_QUERY first (includes priceUSD)
  try {
    const result = await chainClient.query<GetTokenDayDataQuery>({
      query: GET_LATEST_TOKEN_DAY_DATA_QUERY,
      variables: { tokenId },
      fetchPolicy: 'network-only',
    })

    if (result.data?.tokenDayDatas && result.data.tokenDayDatas.length > 0) {
      const latestDayData = result.data.tokenDayDatas[0]
      if (latestDayData?.volumeUSD) {
        const volumeValue = latestDayData.volumeUSD
        return typeof volumeValue === 'string' ? parseFloat(volumeValue) : volumeValue
      }
    }
  } catch (error) {
    // Check if error is due to priceUSD not being supported
    const errorMessage = error instanceof Error ? error.message : String(error)
    if (errorMessage.includes('priceUSD') || errorMessage.includes('has no field') || errorMessage.includes('Cannot query field')) {
      shouldRetryWithSimple = true
    } else {
      // Other error, return null
      return null
    }
  }

  // Retry with simplified query if priceUSD is not supported
  if (shouldRetryWithSimple) {
    try {
      const result = await chainClient.query<GetTokenDayDataQuery>({
        query: GET_TOKEN_DAY_DATA_SIMPLE_QUERY,
        variables: { tokenId, days: 1 },
        fetchPolicy: 'network-only',
      })

      if (result.data?.tokenDayDatas && result.data.tokenDayDatas.length > 0) {
        const latestDayData = result.data.tokenDayDatas[0]
        if (latestDayData?.volumeUSD) {
          const volumeValue = latestDayData.volumeUSD
          return typeof volumeValue === 'string' ? parseFloat(volumeValue) : volumeValue
        } else {
          // tokenDayDatas exists but no volumeUSD field
          getLogger().debug(`Token ${chain}:${address} has tokenDayDatas but no volumeUSD field`)
        }
      } else {
        // No tokenDayDatas found
        getLogger().debug(`No tokenDayDatas found for ${chain}:${address} (tokenId: ${tokenId})`)
      }
    } catch (simpleError) {
      // Log error for debugging
      getLogger().debug(`Error fetching volume with GET_TOKEN_DAY_DATA_SIMPLE_QUERY for ${chain}:${address}: ${simpleError instanceof Error ? simpleError.message : String(simpleError)}`)
      return null
    }
  }

  return null
}

/**
 * Update stablecoin TVL from subgraph
 */
async function updateStablecoinTVL() {
  console.log('🚀 Updating stablecoin TVL from subgraph...\n')

  // Check if file exists
  if (!fs.existsSync(STABLECOINS_FILE)) {
    console.error(`❌ File not found: ${STABLECOINS_FILE}`)
    process.exit(1)
  }

  // Create backup
  console.log('📋 Creating backup...')
  fs.copyFileSync(STABLECOINS_FILE, BACKUP_FILE)
  console.log(`   ✓ Backup created: ${BACKUP_FILE}\n`)

  // Read stablecoins.json
  console.log('📖 Reading stablecoins.json...')
  const fileContent = fs.readFileSync(STABLECOINS_FILE, 'utf-8')
  const stablecoins = JSON.parse(fileContent) as LocalTokenDataSource[]

  if (!Array.isArray(stablecoins)) {
    console.error('❌ stablecoins.json must contain a JSON array')
    process.exit(1)
  }

  console.log(`   ✓ Found ${stablecoins.length} stablecoins\n`)

  // Update TVL for each stablecoin
  let updatedCount = 0
  let fetchedCount = 0
  // 使用 tokenKeys 常量；含简单符号以兼容 stablecoins.json 中的 symbol 字段
  const stablecoinSymbols = [
    TokenKey.USDC,
    TokenKey.USDT,
    TokenKey.DAI,
    TokenKey.USDB_BLAST,
    TokenKey.CUSD_CELO,
    'USDB',  // 简单符号（数据中可能为 USDB）
    'CUSD',  // 简单符号（数据中可能为 CUSD，对应 CUSD_CELO）
  ]

  console.log('📊 Fetching TVL from subgraph...\n')

  // Group tokens by chain to reuse Apollo clients
  const tokensByChain = new Map<Chain, LocalTokenDataSource[]>()
  for (const token of stablecoins) {
    const symbol = token.symbol?.toUpperCase()
    if (!symbol || !stablecoinSymbols.includes(symbol)) {
      continue
    }
    const chain = resolveGraphqlChainFromTokenFields(token.chain, token.chainId)
    if (!chain || !token.chainId || !token.address || !token.market) {
      continue
    }

    if (!tokensByChain.has(chain)) {
      tokensByChain.set(chain, [])
    }
    tokensByChain.get(chain)!.push(token)
  }

  // Process each chain
  for (const [chain, tokens] of tokensByChain.entries()) {
    console.log(`\n📡 Processing ${chain} (${tokens.length} tokens)...`)

    try {
      const chainClient = createChainApolloClient(chain)
      const chainId = getChainId(chain)
      const bundlePrice = await fetchBundlePriceForChain(chain)

      for (const token of tokens) {
        if (!token.address || !token.market) {
          continue
        }

        try {
          // First, find the correct token ID format
          const lowerAddress = token.address.toLowerCase()
          const tokenId = await findTokenIdForVolume(chainClient, chainId, lowerAddress, chain, token.address)

          if (!tokenId) {
            getLogger().debug(`Token ID not found for ${chain}:${token.address}, skipping TVL and volume fetch`)
            continue
          }

          // Fetch TVL and volume in parallel using the found tokenId
          let tvl = await fetchTVLFromSubgraph(chainClient, chainId, token.address, chain, tokenId)
          const volume = await fetchVolumeFromSubgraph(chainClient, token.address, chain, tokenId)

          // If subgraph returned no totalValueLockedUSD, try bundle-price conversion
          let tvlFromBundle = false
          if ((tvl == null || tvl === 0) && bundlePrice != null && bundlePrice > 0) {
            const tvlComputed = await fetchTVLUsingBundlePrice(
              chainClient,
              chainId,
              token.address,
              tokenId,
              bundlePrice
            )
            if (tvlComputed != null && tvlComputed > 0) {
              tvl = tvlComputed
              tvlFromBundle = true
            }
          }

          let hasData = false

          // Update TVL
          if (tvl !== null && tvl > 0) {
            if (token.market.totalValueLocked) {
              token.market.totalValueLocked.value = tvl
            }
            hasData = true
          }

          // Update volume field
          if (volume !== null && volume > 0) {
            if (token.market.volume) {
              token.market.volume.value = volume
            }
            // Also update volume24H if it's 0 or missing
            if (token.market.volume24H && (!token.market.volume24H.value || token.market.volume24H.value === 0)) {
              token.market.volume24H.value = volume
            }
            hasData = true
          } else if (token.market.volume24H && token.market.volume24H.value > 0) {
            // If volume24H has data (from CoinGecko) but volume is 0, copy volume24H to volume
            if (token.market.volume && (!token.market.volume.value || token.market.volume.value === 0)) {
              token.market.volume.value = token.market.volume24H.value
              hasData = true
            }
          }

          if (hasData) {
            fetchedCount++
            const tvlStr = tvl ? `TVL: $${(tvl / 1e9).toFixed(2)}B${tvlFromBundle ? ' (bundle)' : ''}` : 'TVL: N/A'
            const volumeStr = volume ? `Volume: $${(volume / 1e9).toFixed(2)}B` : token.market.volume24H?.value ? `Volume: $${(token.market.volume24H.value / 1e9).toFixed(2)}B (from volume24H)` : 'Volume: N/A'
            console.log(`  ✅ ${token.symbol} - ${tvlStr}, ${volumeStr}`)
          } else {
            console.log(`  ⚠️  ${token.symbol} - No TVL/Volume data in subgraph`)
          }

          updatedCount++

          // Add small delay to avoid rate limiting
          await new Promise((resolve) => setTimeout(resolve, 500))
        } catch (error) {
          console.warn(
            `  ⚠️  ${token.symbol} - Error fetching TVL: ${error instanceof Error ? error.message : String(error)}`
          )
        }
      }
    } catch (error) {
      console.error(`  ❌ Error creating Apollo client for ${chain}: ${error instanceof Error ? error.message : String(error)}`)
    }
  }

  if (updatedCount === 0) {
    console.log('⚠️  No stablecoins found to update')
    return
  }

  // Write updated file
  console.log(`\n📝 Writing updated stablecoins.json...`)
  fs.writeFileSync(
    STABLECOINS_FILE,
    JSON.stringify(stablecoins, null, 2),
    'utf-8'
  )

  console.log(`✅ Updated ${updatedCount} stablecoin TVL values`)
  console.log(`   File: ${STABLECOINS_FILE}\n`)

  // Summary
  console.log('📊 Summary:')
  console.log(`   ✅ Processed: ${updatedCount}`)
  console.log(`   📈 TVL fetched: ${fetchedCount}`)
  console.log(`   📝 Total stablecoins: ${stablecoins.length}`)
  console.log(`   💾 Backup: ${BACKUP_FILE}\n`)
}

// Run if called directly
if (import.meta.url.endsWith(process.argv[1]) || import.meta.url.includes('updateStablecoinTVL.ts')) {
  updateStablecoinTVL().catch((error) => {
    console.error('❌ Error updating stablecoin TVL:', error)
    process.exit(1)
  })
}

export { updateStablecoinTVL }

