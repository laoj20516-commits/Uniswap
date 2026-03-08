/**
 * List Positions Service - External Subgraph
 *
 * 统一从外部 Subgraph 获取仓位列表数据，供 listPositionsService 在本地数据为空时作为回退使用。
 * 主流程使用本地数据（getLocalPoolsByChainId 构建 V2 仓位），不依赖本文件。
 *
 * Fetches position list data from external Subgraph (Apollo/GraphQL).
 * ListPositions flow uses local data first; this module is for fallback when external data is needed.
 */

import logger from '../../utils/logger.js'
import { createChainApolloClient, type ChainApolloClientOptions } from '../client.js'
import type { Maybe } from '../../constants/chainAddresses.js'
import { getChainFromChainId, isTestnetChainId } from '../../constants/chainAddresses.js'
import { AddressValidator } from '../utils/validation.js'
import { currencyFromChainAndAddress, isNativeCurrency } from '../utils/currencyResolver.js'
import { CacheKeys } from '../utils/CacheKeyBuilder.js'
import { getCached, hasCached } from '../utils/graphQLcache.js'
import { getLocalToken } from './localDataService.js'
import {
  LIST_V2_POSITIONS_QUERY,
  LIST_V3_POSITIONS_QUERY,
  LIST_V4_POSITIONS_QUERY,
} from '../../graphql/queries/poolQueries.js'
import { retryWithBackoff } from '../utils/retry.js'
import { Position, ProtocolVersion, PositionStatus } from '@uniswap/client-pools/dist/pools/v1/types_pb.js'
import { ProtocolVersion as ProtocolVersionEnum } from '../../types/graphql.js'
import type { ListPositionsConfig } from '../../services/config/listPositionsConfig.js'

/** Determine position status based on position data */
export function getPositionStatus(position: Position): PositionStatus {
  const positionAny = position as unknown as Record<string, unknown>
  if (positionAny.status !== undefined && positionAny.status !== null) {
    return positionAny.status as PositionStatus
  }
  if (positionAny.v3Position) {
    const v3Position = positionAny.v3Position as Record<string, unknown>
    const liquidity = v3Position.liquidity
    const liquidityValue = typeof liquidity === 'string' ? parseFloat(liquidity) : typeof liquidity === 'number' ? liquidity : 0
    if (liquidityValue <= 0) return 2 as PositionStatus
    const depositedToken0 = typeof v3Position.depositedToken0 === 'string' ? parseFloat(v3Position.depositedToken0) : 0
    const withdrawnToken0 = typeof v3Position.withdrawnToken0 === 'string' ? parseFloat(v3Position.withdrawnToken0) : 0
    const depositedToken1 = typeof v3Position.depositedToken1 === 'string' ? parseFloat(v3Position.depositedToken1) : 0
    const withdrawnToken1 = typeof v3Position.withdrawnToken1 === 'string' ? parseFloat(v3Position.withdrawnToken1) : 0
    if (depositedToken0 > 0 && Math.abs(depositedToken0 - withdrawnToken0) / depositedToken0 < 0.01 &&
        depositedToken1 > 0 && Math.abs(depositedToken1 - withdrawnToken1) / depositedToken1 < 0.01) {
      return 2 as PositionStatus
    }
    return 0 as PositionStatus
  }
  if (positionAny.v2Position) {
    const v2Position = positionAny.v2Position as Record<string, unknown>
    const pair = v2Position.pair as Record<string, unknown>
    const reserveUSD = typeof pair.reserveUSD === 'string' ? parseFloat(pair.reserveUSD) : typeof pair.reserveUSD === 'number' ? pair.reserveUSD : 0
    if (reserveUSD <= 0) return 2 as PositionStatus
    return 0 as PositionStatus
  }
  if (positionAny.v4Position) return 0 as PositionStatus
  return -1 as PositionStatus
}

