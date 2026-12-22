/**
 * NFT External API Service - Reservoir Integration
 *
 * Fetches NFT collections from Reservoir API when local data is empty.
 * @see https://nft.reservoir.tools/reference/getcollectionsv7
 * Env: RESERVOIR_API_KEY (optional, for higher rate limits)
 */

import { Chain } from '../../types/chain.js'
import type { NFTCollectionDataSourceStructure } from '../../types/dataSource.types.js'
import { getLogger } from '../../utils/logger.js'

const RESERVOIR_BASE = 'https://api.reservoir.tools'

/** Reservoir chain mapping */
const CHAIN_TO_RESERVOIR: Partial<Record<Chain, string>> = {
  [Chain.Ethereum]: 'ethereum',
  [Chain.Polygon]: 'polygon',
  [Chain.Arbitrum]: 'arbitrum',
  [Chain.Optimism]: 'optimism',
  [Chain.Base]: 'base',
  [Chain.Bnb]: 'bnb',
  [Chain.Avalanche]: 'avalanche',
  [Chain.Blast]: 'blast',
  [Chain.Zora]: 'zora',
  [Chain.Zksync]: 'zksync',
  [Chain.Celo]: 'celo',
}

interface ReservoirCollectionItem {
  id?: string
  name?: string
  description?: string
  image?: string
  floorAsk?: { price?: { amount?: { decimal?: number }; currency?: { symbol?: string } } }
  volume?: { '1day'?: number; '7day'?: number; '30day'?: number; all?: number }
  tokenCount?: number
  ownerCount?: number
  contract?: string
}

interface ReservoirCollectionsResponse {
  collections?: ReservoirCollectionItem[]
  continuation?: string
}

function toNftCollectionDataSource(
  item: ReservoirCollectionItem,
  _chain: Chain
): NFTCollectionDataSourceStructure {
  const floorValue = item.floorAsk?.price?.amount?.decimal
  const currency = item.floorAsk?.price?.currency?.symbol ?? 'ETH'
  const vol = item.volume
  const totalVol = vol?.all ?? vol?.['30day'] ?? vol?.['7day'] ?? vol?.['1day']

  return {
    id: item.id ?? item.contract ?? '',
    name: item.name ?? undefined,
    description: item.description ?? undefined,
    imageUrl: item.image ?? undefined,
    address: item.contract ?? undefined,
    floorPrice:
      floorValue != null && !isNaN(floorValue)
        ? { value: floorValue, currency }
        : undefined,
    totalSupply: item.tokenCount ?? undefined,
    owners: item.ownerCount ?? undefined,
    totalVolume:
      totalVol != null && !isNaN(totalVol)
        ? { value: totalVol, currency: 'USD' }
        : undefined,
  }
}

/**
 * Fetch a single collection's volume from Reservoir by chain and address
 * Used for NftCollectionMarket.volume(duration) resolution
 */
export async function fetchReservoirCollectionVolume(
  chain: Chain,
  collectionAddress: string,
  durationKey: '1day' | '7day' | '30day' | 'all'
): Promise<{ value: number; currency: string } | null> {
  const chainParam = CHAIN_TO_RESERVOIR[chain]
  if (!chainParam || !collectionAddress) {return null}

  const params = new URLSearchParams()
  params.set('limit', '1')
  params.set('chain', chainParam)
  params.set('id', collectionAddress)
  params.set('includeAttributes', 'false')

  const url = `${RESERVOIR_BASE}/collections/v7?${params.toString()}`
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'x-api-key': process.env.RESERVOIR_API_KEY ?? '',
  }
  if (!headers['x-api-key']) {delete headers['x-api-key']}

  try {
    const res = await fetch(url, {
      headers: Object.keys(headers).length ? headers : undefined,
      signal: AbortSignal.timeout(10000),
    })
    if (!res.ok) {return null}
    const json = (await res.json()) as ReservoirCollectionsResponse
    const item = json.collections?.[0]
    const vol = item?.volume
    if (!vol) {return null}

    const raw =
      durationKey === '1day'
        ? vol['1day']
        : durationKey === '7day'
          ? vol['7day']
          : durationKey === '30day'
            ? vol['30day']
            : vol.all ?? vol['30day'] ?? vol['7day'] ?? vol['1day']

    if (raw == null || typeof raw !== 'number' || isNaN(raw) || raw < 0) {return null}
    return { value: raw, currency: 'USD' }
  } catch {
    return null
  }
}

/**
 * Returns empty array if API fails or chain not supported
 */
export async function fetchReservoirCollections(
  chain: Chain,
  options?: {
    limit?: number
    continuation?: string
    addresses?: string[]
    nameQuery?: string
  }
): Promise<{
  collections: NFTCollectionDataSourceStructure[]
  continuation?: string
}> {
  const chainParam = CHAIN_TO_RESERVOIR[chain]
  if (!chainParam) {
    getLogger().debug('nftExternalApi: Chain not supported by Reservoir', { chain })
    return { collections: [] }
  }

  const limit = Math.min(options?.limit ?? 20, 100)
  const params = new URLSearchParams()
  params.set('limit', String(limit))
  params.set('chain', chainParam)
  if (options?.continuation) {params.set('continuation', options.continuation)}
  if (options?.addresses?.length) {
    params.set('id', options.addresses.join(','))
  }
  if (options?.nameQuery) {
    params.set('name', options.nameQuery)
  }
  params.set('includeAttributes', 'false')
  params.set('sortBy', 'allTimeVolume')

  const url = `${RESERVOIR_BASE}/collections/v7?${params.toString()}`
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'x-api-key': process.env.RESERVOIR_API_KEY ?? '',
  }
  if (!headers['x-api-key']) {delete headers['x-api-key']}

  try {
    const res = await fetch(url, {
      headers: Object.keys(headers).length ? headers : undefined,
      signal: AbortSignal.timeout(10000),
    })

    if (!res.ok) {
      getLogger().warn('nftExternalApi: Reservoir API error', {
        status: res.status,
        chain,
        url,
      })
      return { collections: [] }
    }

    const json = (await res.json()) as ReservoirCollectionsResponse
    const items = json.collections ?? []
    const collections = items.map((item) => toNftCollectionDataSource(item, chain))

    return {
      collections,
      continuation: json.continuation,
    }
  } catch (error) {
    getLogger().warn('nftExternalApi: Fetch failed', {
      chain,
      error: error instanceof Error ? error.message : String(error),
    })
    return { collections: [] }
  }
}
