/**
 * Script to generate local transactions data from subgraph
 *
 * This script fetches transaction data (swaps, mints, burns, modifyLiquiditys) from subgraph
 * for all configured chains and saves it to localTransactions.json for use as a local data source.
 *
 * Features:
 * - Progress bar display
 * - Incremental updates (only updates missing data)
 * - Configurable batch size, delays, and other settings
 * - Supports V2, V3, and V4 protocol versions
 * - Multi-chain support
 * - Time range filtering (maxDays)
 *
 * Usage:
 *   npm run generate:local-transactions-data
 *   or
 *   tsx server/src/scripts/generateLocalTransactionsData.ts
 */

import fs from 'fs'
import path from 'path'
import { ApolloClient, NormalizedCacheObject } from '@apollo/client'
import { createChainApolloClient, getChainId, CHAIN_ID_TO_CHAIN } from '../graphql/client.js'
import {
  GET_V2_ALL_SWAPS_QUERY,
  GET_V2_ALL_MINTS_QUERY,
  GET_V2_ALL_BURNS_QUERY,
  GET_V3_ALL_SWAPS_QUERY,
  GET_V3_ALL_MINTS_QUERY,
  GET_V3_ALL_BURNS_QUERY,
  GET_V4_ALL_SWAPS_QUERY,
  GET_V4_ALL_MODIFY_LIQUIDITYS_QUERY,
} from '../graphql/queries/poolQueries.js'
import {
  GET_V2_FACTORIES_AND_BUNDLES_ETH_QUERY,
  GET_V2_FACTORIES_AND_BUNDLES_MATIC_QUERY,
  GET_V2_UNISWAP_FACTORIES_AND_BUNDLES_ETH_QUERY,
  GET_V2_UNISWAP_FACTORIES_AND_BUNDLES_MATIC_QUERY,
  GET_V2_UNI_BASE_FACTORIES_AND_LAUNCHED_TOKENS_QUERY,
  GET_V3_FACTORIES_AND_BUNDLES_ETH_QUERY,
  GET_V4_POOL_MANAGERS_AND_BUNDLES_ETH_QUERY,
} from '../graphql/queries/protocolQueries.js'
import {
  transformV2Swap,
  transformV2Mint,
  transformV2Burn,
  transformV3V4Swap,
  transformV3Mint,
  transformV3Burn,
  transformV4ModifyLiquidity,
  type SubgraphV2Swap,
  type SubgraphV2Mint,
  type SubgraphV2Burn,
  type SubgraphV3V4Swap,
  type SubgraphV3Mint,
  type SubgraphV3Burn,
  type SubgraphV4ModifyLiquidity,
} from '../graphql/services/transactionsService.js'
import type { Chain } from '../types/chain.js'
import { getCurrentTimestamp, getCurrentUnixTimestamp } from '../services/time-helpers/index.js'
import { ProtocolVersion as ProtocolVersionEnum, PoolTransactionType as PoolTransactionTypeEnum } from '../types/graphql.js'
import type { LocalTransactionDataSource } from '../types/dataSource.types.js'
import { getLogger } from '../utils/logger.js'
import { normalizeTimestampToUnix } from '../services/time-helpers/index.js'
import { isNativeTokenAddress, getNativeAddress } from '../graphql/utils/validation.js'
import {
  buildPersistedLocalTransactionTokenLeg,
  normalizeLocalTransactionDataSourceRow,
  normalizePersistedLocalTransactionTokenAddress,
} from '../graphql/services/localTransactionTokenAddress.js'
import { getBackendWebDir, getBackendScriptsDir } from '../utils/runtimePaths.js'

// Try to import cli-progress, fallback to simple logging if not available
let cliProgress: typeof import('cli-progress') | null = null
try {
  cliProgress = await import('cli-progress')
} catch {
  // cli-progress not installed, will use simple logging
}

// File paths
const WEB_DATA_DIR = getBackendWebDir()
const LOCAL_TRANSACTIONS_PATH = path.join(WEB_DATA_DIR, 'localTransactions.json')
const CONFIG_PATH = path.join(getBackendScriptsDir(), 'generateLocalTransactionsData.config.json')

// Constants
const SECONDS_PER_DAY = 86400

/**
 * Enhanced error handler for subgraph queries
 */
function handleSubgraphError(error: unknown, chain: Chain, operation: string): void {
  const errorMessage = error instanceof Error ? error.message : String(error)
  const errorDetails = error instanceof Error ? {
    name: error.name,
    message: error.message,
    stack: error.stack?.split('\n').slice(0, 3).join('\n'),
  } : { message: String(error) }

  if (errorMessage.includes('subgraph not found') || errorMessage.includes('no allocations')) {
    getLogger().debug(`Subgraph for ${chain} ${operation} not available: ${errorMessage}`)
  } else if (errorMessage.includes('fetch failed') || errorMessage.includes('network') || errorMessage.includes('ECONNREFUSED') || errorMessage.includes('ETIMEDOUT') || errorMessage.includes('ENOTFOUND')) {
    getLogger().warn(`Failed to fetch ${operation} for ${chain}: Network error - ${errorMessage}`)
    getLogger().debug(`  Error details: ${JSON.stringify(errorDetails, null, 2)}`)
    getLogger().debug(`  This may indicate:`)
    getLogger().debug(`  - Network connectivity issues`)
    getLogger().debug(`  - Subgraph service temporarily unavailable`)
    getLogger().debug(`  - API rate limiting`)
    getLogger().debug(`  - Firewall/proxy blocking requests`)
    getLogger().debug(`  - DNS resolution issues`)
  } else if (errorMessage.includes('401') || errorMessage.includes('403') || errorMessage.includes('Unauthorized')) {
    getLogger().warn(`Failed to fetch ${operation} for ${chain}: Authentication error - ${errorMessage}`)
    getLogger().debug(`  Error details: ${JSON.stringify(errorDetails, null, 2)}`)
    getLogger().debug(`  This may indicate:`)
    getLogger().debug(`  - Invalid or expired API key`)
    getLogger().debug(`  - Insufficient API permissions`)
  } else {
    getLogger().warn(`Failed to fetch ${operation} for ${chain}: ${errorMessage}`)
    getLogger().debug(`  Error details: ${JSON.stringify(errorDetails, null, 2)}`)
  }
}