/** Check if position should be considered hidden */
export function isPositionHidden(position: Position): boolean {
  const positionAny = position as unknown as Record<string, unknown>
  if (positionAny.hidden !== undefined) return Boolean(positionAny.hidden)
  if (positionAny.v2Position) {
    const v2Position = positionAny.v2Position as Record<string, unknown>
    const pair = v2Position.pair as Record<string, unknown>
    const reserveUSD = typeof pair.reserveUSD === 'string' ? parseFloat(pair.reserveUSD) : typeof pair.reserveUSD === 'number' ? pair.reserveUSD : 0
    return reserveUSD <= 0
  }
  if (positionAny.v3Position) {
    const v3Position = positionAny.v3Position as Record<string, unknown>
    const liquidity = v3Position.liquidity
    const liquidityValue = typeof liquidity === 'string' ? parseFloat(liquidity) : typeof liquidity === 'number' ? liquidity : 0
    return liquidityValue <= 0
  }
  return false
}

function ensureTokenDisplayInfo(
  tokenId: string,
  symbol: Maybe<string>,
  name: Maybe<string>,
  chainId: number
): { symbol: string; name: string } {
  const chain = getChainFromChainId(chainId)
  if (chain) {
    try {
      // ✅ 先解析为 Currency，再按 isNativeCurrency 精准分支；缓存键镜像请求：原生用空地址，与 CacheKeys.token() 约定一致
      const currency = currencyFromChainAndAddress(chain, tokenId)
      const addressForGraphQLCache =
        (currency !== null && isNativeCurrency(currency))
          ? ''
          : (AddressValidator.normalizeToken(chain, tokenId) || AddressValidator.normalizeNative(chain, tokenId) || tokenId)
      const graphQLCacheKey = CacheKeys.token({ chain, address: addressForGraphQLCache })
      if (hasCached(graphQLCacheKey)) {
        const cachedToken = getCached<Record<string, unknown>>(graphQLCacheKey)
        if (cachedToken) {
          const cachedSymbol = (cachedToken.symbol as string)?.trim() || ''
          const cachedName = (cachedToken.name as string)?.trim() || ''
          if (cachedSymbol || cachedName) {
            return { symbol: cachedSymbol || cachedName || symbol?.trim() || '', name: cachedName || cachedSymbol || name?.trim() || '' }
          }
        }
      }
    } catch {
      // ignore
    }
    // ✅ 仅 chain 时只传 chain，否则传 (chain, tokenId)
    const addressPart = typeof tokenId === 'string' && tokenId.includes(':') ? tokenId.split(':')[1] : tokenId
    const localToken = AddressValidator.isChainOnlyForLookup(addressPart) ? getLocalToken(chain) : getLocalToken(chain, addressPart)
    if (localToken) {
      const localSymbol = localToken.symbol?.trim() || ''
      const localName = localToken.name?.trim() || ''
      if (localSymbol || localName) {
        return { symbol: localSymbol || localName || symbol?.trim() || '', name: localName || localSymbol || name?.trim() || '' }
      }
    }
  }
  const symbolValue = symbol?.trim() || ''
  const nameValue = name?.trim() || ''
  if (!symbolValue && !nameValue) {
    const addressSuffix = tokenId.slice(-6).toUpperCase()
    return { symbol: addressSuffix, name: `Token ${addressSuffix}` }
  }
  if (!symbolValue && nameValue) return { symbol: nameValue, name: nameValue }
  if (symbolValue && !nameValue) return { symbol: symbolValue, name: symbolValue }
  return { symbol: symbolValue, name: nameValue }
}

interface SubgraphV2PositionsListData {
  pairs: Array<{
    id: string
    token0: { id: string; symbol?: string | null; name?: string | null; decimals?: string | number | null } | null
    token1: { id: string; symbol?: string | null; name?: string | null; decimals?: string | number | null } | null
    reserve0?: string | null
    reserve1?: string | null
    reserveUSD?: string | null
    reserveETH?: string | null
    totalSupply?: string | null
    createdAtTimestamp?: string | number | null
    createdAtBlockNumber?: string | number | null
  }>
}

