/**
 * NFT Floor Price Service
 *
 * Fetches NFT collection floor price percent change from:
 * 1. Local data source (floorPricePercentChange in collection)
 * 2. Reservoir API (when RESERVOIR_API_KEY is set)
 */

import axios from 'axios'
import { getLogger } from '../../utils/logger.js'
import type { Chain } from '../../types/chain.js'
import { Chain as ChainEnum } from '../../types/chain.js'
import type { Currency, HistoryDuration } from '../../types/graphql.js'
import { HistoryDuration as HistoryDurationEnum } from '../../types/graphql.js'
import type { NFTCollectionDataSourceStructure } from '../../types/dataSource.types.js'
import { getCurrentTimestamp } from '../../services/time-helpers/index.js'

/** Chain → Reservoir API chain identifier (lowercase) */
const CHAIN_TO_RESERVOIR: Partial<Record<Chain, string>> = {
  [ChainEnum.Ethereum]: 'ethereum',
  [ChainEnum.Polygon]: 'polygon',
  [ChainEnum.Arbitrum]: 'arbitrum',
  [ChainEnum.Optimism]: 'optimism',
  [ChainEnum.Base]: 'base',
  [ChainEnum.Avalanche]: 'avalanche',
  [ChainEnum.Bnb]: 'bsc',
  [ChainEnum.Zora]: 'zora',
  [ChainEnum.Blast]: 'blast',
}

const RESERVOIR_BASE_URL = 'https://api.reservoir.tools'

export interface FloorPricePercentChangeResult {
  value: number
  currency: Currency
  timestamp?: number
}

/**
 * Get floor price percent change from local collection data
 */
function getFromLocalData(
  localCollection: NFTCollectionDataSourceStructure,
  duration: HistoryDuration
): number | null {
  const fppc = localCollection.floorPricePercentChange
  if (!fppc) {return null}

  let value: number | undefined
  switch (duration) {
    case HistoryDurationEnum.Day:
      value = fppc.day ?? fppc.value
      break
    case HistoryDurationEnum.Week:
      value = fppc.week ?? fppc.value
      break
    case HistoryDurationEnum.Month:
      value = fppc.month ?? fppc.value
      break
    default:
      value = fppc.value
  }

  if (value === undefined || value === null || isNaN(value) || !isFinite(value)) {
    return null
  }
  return value
}

/**
 * Fetch floor price percent change from Reservoir API
 * Collection format: {chain}:{address} e.g. ethereum:0xbc4ca0eda7647a8ab7c2061c2e118a18a936f13d
 */
async function fetchFromReservoir(
  chain: Chain,
  collectionAddress: string,
  duration: HistoryDuration
): Promise<number | null> {
  const apiKey = process.env.RESERVOIR_API_KEY
  if (!apiKey) {
    getLogger().debug('NFT Floor Price: RESERVOIR_API_KEY not set, skipping API fetch')
    return null
  }

  const reservoirChain = CHAIN_TO_RESERVOIR[chain]
  if (!reservoirChain) {
    getLogger().debug('NFT Floor Price: Chain not supported by Reservoir', { chain })
    return null
  }

  const collectionId = `${reservoirChain}:${collectionAddress.toLowerCase()}`

  try {
    const url = `${RESERVOIR_BASE_URL}/collections/v7`
    const response = await axios.get(url, {
      params: {
        id: collectionId,
      },
      headers: {
        'x-api-key': apiKey,
        Accept: 'application/json',
      },
      timeout: 10000,
    })

    const collections = response.data?.collections
    if (!Array.isArray(collections) || collections.length === 0) {
      return null
    }

    const collection = collections[0]

    // Reservoir may return floorChange1d, floorChange1w, floorChange1m (as strings, e.g. "5.23" for 5.23%)
    let changeValue: number | null = null
    if (duration === HistoryDurationEnum.Day && collection.floorChange1d != null) {
      changeValue = parseFloat(String(collection.floorChange1d))
    } else if (duration === HistoryDurationEnum.Week && collection.floorChange1w != null) {
      changeValue = parseFloat(String(collection.floorChange1w))
    } else if (duration === HistoryDurationEnum.Month && collection.floorChange1m != null) {
      changeValue = parseFloat(String(collection.floorChange1m))
    }

    if (changeValue !== null && !isNaN(changeValue) && isFinite(changeValue)) {
      getLogger().debug('NFT Floor Price: Fetched from Reservoir', {
        collectionId,
        duration,
        value: changeValue,
      })
      return changeValue
    }

    return null
  } catch (error) {
    getLogger().debug('NFT Floor Price: Reservoir API error', {
      collectionId,
      error: error instanceof Error ? error.message : String(error),
    })
    return null
  }
}

/**
 * Get NFT collection floor price percent change
 * Priority: 1) Local data 2) Reservoir API
 */
export async function getNftFloorPricePercentChange(
  chain: Chain,
  collectionAddress: string,
  duration: HistoryDuration,
  currency: Currency,
  localCollection?: NFTCollectionDataSourceStructure | null
): Promise<FloorPricePercentChangeResult | null> {
  const lowerAddress = collectionAddress.toLowerCase()

  // 1. Try local data first
  if (localCollection) {
    const localValue = getFromLocalData(localCollection, duration)
    if (localValue !== null) {
      const now = Math.floor(getCurrentTimestamp() / 1000)
      return {
        value: localValue,
        currency,
        timestamp: now,
      }
    }
  }

  // 2. Try Reservoir API
  const apiValue = await fetchFromReservoir(chain, lowerAddress, duration)
  if (apiValue !== null) {
    const now = Math.floor(getCurrentTimestamp() / 1000)
    return {
      value: apiValue,
      currency,
      timestamp: now,
    }
  }

  return null
}