/**
 * Configuration interface for the local transactions data generation script
 */
interface Config {
  batchSize: number
  delayBetweenBatches: number
  transactionsPerChain: number
  maxDays: number
  incrementalUpdate: boolean
  progressBar: boolean
  protocolVersions?: {
    V2?: boolean
    V3?: boolean
    V4?: boolean
  }
  transactionTypes?: {
    SWAP?: boolean
    MINT?: boolean
    BURN?: boolean
  }
  chains?: Record<string, { enabled: boolean; priority: number } | boolean>
}

const DEFAULT_CONFIG: Config = {
  batchSize: 10,
  delayBetweenBatches: 2000,
  transactionsPerChain: 1000,
  maxDays: 30,
  incrementalUpdate: true,
  progressBar: true,
  protocolVersions: {
    V2: true,
    V3: true,
    V4: true,
  },
  transactionTypes: {
    SWAP: true,
    MINT: true,
    BURN: true,
  },
}

/**
 * Load configuration from JSON file
 */
function loadConfig(): Config {
  try {
    if (fs.existsSync(CONFIG_PATH)) {
      const configContent = fs.readFileSync(CONFIG_PATH, 'utf-8')
      return JSON.parse(configContent) as Config
    }
  } catch (error) {
    getLogger().warn(`Failed to load config from ${CONFIG_PATH}: ${error instanceof Error ? error.message : String(error)}`)
  }

  return DEFAULT_CONFIG
}

/**
 * Load existing transactions data from file
 */
function loadExistingData(): LocalTransactionDataSource[] {
  try {
    if (fs.existsSync(LOCAL_TRANSACTIONS_PATH)) {
      const dataContent = fs.readFileSync(LOCAL_TRANSACTIONS_PATH, 'utf-8')
      const parsed = JSON.parse(dataContent)
      // Handle both array format and { data: [...] } format
      if (Array.isArray(parsed)) {
        return parsed as LocalTransactionDataSource[]
      } else if (parsed.data && Array.isArray(parsed.data)) {
        return parsed.data as LocalTransactionDataSource[]
      }
    }
  } catch (error) {
    getLogger().warn(`Failed to load existing data from ${LOCAL_TRANSACTIONS_PATH}: ${error instanceof Error ? error.message : String(error)}`)
  }
  return []
}


/**
 * Convert PoolTransaction to LocalTransactionDataSource
 */
function convertToLocalTransactionDataSource(
  poolTransaction: any,
  chain: Chain,
  chainId: number
): LocalTransactionDataSource {
  // Normalize timestamp
  const timestamp = normalizeTimestampToUnix(poolTransaction.timestamp) || getCurrentUnixTimestamp()

  // Extract token addresses and normalize native tokens
  const token0Address = poolTransaction.token0?.address || poolTransaction.token0?.id?.split(':')[1] || ''
  const token1Address = poolTransaction.token1?.address || poolTransaction.token1?.id?.split(':')[1] || ''

  const token0AfterNative =
    token0Address && isNativeTokenAddress(token0Address, chain) ? getNativeAddress(chain) : token0Address.toLowerCase()
  const token1AfterNative =
    token1Address && isNativeTokenAddress(token1Address, chain) ? getNativeAddress(chain) : token1Address.toLowerCase()

  const token0AddressNormalized = normalizePersistedLocalTransactionTokenAddress(
    chain,
    token0AfterNative,
    poolTransaction.token0?.symbol,
  )
  const token1AddressNormalized = normalizePersistedLocalTransactionTokenAddress(
    chain,
    token1AfterNative,
    poolTransaction.token1?.symbol,
  )

  // Build LocalTransactionDataSource
  const localTx: LocalTransactionDataSource = {
    id: poolTransaction.id || poolTransaction.hash || '',
    hash: poolTransaction.hash || poolTransaction.id || '',
    chain,
    chainId,
    protocolVersion: poolTransaction.protocolVersion as 'V2' | 'V3' | 'V4' | undefined,
    type: poolTransaction.type === 'Swap' ? 'SWAP' : poolTransaction.type === 'Add' ? 'MINT' : poolTransaction.type === 'Remove' ? 'BURN' : poolTransaction.type,
    timestamp,
    account: poolTransaction.account || poolTransaction.sender || poolTransaction.origin || poolTransaction.from || '',
    sender: poolTransaction.sender,
    origin: poolTransaction.origin,
    from: poolTransaction.from,
    usdValue: poolTransaction.usdValue ? {
      id: `${poolTransaction.id}_usdValue`,
      value: typeof poolTransaction.usdValue === 'object' ? poolTransaction.usdValue.value : parseFloat(String(poolTransaction.usdValue || '0')),
      currency: typeof poolTransaction.usdValue === 'object' ? poolTransaction.usdValue.currency || 'USD' : 'USD',
    } : undefined,
    amountUSD: poolTransaction.usdValue ? (typeof poolTransaction.usdValue === 'object' ? poolTransaction.usdValue.value : parseFloat(String(poolTransaction.usdValue || '0'))) : undefined,
    token0: poolTransaction.token0
      ? buildPersistedLocalTransactionTokenLeg(chain, chainId, poolTransaction.token0, token0AddressNormalized)
      : undefined,
    token1: poolTransaction.token1
      ? buildPersistedLocalTransactionTokenLeg(chain, chainId, poolTransaction.token1, token1AddressNormalized)
      : undefined,
    token0Quantity: poolTransaction.token0Quantity || poolTransaction.amount0 || undefined,
    token1Quantity: poolTransaction.token1Quantity || poolTransaction.amount1 || undefined,
    amount0: poolTransaction.amount0 || poolTransaction.token0Quantity || undefined,
    amount1: poolTransaction.amount1 || poolTransaction.token1Quantity || undefined,
    // V2 specific fields
    amount0In: poolTransaction.amount0In,
    amount0Out: poolTransaction.amount0Out,
    amount1In: poolTransaction.amount1In,
    amount1Out: poolTransaction.amount1Out,
    __typename: 'PoolTransaction',
  }

  // Add pool information if available
  if (poolTransaction.pool) {
    const poolToken0Raw =
      poolTransaction.pool.token0?.address || poolTransaction.pool.token0?.id?.split(':')[1] || ''
    const poolToken1Raw =
      poolTransaction.pool.token1?.address || poolTransaction.pool.token1?.id?.split(':')[1] || ''
    const poolToken0Address = normalizePersistedLocalTransactionTokenAddress(
      chain,
      poolToken0Raw.toLowerCase(),
      poolTransaction.token0?.symbol,
    )
    const poolToken1Address = normalizePersistedLocalTransactionTokenAddress(
      chain,
      poolToken1Raw.toLowerCase(),
      poolTransaction.token1?.symbol,
    )

    localTx.pool = {
      id: poolTransaction.pool.id || '',
      token0: poolTransaction.pool.token0
        ? {
            id: poolToken0Address ? `${chainId}:${poolToken0Address}` : poolTransaction.pool.token0.id || '',
            address: poolToken0Address || poolToken0Raw.toLowerCase(),
          }
        : undefined,
      token1: poolTransaction.pool.token1
        ? {
            id: poolToken1Address ? `${chainId}:${poolToken1Address}` : poolTransaction.pool.token1.id || '',
            address: poolToken1Address || poolToken1Raw.toLowerCase(),
          }
        : undefined,
    }
  }

  return localTx
}