interface SubgraphV3PositionsListData {
  positions: Array<{
    id: string
    tokenId: string
    owner: string
    tickLower?: { tickIdx?: string | number | null } | null
    tickUpper?: { tickIdx?: string | number | null } | null
    liquidity?: string | null
    pool: {
      id: string
      feeTier?: string | number | null
      token0: { id: string; symbol?: string | null; name?: string | null; decimals?: string | number | null } | null
      token1: { id: string; symbol?: string | null; name?: string | null; decimals?: string | number | null } | null
      sqrtPrice?: string | null
      tick?: string | number | null
      totalValueLockedUSD?: string | null
      totalValueLockedToken0?: string | null
      totalValueLockedToken1?: string | null
    }
    depositedToken0?: string | null
    depositedToken1?: string | null
    withdrawnToken0?: string | null
    withdrawnToken1?: string | null
    collectedFeesToken0?: string | null
    collectedFeesToken1?: string | null
  }>
}

interface SubgraphV4PositionsListData {
  positions: Array<{
    id: string
    tokenId: string
    owner: string
    origin?: string | null
    createdAtTimestamp?: string | number | null
    pool?: { id: string; poolId?: string | null } | null
  }>
}

function convertV2PairToPosition(
  pair: SubgraphV2PositionsListData['pairs'][0],
  chainId: number,
  owner: string,
  config: ListPositionsConfig
): Position | null {
  if (!pair || !pair.token0 || !pair.token1) return null
  if (config.enableValidation) {
    const addressRegex = /^0x[a-fA-F0-9]{40}$/
    if (!addressRegex.test(pair.id) || !addressRegex.test(pair.token0.id) || !addressRegex.test(pair.token1.id)) return null
  }
  const position = new Position()
  const positionAny = position as unknown as Record<string, unknown>
  positionAny.chainId = chainId
  positionAny.protocolVersion = ProtocolVersion.V2
  positionAny.owner = owner
  positionAny.pairAddress = pair.id
  const token0Display = ensureTokenDisplayInfo(pair.token0.id, pair.token0.symbol, pair.token0.name, chainId)
  const token1Display = ensureTokenDisplayInfo(pair.token1.id, pair.token1.symbol, pair.token1.name, chainId)
  positionAny.v2Position = {
    pair: {
      id: pair.id,
      token0: { id: pair.token0.id, symbol: token0Display.symbol, name: token0Display.name, decimals: typeof pair.token0.decimals === 'string' ? parseInt(pair.token0.decimals, 10) : pair.token0.decimals || 18 },
      token1: { id: pair.token1.id, symbol: token1Display.symbol, name: token1Display.name, decimals: typeof pair.token1.decimals === 'string' ? parseInt(pair.token1.decimals, 10) : pair.token1.decimals || 18 },
      reserve0: pair.reserve0 || '0', reserve1: pair.reserve1 || '0', reserveUSD: pair.reserveUSD || '0',
      reserveETH: pair.reserveETH || '0', totalSupply: pair.totalSupply || '0',
      createdAtTimestamp: pair.createdAtTimestamp ? String(pair.createdAtTimestamp) : undefined,
      createdAtBlockNumber: pair.createdAtBlockNumber ? String(pair.createdAtBlockNumber) : undefined,
    },
  }
  return position
}