/**
 * Fetch V2 transactions for a chain
 */
async function fetchV2Transactions(
  chainClient: ApolloClient<NormalizedCacheObject>,
  chain: Chain,
  chainId: number,
  config: Config
): Promise<LocalTransactionDataSource[]> {
  const transactions: LocalTransactionDataSource[] = []
  const now = getCurrentUnixTimestamp()
  const maxDaysTimestamp = now - (config.maxDays * SECONDS_PER_DAY)
  const transactionsPerType = Math.ceil(config.transactionsPerChain / 3) // Split between SWAP, MINT, BURN

  try {
    // Fetch swaps
    if (config.transactionTypes?.SWAP !== false) {
      try {
        const swapsResult = await chainClient.query({
          query: GET_V2_ALL_SWAPS_QUERY,
          variables: {
            first: transactionsPerType * 2, // Fetch more to account for filtering
            timestampCursor: now,
            timestampMin: maxDaysTimestamp, // Only fetch transactions within maxDays
          },
          fetchPolicy: 'network-only',
        })

        if (swapsResult.errors && swapsResult.errors.length > 0) {
          getLogger().debug(`GraphQL errors fetching V2 swaps for ${chain}: ${swapsResult.errors.map(e => e.message).join(', ')}`)
        }

        const swaps = (swapsResult.data?.swaps as SubgraphV2Swap[]) || []
        getLogger().debug(`Fetched ${swaps.length} V2 swaps from subgraph for ${chain}`)
        getLogger().debug(`  Query params: timestampMin=${maxDaysTimestamp} (${new Date(maxDaysTimestamp * 1000).toISOString()}), timestampCursor=${now} (${new Date(now * 1000).toISOString()}), maxDays=${config.maxDays}`)

        // Debug: Check first few timestamps
        if (swaps.length > 0) {
          const sampleTimestamps = swaps.slice(0, 3).map(s => {
            const rawTimestamp = s.timestamp
            const rawNum = typeof rawTimestamp === 'number' ? rawTimestamp : parseInt(String(rawTimestamp), 10)
            const ts = normalizeTimestampToUnix(rawTimestamp)
            const daysAgo = ts ? Math.floor((now - ts) / SECONDS_PER_DAY) : null
            const hoursAgo = ts ? Math.floor((now - ts) / 3600) : null
            const humanReadable = ts ? new Date(ts * 1000).toISOString() : null
            return {
              raw: String(rawTimestamp),
              rawNum,
              normalized: ts,
              daysAgo,
              hoursAgo,
              humanReadable,
              withinRange: ts && ts >= maxDaysTimestamp,
              maxDaysTimestamp,
              maxDaysTimestampHuman: new Date(maxDaysTimestamp * 1000).toISOString(),
              nowHuman: new Date(now * 1000).toISOString(),
            }
          })
          getLogger().debug(`Sample timestamps for ${chain} V2 swaps: ${JSON.stringify(sampleTimestamps, null, 2)}`)
        }

        let withinRangeCount = 0
        let outsideRangeCount = 0
        for (const swap of swaps) {
          const normalizedTimestamp = normalizeTimestampToUnix(swap.timestamp)
          if (normalizedTimestamp && normalizedTimestamp >= maxDaysTimestamp) {
            withinRangeCount++
            const poolTransaction = transformV2Swap(swap, chain)
            const localTx = convertToLocalTransactionDataSource({ ...poolTransaction, pool: swap.pair }, chain, chainId)
            transactions.push(localTx)
          } else {
            outsideRangeCount++
          }
        }

        getLogger().debug(`Filtered to ${transactions.length} V2 swaps within ${config.maxDays} days for ${chain} (within range: ${withinRangeCount}, outside range: ${outsideRangeCount})`)
        if (swaps.length > 0 && withinRangeCount === 0) {
          getLogger().warn(`⚠️ All ${swaps.length} V2 swaps for ${chain} are outside the ${config.maxDays}-day range.`)
          getLogger().warn(`  This may indicate:`)
          getLogger().warn(`  1. GraphQL timestamp_gt condition is not working correctly`)
          getLogger().warn(`  2. Subgraph data is incomplete or outdated`)
          getLogger().warn(`  3. Timestamp format mismatch (check sample timestamps above)`)
          getLogger().warn(`  Query used: timestampMin=${maxDaysTimestamp} (${new Date(maxDaysTimestamp * 1000).toISOString()}), timestampCursor=${now} (${new Date(now * 1000).toISOString()})`)
        }
      } catch (error) {
        handleSubgraphError(error, chain, 'V2 swaps')
      }
    }

    // Fetch mints
    if (config.transactionTypes?.MINT !== false) {
      try {
        const mintsResult = await chainClient.query({
          query: GET_V2_ALL_MINTS_QUERY,
          variables: {
            first: transactionsPerType * 2, // Fetch more to account for filtering
            timestampCursor: now,
            timestampMin: maxDaysTimestamp, // Only fetch transactions within maxDays
          },
          fetchPolicy: 'network-only',
        })

        if (mintsResult.errors && mintsResult.errors.length > 0) {
          getLogger().debug(`GraphQL errors fetching V2 mints for ${chain}: ${mintsResult.errors.map(e => e.message).join(', ')}`)
        }

        const mints = (mintsResult.data?.mints as SubgraphV2Mint[]) || []
        getLogger().debug(`Fetched ${mints.length} V2 mints from subgraph for ${chain}`)

        for (const mint of mints) {
          const normalizedTimestamp = normalizeTimestampToUnix(mint.timestamp)
          if (normalizedTimestamp && normalizedTimestamp >= maxDaysTimestamp) {
            const poolTransaction = transformV2Mint(mint, chain)
            const localTx = convertToLocalTransactionDataSource({ ...poolTransaction, pool: mint.pair }, chain, chainId)
            transactions.push(localTx)
          }
        }
      } catch (error) {
        handleSubgraphError(error, chain, 'V2 mints')
      }
    }

    // Fetch burns
    if (config.transactionTypes?.BURN !== false) {
      try {
        const burnsResult = await chainClient.query({
          query: GET_V2_ALL_BURNS_QUERY,
          variables: {
            first: transactionsPerType * 2, // Fetch more to account for filtering
            timestampCursor: now,
            timestampMin: maxDaysTimestamp, // Only fetch transactions within maxDays
          },
          fetchPolicy: 'network-only',
        })

        if (burnsResult.errors && burnsResult.errors.length > 0) {
          getLogger().debug(`GraphQL errors fetching V2 burns for ${chain}: ${burnsResult.errors.map(e => e.message).join(', ')}`)
        }

        const burns = (burnsResult.data?.burns as SubgraphV2Burn[]) || []
        getLogger().debug(`Fetched ${burns.length} V2 burns from subgraph for ${chain}`)

        for (const burn of burns) {
          const normalizedTimestamp = normalizeTimestampToUnix(burn.timestamp)
          if (normalizedTimestamp && normalizedTimestamp >= maxDaysTimestamp) {
            const poolTransaction = transformV2Burn(burn, chain)
            const localTx = convertToLocalTransactionDataSource({ ...poolTransaction, pool: burn.pair }, chain, chainId)
            transactions.push(localTx)
          }
        }
      } catch (error) {
        handleSubgraphError(error, chain, 'V2 burns')
      }
    }
  } catch (error) {
    getLogger().warn(`Failed to fetch V2 transactions for ${chain}: ${error instanceof Error ? error.message : String(error)}`)
  }

  return transactions
}

/**
 * Fetch V3 transactions for a chain
 */
async function fetchV3Transactions(
  chainClient: ApolloClient<NormalizedCacheObject>,
  chain: Chain,
  chainId: number,
  config: Config
): Promise<LocalTransactionDataSource[]> {
  const transactions: LocalTransactionDataSource[] = []
  const now = getCurrentUnixTimestamp()
  const maxDaysTimestamp = now - (config.maxDays * SECONDS_PER_DAY)
  const transactionsPerType = Math.ceil(config.transactionsPerChain / 3) // Split between SWAP, MINT, BURN

  try {
    // Fetch swaps
    if (config.transactionTypes?.SWAP !== false) {
      try {
        const swapsResult = await chainClient.query({
          query: GET_V3_ALL_SWAPS_QUERY,
          variables: {
            first: transactionsPerType * 2, // Fetch more to account for filtering
            timestampCursor: now,
            timestampMin: maxDaysTimestamp, // Only fetch transactions within maxDays
          },
          fetchPolicy: 'network-only',
        })

        if (swapsResult.errors && swapsResult.errors.length > 0) {
          getLogger().debug(`GraphQL errors fetching V3 swaps for ${chain}: ${swapsResult.errors.map(e => e.message).join(', ')}`)
        }

        const swaps = (swapsResult.data?.swaps as SubgraphV3V4Swap[]) || []
        getLogger().debug(`Fetched ${swaps.length} V3 swaps from subgraph for ${chain}`)
        getLogger().debug(`  Query params: timestampMin=${maxDaysTimestamp} (${new Date(maxDaysTimestamp * 1000).toISOString()}), timestampCursor=${now} (${new Date(now * 1000).toISOString()}), maxDays=${config.maxDays}`)

        // Debug: Check first few timestamps
        if (swaps.length > 0) {
          const sampleTimestamps = swaps.slice(0, 3).map(s => {
            const rawTimestamp = s.timestamp
            const rawNum = typeof rawTimestamp === 'number' ? rawTimestamp : parseInt(String(rawTimestamp), 10)
            const ts = normalizeTimestampToUnix(rawTimestamp)
            const daysAgo = ts ? Math.floor((now - ts) / SECONDS_PER_DAY) : null
            const hoursAgo = ts ? Math.floor((now - ts) / 3600) : null
            const humanReadable = ts ? new Date(ts * 1000).toISOString() : null
            return {
              raw: String(rawTimestamp),
              rawNum,
              normalized: ts,
              daysAgo,
              hoursAgo,
              humanReadable,
              withinRange: ts && ts >= maxDaysTimestamp,
              maxDaysTimestamp,
              maxDaysTimestampHuman: new Date(maxDaysTimestamp * 1000).toISOString(),
              nowHuman: new Date(now * 1000).toISOString(),
            }
          })
          getLogger().debug(`Sample timestamps for ${chain} V3 swaps: ${JSON.stringify(sampleTimestamps, null, 2)}`)
        }

        let withinRangeCount = 0
        let outsideRangeCount = 0
        for (const swap of swaps) {
          const normalizedTimestamp = normalizeTimestampToUnix(swap.timestamp)
          if (normalizedTimestamp && normalizedTimestamp >= maxDaysTimestamp) {
            withinRangeCount++
            const poolTransaction = transformV3V4Swap(swap, chain, ProtocolVersionEnum.V3)
            const localTx = convertToLocalTransactionDataSource({ ...poolTransaction, pool: swap.pool }, chain, chainId)
            transactions.push(localTx)
          } else {
            outsideRangeCount++
          }
        }
        getLogger().debug(`Filtered to ${transactions.length} V3 swaps within ${config.maxDays} days for ${chain} (within range: ${withinRangeCount}, outside range: ${outsideRangeCount})`)
        if (swaps.length > 0 && withinRangeCount === 0) {
          getLogger().warn(`⚠️ All ${swaps.length} V3 swaps for ${chain} are outside the ${config.maxDays}-day range.`)
          getLogger().warn(`  This may indicate:`)
          getLogger().warn(`  1. GraphQL timestamp_gt condition is not working correctly`)
          getLogger().warn(`  2. Subgraph data is incomplete or outdated`)
          getLogger().warn(`  3. Timestamp format mismatch (check sample timestamps above)`)
          getLogger().warn(`  Query used: timestampMin=${maxDaysTimestamp} (${new Date(maxDaysTimestamp * 1000).toISOString()}), timestampCursor=${now} (${new Date(now * 1000).toISOString()})`)
        }
      } catch (error) {
        handleSubgraphError(error, chain, 'V3 swaps')
      }
    }

    // Fetch mints
    if (config.transactionTypes?.MINT !== false) {
      try {
        const mintsResult = await chainClient.query({
          query: GET_V3_ALL_MINTS_QUERY,
          variables: {
            first: transactionsPerType * 2, // Fetch more to account for filtering
            timestampCursor: now,
            timestampMin: maxDaysTimestamp, // Only fetch transactions within maxDays
          },
          fetchPolicy: 'network-only',
        })

        if (mintsResult.errors && mintsResult.errors.length > 0) {
          getLogger().debug(`GraphQL errors fetching V3 mints for ${chain}: ${mintsResult.errors.map(e => e.message).join(', ')}`)
        }

        const mints = (mintsResult.data?.mints as SubgraphV3Mint[]) || []
        getLogger().debug(`Fetched ${mints.length} V3 mints from subgraph for ${chain}`)

        for (const mint of mints) {
          const normalizedTimestamp = normalizeTimestampToUnix(mint.timestamp)
          if (normalizedTimestamp && normalizedTimestamp >= maxDaysTimestamp) {
            const poolTransaction = transformV3Mint(mint, chain)
            const localTx = convertToLocalTransactionDataSource({ ...poolTransaction, pool: mint.pool }, chain, chainId)
            transactions.push(localTx)
          }
        }
      } catch (error) {
        handleSubgraphError(error, chain, 'V3 mints')
      }
    }

    // Fetch burns
    if (config.transactionTypes?.BURN !== false) {
      try {
        const burnsResult = await chainClient.query({
          query: GET_V3_ALL_BURNS_QUERY,
          variables: {
            first: transactionsPerType * 2, // Fetch more to account for filtering
            timestampCursor: now,
            timestampMin: maxDaysTimestamp, // Only fetch transactions within maxDays
          },
          fetchPolicy: 'network-only',
        })

        if (burnsResult.errors && burnsResult.errors.length > 0) {
          getLogger().debug(`GraphQL errors fetching V3 burns for ${chain}: ${burnsResult.errors.map(e => e.message).join(', ')}`)
        }

        const burns = (burnsResult.data?.burns as SubgraphV3Burn[]) || []
        getLogger().debug(`Fetched ${burns.length} V3 burns from subgraph for ${chain}`)

        for (const burn of burns) {
          const normalizedTimestamp = normalizeTimestampToUnix(burn.timestamp)
          if (normalizedTimestamp && normalizedTimestamp >= maxDaysTimestamp) {
            const poolTransaction = transformV3Burn(burn, chain)
            const localTx = convertToLocalTransactionDataSource({ ...poolTransaction, pool: burn.pool }, chain, chainId)
            transactions.push(localTx)
          }
        }
      } catch (error) {
        handleSubgraphError(error, chain, 'V3 burns')
      }
    }
  } catch (error) {
    getLogger().warn(`Failed to fetch V3 transactions for ${chain}: ${error instanceof Error ? error.message : String(error)}`)
  }

  return transactions
}