function convertV3PositionToListPosition(
  positionData: SubgraphV3PositionsListData['positions'][0],
  chainId: number,
  config: ListPositionsConfig
): Position | null {
  if (!positionData || !positionData.pool || !positionData.pool.token0 || !positionData.pool.token1) return null
  if (config.enableValidation) {
    const addressRegex = /^0x[a-fA-F0-9]{40}$/
    if (!addressRegex.test(positionData.owner) || !addressRegex.test(positionData.pool.id) ||
        !addressRegex.test(positionData.pool.token0.id) || !addressRegex.test(positionData.pool.token1.id)) return null
  }
  const position = new Position()
  const positionAny = position as unknown as Record<string, unknown>
  positionAny.chainId = chainId
  positionAny.protocolVersion = ProtocolVersion.V3
  positionAny.owner = positionData.owner
  positionAny.tokenId = positionData.tokenId
  const token0Display = ensureTokenDisplayInfo(positionData.pool.token0.id, positionData.pool.token0.symbol, positionData.pool.token0.name, chainId)
  const token1Display = ensureTokenDisplayInfo(positionData.pool.token1.id, positionData.pool.token1.symbol, positionData.pool.token1.name, chainId)
  const feeTier = (() => {
    if (!positionData.pool.feeTier) return undefined
    const v = typeof positionData.pool.feeTier === 'number' ? positionData.pool.feeTier : parseFloat(String(positionData.pool.feeTier))
    if (isNaN(v)) return undefined
    if (v < 1) { const r = v * 10000; return isNaN(r) ? undefined : String(Math.round(r)) }
    return String(Math.round(v))
  })()
  positionAny.v3Position = {
    tokenId: positionData.tokenId,
    pool: {
      id: positionData.pool.id,
      token0: { id: positionData.pool.token0.id, symbol: token0Display.symbol, name: token0Display.name, decimals: typeof positionData.pool.token0.decimals === 'string' ? parseInt(positionData.pool.token0.decimals, 10) : positionData.pool.token0.decimals || 18 },
      token1: { id: positionData.pool.token1.id, symbol: token1Display.symbol, name: token1Display.name, decimals: typeof positionData.pool.token1.decimals === 'string' ? parseInt(positionData.pool.token1.decimals, 10) : positionData.pool.token1.decimals || 18 },
      feeTier, liquidity: '0', sqrtPrice: positionData.pool.sqrtPrice || '0',
      tick: positionData.pool.tick ? String(positionData.pool.tick) : undefined, token0Price: '0', token1Price: '0',
      totalValueLockedToken0: positionData.pool.totalValueLockedToken0 || '0', totalValueLockedToken1: positionData.pool.totalValueLockedToken1 || '0',
      totalValueLockedUSD: positionData.pool.totalValueLockedUSD || '0',
    },
    tickLower: positionData.tickLower?.tickIdx ? String(positionData.tickLower.tickIdx) : undefined,
    tickUpper: positionData.tickUpper?.tickIdx ? String(positionData.tickUpper.tickIdx) : undefined,
    liquidity: positionData.liquidity || '0',
    depositedToken0: positionData.depositedToken0 || '0', depositedToken1: positionData.depositedToken1 || '0',
    withdrawnToken0: positionData.withdrawnToken0 || '0', withdrawnToken1: positionData.withdrawnToken1 || '0',
    collectedFeesToken0: positionData.collectedFeesToken0 || '0', collectedFeesToken1: positionData.collectedFeesToken1 || '0',
  }
  return position
}

function convertV4PositionToListPosition(
  positionData: SubgraphV4PositionsListData['positions'][0],
  chainId: number,
  config: ListPositionsConfig
): Position | null {
  if (!positionData) return null
  if (config.enableValidation) {
    const addressRegex = /^0x[a-fA-F0-9]{40}$/
    if (!addressRegex.test(positionData.owner)) return null
  }
  const position = new Position()
  const positionAny = position as unknown as Record<string, unknown>
  positionAny.chainId = chainId
  positionAny.protocolVersion = ProtocolVersion.V4
  positionAny.owner = positionData.owner
  positionAny.tokenId = positionData.tokenId
  positionAny.v4Position = {
    tokenId: positionData.tokenId,
    owner: positionData.owner,
    origin: positionData.origin || positionData.owner,
    createdAtTimestamp: positionData.createdAtTimestamp ? String(positionData.createdAtTimestamp) : undefined,
  }
  return position
}

/**
 * Fetch positions from external subgraph (V2, V3, V4).
 * Used as fallback when local data returns empty.
 * clientOptions: optional request-level options (e.g. queryTimeout from variables.subgraphQueryTimeout).
 */