/**
 * Fetch V4 transactions for a chain
 */
async function fetchV4Transactions(
  chainClient: ApolloClient<NormalizedCacheObject>,
  chain: Chain,
  chainId: number,
  config: Config
): Promise<LocalTransactionDataSource[]> {
  const transactions: LocalTransactionDataSource[] = []
  const now = getCurrentUnixTimestamp()
  const maxDaysTimestamp = now - (config.maxDays * SECONDS_PER_DAY)
  const transactionsPerType = Math.ceil(config.transactionsPerChain / 2) // Split between SWAP and MODIFY_LIQUIDITY

  try {
    // Fetch swaps
    if (config.transactionTypes?.SWAP !== false) {
      try {
        const swapsResult = await chainClient.query({
          query: GET_V4_ALL_SWAPS_QUERY,
          variables: {
            first: transactionsPerType * 2, // Fetch more to account for filtering
            timestampCursor: now,
            timestampMin: maxDaysTimestamp, // Only fetch transactions within maxDays
          },
          fetchPolicy: 'network-only',
        })

        if (swapsResult.errors && swapsResult.errors.length > 0) {
          getLogger().debug(`GraphQL errors fetching V4 swaps for ${chain}: ${swapsResult.errors.map(e => e.message).join(', ')}`)
        }

        const swaps = (swapsResult.data?.swaps as SubgraphV3V4Swap[]) || []
        getLogger().debug(`Fetched ${swaps.length} V4 swaps from subgraph for ${chain}`)
        getLogger().debug(`  Query params: timestampMin=${maxDaysTimestamp} (${new Date(maxDaysTimestamp * 1000).toISOString()}), timestampCursor=${now} (${new Date(now * 1000).toISOString()}), maxDays=${config.maxDays}`)

        // Debug: Check first few timestamps
        if (swaps.length > 0) {
          const sampleTimestamps = swaps.slice(0, 3).map(s => {
            const rawTimestamp = s.timestamp
            const rawNum = typeof rawTimestamp === 'number' ? rawTimestamp : parseInt(String(rawTimestamp), 10)
            const ts = normalizeTimestampToUnix(rawTimestamp)
            const daysAgo = ts ? Math.floor((now - ts) / SECONDS_PER_DAY) : null
            const hoursAgo = ts ? Math.floor((now - ts) / 3600) : null
            const humanReadable = ts ? new Date(ts * 1000).toISOString() : null
            return {
              raw: String(rawTimestamp),
              rawNum,
              normalized: ts,
              daysAgo,
              hoursAgo,
              humanReadable,
              withinRange: ts && ts >= maxDaysTimestamp,
              maxDaysTimestamp,
              maxDaysTimestampHuman: new Date(maxDaysTimestamp * 1000).toISOString(),
              nowHuman: new Date(now * 1000).toISOString(),
            }
          })
          getLogger().debug(`Sample timestamps for ${chain} V4 swaps: ${JSON.stringify(sampleTimestamps, null, 2)}`)
        }

        let withinRangeCount = 0
        let outsideRangeCount = 0
        for (const swap of swaps) {
          const normalizedTimestamp = normalizeTimestampToUnix(swap.timestamp)
          if (normalizedTimestamp && normalizedTimestamp >= maxDaysTimestamp) {
            withinRangeCount++
            const poolTransaction = transformV3V4Swap(swap, chain, ProtocolVersionEnum.V4)
            const localTx = convertToLocalTransactionDataSource({ ...poolTransaction, pool: swap.pool }, chain, chainId)
            transactions.push(localTx)
          } else {
            outsideRangeCount++
          }
        }
        getLogger().debug(`Filtered to ${transactions.length} V4 swaps within ${config.maxDays} days for ${chain} (within range: ${withinRangeCount}, outside range: ${outsideRangeCount})`)
        if (swaps.length > 0 && withinRangeCount === 0) {
          getLogger().warn(`⚠️ All ${swaps.length} V4 swaps for ${chain} are outside the ${config.maxDays}-day range.`)
          getLogger().warn(`  This may indicate:`)
          getLogger().warn(`  1. GraphQL timestamp_gt condition is not working correctly`)
          getLogger().warn(`  2. Subgraph data is incomplete or outdated`)
          getLogger().warn(`  3. Timestamp format mismatch (check sample timestamps above)`)
          getLogger().warn(`  Query used: timestampMin=${maxDaysTimestamp} (${new Date(maxDaysTimestamp * 1000).toISOString()}), timestampCursor=${now} (${new Date(now * 1000).toISOString()})`)
        }
      } catch (error) {
        handleSubgraphError(error, chain, 'V4 swaps')
      }
    }

    // Fetch modifyLiquiditys (both ADD and REMOVE)
    if (config.transactionTypes?.MINT !== false || config.transactionTypes?.BURN !== false) {
      try {
        const modifyLiquiditysResult = await chainClient.query({
          query: GET_V4_ALL_MODIFY_LIQUIDITYS_QUERY,
          variables: {
            first: transactionsPerType * 2, // Fetch more to account for filtering
            timestampCursor: now,
            timestampMin: maxDaysTimestamp, // Only fetch transactions within maxDays
          },
          fetchPolicy: 'network-only',
        })

        if (modifyLiquiditysResult.errors && modifyLiquiditysResult.errors.length > 0) {
          getLogger().debug(`GraphQL errors fetching V4 modifyLiquiditys for ${chain}: ${modifyLiquiditysResult.errors.map(e => e.message).join(', ')}`)
        }

        const modifyLiquiditys = (modifyLiquiditysResult.data?.modifyLiquiditys as SubgraphV4ModifyLiquidity[]) || []
        getLogger().debug(`Fetched ${modifyLiquiditys.length} V4 modifyLiquiditys from subgraph for ${chain}`)

        for (const modifyLiquidity of modifyLiquiditys) {
          const normalizedTimestamp = normalizeTimestampToUnix(modifyLiquidity.timestamp)
          if (normalizedTimestamp && normalizedTimestamp >= maxDaysTimestamp) {
            const poolTransaction = transformV4ModifyLiquidity(modifyLiquidity, chain)
            // Filter by type if needed
            if (poolTransaction.type === PoolTransactionTypeEnum.Add && config.transactionTypes?.MINT === false) {
              continue
            }
            if (poolTransaction.type === PoolTransactionTypeEnum.Remove && config.transactionTypes?.BURN === false) {
              continue
            }
            const localTx = convertToLocalTransactionDataSource(
              { ...poolTransaction, pool: modifyLiquidity.pool },
              chain,
              chainId,
            )
            transactions.push(localTx)
          }
        }
      } catch (error) {
        handleSubgraphError(error, chain, 'V4 modifyLiquiditys')
      }
    }
  } catch (error) {
    getLogger().warn(`Failed to fetch V4 transactions for ${chain}: ${error instanceof Error ? error.message : String(error)}`)
  }

  return transactions
}

/**
 * V2 subgraph probe: factories + bundles (lightweight). Polygon uses maticPriceUSD, others use ethPriceUSD.
 * Falls back to uniswapFactories when subgraph exposes uniswapFactories instead of factories.
 * For Base: Uni V2 Base uses uniswapFactories + launchedTokens schema (no bundles).
 */
async function probeV2Subgraph(
  chainClient: ReturnType<typeof createChainApolloClient>,
  chain: Chain
): Promise<boolean> {
  if (chain === 'BASE') {
    try {
      await chainClient.query({
        query: GET_V2_UNI_BASE_FACTORIES_AND_LAUNCHED_TOKENS_QUERY,
        variables: { firstFactories: 1, firstLaunchedTokens: 1 },
        fetchPolicy: 'network-only',
      })
      return true
    } catch {
      return false
    }
  }

  const factoriesQuery = chain === 'POLYGON'
    ? GET_V2_FACTORIES_AND_BUNDLES_MATIC_QUERY
    : GET_V2_FACTORIES_AND_BUNDLES_ETH_QUERY
  const uniswapFactoriesQuery = chain === 'POLYGON'
    ? GET_V2_UNISWAP_FACTORIES_AND_BUNDLES_MATIC_QUERY
    : GET_V2_UNISWAP_FACTORIES_AND_BUNDLES_ETH_QUERY
  try {
    await chainClient.query({
      query: factoriesQuery,
      variables: { first: 1 },
      fetchPolicy: 'network-only',
    })
    return true
  } catch {
    try {
      await chainClient.query({
        query: uniswapFactoriesQuery,
        variables: { first: 1 },
        fetchPolicy: 'network-only',
      })
      return true
    } catch {
      return false
    }
  }
}