export async function fetchPositionsFromSubgraph(
  owner: string,
  chainIds: number[],
  protocolVersions: ProtocolVersion[],
  positionStatuses: PositionStatus[],
  pageSize: number,
  pageToken: string,
  includeHidden: boolean,
  config: ListPositionsConfig,
  clientOptions?: ChainApolloClientOptions
): Promise<Position[]> {
  const allPositions: Position[] = []
  let skip = 0
  if (pageToken) {
    const match = pageToken.match(/page_(\d+)_(\d+)/)
    if (match) skip = parseInt(match[2], 10)
  }

  const queryV2 = protocolVersions.length === 0 || protocolVersions.includes(ProtocolVersion.V2)
  const queryV3 = protocolVersions.length === 0 || protocolVersions.includes(ProtocolVersion.V3)
  const queryV4 = protocolVersions.length === 0 || protocolVersions.includes(ProtocolVersion.V4)

  for (const chainId of chainIds.length > 0 ? chainIds : [1]) {
    const chain = getChainFromChainId(chainId)
    if (!chain) continue
    if (config.filterTestnets && isTestnetChainId(chainId)) continue

    try {
      const validatedChain = AddressValidator.validateChain(chain, 'chain')

      if (queryV2) {
        try {
          const chainClient = createChainApolloClient(validatedChain, ProtocolVersionEnum.V2, clientOptions)
          const result = await retryWithBackoff(
            () =>
              Promise.race([
                chainClient.query<SubgraphV2PositionsListData>({
                  query: LIST_V2_POSITIONS_QUERY,
                  variables: { first: pageSize * 2, skip, orderBy: 'reserveUSD', orderDirection: 'desc' },
                  fetchPolicy: 'network-only',
                }),
                new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Subgraph query timeout')), config.subgraphTimeout)),
              ]),
            { maxAttempts: 3, initialDelay: 500, maxDelay: 3000 }
          ).catch(() => null)
          if (result?.data?.pairs) {
            for (const pair of result.data.pairs) {
              const pos = convertV2PairToPosition(pair, chainId, owner, config)
              if (pos) allPositions.push(pos)
            }
          }
        } catch {
          // ignore
        }
      }

      if (queryV3) {
        try {
          const chainClient = createChainApolloClient(validatedChain, ProtocolVersionEnum.V3, clientOptions)
          const result = await retryWithBackoff(
            () =>
              Promise.race([
                chainClient.query<SubgraphV3PositionsListData>({
                  query: LIST_V3_POSITIONS_QUERY,
                  variables: { owner: owner.toLowerCase(), first: pageSize * 2, skip },
                  fetchPolicy: 'network-only',
                }),
                new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Subgraph query timeout')), config.subgraphTimeout)),
              ]),
            { maxAttempts: 3, initialDelay: 500, maxDelay: 3000 }
          ).catch(() => null)
          if (result?.data?.positions) {
            for (const p of result.data.positions) {
              const pos = convertV3PositionToListPosition(p, chainId, config)
              if (pos) allPositions.push(pos)
            }
          }
        } catch {
          // ignore
        }
      }

      if (queryV4) {
        try {
          const chainClient = createChainApolloClient(validatedChain, ProtocolVersionEnum.V4, clientOptions)
          const result = await retryWithBackoff(
            () =>
              Promise.race([
                chainClient.query<SubgraphV4PositionsListData>({
                  query: LIST_V4_POSITIONS_QUERY,
                  variables: { owner: owner.toLowerCase(), first: pageSize * 2, skip },
                  fetchPolicy: 'network-only',
                }),
                new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Subgraph query timeout')), config.subgraphTimeout)),
              ]),
            { maxAttempts: 3, initialDelay: 500, maxDelay: 3000 }
          ).catch(() => null)
          if (result?.data?.positions) {
            for (const p of result.data.positions) {
              const pos = convertV4PositionToListPosition(p, chainId, config)
              if (pos) allPositions.push(pos)
            }
          }
        } catch {
          // ignore
        }
      }
    } catch (error) {
      if (config.enableDetailedLogging) {
        logger.debug('ListPositions subgraph: Query error for chain', {
          chainId,
          error: error instanceof Error ? error.message : String(error),
        })
      }
    }
  }

  let filtered = allPositions
  if (positionStatuses.length > 0) {
    filtered = allPositions.filter((p) => positionStatuses.includes(getPositionStatus(p)))
  }
  if (!includeHidden) {
    filtered = filtered.filter((p) => !isPositionHidden(p))
  }
  const paginated = filtered.slice(skip, skip + pageSize)

  if (config.enableDetailedLogging) {
    logger.debug('ListPositions subgraph: Fetched positions', {
      owner,
      chainIds,
      totalPositions: allPositions.length,
      paginatedPositions: paginated.length,
    })
  }
  return paginated
}