/** V3 subgraph probe: factories + bundles. */
async function probeV3Subgraph(chainClient: ReturnType<typeof createChainApolloClient>): Promise<boolean> {
  try {
    await chainClient.query({
      query: GET_V3_FACTORIES_AND_BUNDLES_ETH_QUERY,
      variables: { first: 1 },
      fetchPolicy: 'network-only',
    })
    return true
  } catch {
    return false
  }
}

/** V4 subgraph probe: poolManagers + bundles. */
async function probeV4Subgraph(chainClient: ReturnType<typeof createChainApolloClient>): Promise<boolean> {
  try {
    await chainClient.query({
      query: GET_V4_POOL_MANAGERS_AND_BUNDLES_ETH_QUERY,
      variables: { first: 1 },
      fetchPolicy: 'network-only',
    })
    return true
  } catch {
    return false
  }
}

/**
 * Fetch transactions for a chain
 */
async function fetchTransactionsForChain(
  chain: Chain,
  config: Config
): Promise<LocalTransactionDataSource[]> {
  const chainId = getChainId(chain)
  const allTransactions: LocalTransactionDataSource[] = []

  try {
    // Fetch V2 transactions
    if (config.protocolVersions?.V2 !== false) {
      try {
        const chainClient = createChainApolloClient(chain, ProtocolVersionEnum.V2)
        const probeOk = await probeV2Subgraph(chainClient, chain)
        if (!probeOk) {
          getLogger().debug(`V2 subgraph probe failed for ${chain} (chainId: ${chainId}), skipping V2 transactions`)
        } else {
          const v2Transactions = await fetchV2Transactions(chainClient, chain, chainId, config)
          allTransactions.push(...v2Transactions)
        }
      } catch (error) {
        getLogger().debug(`Failed to fetch V2 transactions for ${chain}: ${error instanceof Error ? error.message : String(error)}`)
      }
    }

    // Fetch V3 transactions
    if (config.protocolVersions?.V3 !== false) {
      try {
        const chainClient = createChainApolloClient(chain, ProtocolVersionEnum.V3)
        const probeOk = await probeV3Subgraph(chainClient)
        if (!probeOk) {
          getLogger().debug(`V3 subgraph probe failed for ${chain} (chainId: ${chainId}), skipping V3 transactions`)
        } else {
          const v3Transactions = await fetchV3Transactions(chainClient, chain, chainId, config)
          allTransactions.push(...v3Transactions)
        }
      } catch (error) {
        getLogger().debug(`Failed to fetch V3 transactions for ${chain}: ${error instanceof Error ? error.message : String(error)}`)
      }
    }

    // Fetch V4 transactions
    if (config.protocolVersions?.V4 !== false) {
      try {
        const chainClient = createChainApolloClient(chain, ProtocolVersionEnum.V4)
        const probeOk = await probeV4Subgraph(chainClient)
        if (!probeOk) {
          getLogger().debug(`V4 subgraph probe failed for ${chain} (chainId: ${chainId}), skipping V4 transactions`)
        } else {
          const v4Transactions = await fetchV4Transactions(chainClient, chain, chainId, config)
          allTransactions.push(...v4Transactions)
        }
      } catch (error) {
        getLogger().debug(`Failed to fetch V4 transactions for ${chain}: ${error instanceof Error ? error.message : String(error)}`)
      }
    }
  } catch (error) {
    getLogger().warn(`Failed to fetch transactions for ${chain}: ${error instanceof Error ? error.message : String(error)}`)
  }

  // Deduplicate by id and chainId
  const uniqueTransactions = new Map<string, LocalTransactionDataSource>()
  for (const tx of allTransactions) {
    const key = `${tx.id}_${tx.chainId}`
    if (!uniqueTransactions.has(key)) {
      uniqueTransactions.set(key, tx)
    }
  }

  // Sort by timestamp (descending)
  return Array.from(uniqueTransactions.values())
    .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0))
    .slice(0, config.transactionsPerChain) // Limit to transactionsPerChain
}

/**
 * Merge new transactions with existing transactions
 */
function mergeTransactions(
  existing: LocalTransactionDataSource[],
  newTransactions: LocalTransactionDataSource[],
  config: Config
): LocalTransactionDataSource[] {
  if (!config.incrementalUpdate) {
    return newTransactions
  }

  // Create a map of existing transactions by id and chainId
  const existingMap = new Map<string, LocalTransactionDataSource>()
  for (const tx of existing) {
    const key = `${tx.id}_${tx.chainId}`
    existingMap.set(key, tx)
  }

  // Add or update with new transactions
  for (const tx of newTransactions) {
    const key = `${tx.id}_${tx.chainId}`
    // Only update if transaction is newer or doesn't exist
    const existingTx = existingMap.get(key)
    if (!existingTx || (tx.timestamp || 0) > (existingTx.timestamp || 0)) {
      existingMap.set(key, tx)
    }
  }

  // Convert back to array, normalize legacy rows, and sort by timestamp (descending)
  return Array.from(existingMap.values())
    .map(normalizeLocalTransactionDataSourceRow)
    .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0))
}

/**
 * Get enabled chains from config
 */
function getEnabledChains(config: Config): Chain[] {
  const enabledChains: Chain[] = []

  if (!config.chains) {
    // If no chains config, use all supported chains
    return Object.values(CHAIN_ID_TO_CHAIN) as Chain[]
  }

  for (const [chainName, chainConfig] of Object.entries(config.chains)) {
    const isEnabled = typeof chainConfig === 'boolean' ? chainConfig : chainConfig.enabled
    if (isEnabled) {
      const chain = chainName as Chain
      const chainId = getChainId(chain)
      if (chainId in CHAIN_ID_TO_CHAIN) {
        enabledChains.push(chain)
      }
    }
  }

  // Sort by priority if available
  enabledChains.sort((a, b) => {
    const aConfig = config.chains?.[a]
    const bConfig = config.chains?.[b]
    const aPriority = typeof aConfig === 'boolean' ? 999 : aConfig?.priority || 999
    const bPriority = typeof bConfig === 'boolean' ? 999 : bConfig?.priority || 999
    return aPriority - bPriority
  })

  return enabledChains
}

/**
 * Main function
 */
async function main() {
  getLogger().info('Starting local transactions data generation...')
  const config = loadConfig()
  const systemNow = getCurrentTimestamp()
  const systemNowUnix = Math.floor(systemNow / 1000)
  getLogger().info(`Configuration: batchSize=${config.batchSize}, delay=${config.delayBetweenBatches}ms, incremental=${config.incrementalUpdate}, maxDays=${config.maxDays}`)
  getLogger().info(`System time: ${systemNowUnix} (${new Date(systemNow).toISOString()})`)

  // Load existing data
  const existingTransactions = loadExistingData()
  getLogger().info(`Loaded ${existingTransactions.length} existing transactions`)

  // Get enabled chains
  const enabledChains = getEnabledChains(config)
  getLogger().info(`Processing ${enabledChains.length} chains`)

  // Initialize progress bar
  let progressBar: any = null
  if (config.progressBar && cliProgress) {
    progressBar = new cliProgress.SingleBar({
      format: 'Progress |{bar}| {percentage}% | {value}/{total} chains | ETA: {eta}s | ',
      barCompleteChar: '\u2588',
      barIncompleteChar: '\u2591',
      hideCursor: true,
    })
    progressBar.start(enabledChains.length, 0)
  }

  const allTransactions: LocalTransactionDataSource[] = []
  let processedCount = 0
  let errorCount = 0

  // Process chains in batches
  for (let i = 0; i < enabledChains.length; i += config.batchSize) {
    const batch = enabledChains.slice(i, i + config.batchSize)
    const batchPromises = batch.map(async (chain) => {
      try {
        const transactions = await fetchTransactionsForChain(chain, config)
        return { chain, transactions, error: null }
      } catch (error) {
        getLogger().warn(`Failed to fetch transactions for ${chain}: ${error instanceof Error ? error.message : String(error)}`)
        return { chain, transactions: [], error: error instanceof Error ? error.message : String(error) }
      }
    })

    const batchResults = await Promise.all(batchPromises)

    for (const result of batchResults) {
      processedCount++
      if (result.error) {
        errorCount++
      } else {
        allTransactions.push(...result.transactions)
        getLogger().debug(`Fetched ${result.transactions.length} transactions for ${result.chain}`)
      }

      if (progressBar) {
        progressBar.update(processedCount)
      }
    }

    // Delay between batches
    if (i + config.batchSize < enabledChains.length) {
      await new Promise((resolve) => setTimeout(resolve, config.delayBetweenBatches))
    }
  }

  if (progressBar) {
    progressBar.stop()
  }

  // Merge with existing data
  const mergedTransactions = mergeTransactions(existingTransactions, allTransactions, config)

  // Save to file
  getLogger().info(`Saving ${mergedTransactions.length} transactions to ${LOCAL_TRANSACTIONS_PATH}`)
  fs.writeFileSync(LOCAL_TRANSACTIONS_PATH, JSON.stringify(mergedTransactions, null, 2))

  // Log statistics
  getLogger().info('\n=== Statistics ===')
  getLogger().info(`Total chains processed: ${enabledChains.length}`)
  getLogger().info(`Chains with data: ${enabledChains.length - errorCount}`)
  getLogger().info(`Chains with errors: ${errorCount}`)
  getLogger().info(`Total transactions: ${mergedTransactions.length}`)
  getLogger().info(`New transactions: ${allTransactions.length}`)
  getLogger().info(`Existing transactions: ${existingTransactions.length}`)

  // Statistics by chain
  const chainStats: Record<string, number> = {}
  for (const tx of mergedTransactions) {
    const chainKey = tx.chain || `chain_${tx.chainId}`
    chainStats[chainKey] = (chainStats[chainKey] || 0) + 1
  }

  getLogger().info('\nBy chain:')
  for (const [chain, count] of Object.entries(chainStats).sort((a, b) => b[1] - a[1])) {
    getLogger().info(`  ${chain}: ${count} transactions`)
  }
  getLogger().info('==================\n')

  getLogger().info('Local transactions data generation completed!')
}

// Run main function
main().catch((error) => {
  getLogger().error('Failed to generate local transactions data:', error)
  process.exit(1)
})

