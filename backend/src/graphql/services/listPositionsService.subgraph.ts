/**
 * List Positions Service - External Subgraph
 *
 * 统一从外部 Subgraph 获取仓位列表数据，供 listPositionsService 在本地数据为空时作为回退使用。
 * 主流程使用本地数据（getLocalPoolsByChainId 构建 V2 仓位），不依赖本文件。
 *
 * Fetches position list data from external Subgraph (Apollo/GraphQL).
 * ListPositions flow uses local data first; this module is for fallback when external data is needed.
 */

import {
  Position,
  PositionStatus,
  ProtocolVersion,
} from '@uniswap/client-pools/dist/pools/v1/types_pb.js'
import { getChainFromChainId, isTestnetChainId } from '../../constants/chainAddresses.js'
import {
  LIST_V2_POSITIONS_QUERY,
  LIST_V3_POSITIONS_QUERY,
  LIST_V4_POSITIONS_QUERY,
} from '../../graphql/queries/poolQueries.js'
import type { ListPositionsConfig } from '../../services/config/listPositionsConfig.js'
import { ProtocolVersion as ProtocolVersionEnum } from '../../types/graphql.js'
import { getLogger } from '../../utils/logger.js'
import { withRpcOperationTimeout } from '../../utils/rpcOperationTimeout.js'
import type { ChainApolloClientOptions } from '../chainApolloClientOptionsFromContext.js'
import { createChainApolloClient } from '../client.js'
import { retryWithBackoff } from '../utils/retry.js'
import { AddressValidator } from '../utils/validation.js'
import {
  buildV2PositionProto,
  buildV3PositionProto,
  buildV4PositionProto,
  normalizeFeeTier,
} from './positionProtoBuilders.js'
import { resolveTokenDisplayInfo } from './tokenDisplayResolver.js'

/** Determine position status based on position data */
export function getPositionStatus(position: Position): PositionStatus {
  const positionAny = position as unknown as Record<string, unknown>
  if (positionAny.status !== undefined && positionAny.status !== null) {
    return positionAny.status as PositionStatus
  }
  if (positionAny.v3Position) {
    const v3Position = positionAny.v3Position as Record<string, unknown>
    const liquidity = v3Position.liquidity
    const liquidityValue =
      typeof liquidity === 'string'
        ? parseFloat(liquidity)
        : typeof liquidity === 'number'
        ? liquidity
        : 0
    if (liquidityValue <= 0) {
      return 2 as PositionStatus
    }
    const depositedToken0 =
      typeof v3Position.depositedToken0 === 'string' ? parseFloat(v3Position.depositedToken0) : 0
    const withdrawnToken0 =
      typeof v3Position.withdrawnToken0 === 'string' ? parseFloat(v3Position.withdrawnToken0) : 0
    const depositedToken1 =
      typeof v3Position.depositedToken1 === 'string' ? parseFloat(v3Position.depositedToken1) : 0
    const withdrawnToken1 =
      typeof v3Position.withdrawnToken1 === 'string' ? parseFloat(v3Position.withdrawnToken1) : 0
    if (
      depositedToken0 > 0 &&
      Math.abs(depositedToken0 - withdrawnToken0) / depositedToken0 < 0.01 &&
      depositedToken1 > 0 &&
      Math.abs(depositedToken1 - withdrawnToken1) / depositedToken1 < 0.01
    ) {
      return 2 as PositionStatus
    }
    return 0 as PositionStatus
  }
  if (positionAny.v2Position) {
    const v2Position = positionAny.v2Position as Record<string, unknown>
    const pair = v2Position.pair as Record<string, unknown>
    const reserveUSD =
      typeof pair.reserveUSD === 'string'
        ? parseFloat(pair.reserveUSD)
        : typeof pair.reserveUSD === 'number'
        ? pair.reserveUSD
        : 0
    if (reserveUSD <= 0) {
      return 2 as PositionStatus
    }
    return 0 as PositionStatus
  }
  if (positionAny.v4Position) {
    return 0 as PositionStatus
  }
  return -1 as PositionStatus
}

/** Check if position should be considered hidden */
export function isPositionHidden(position: Position): boolean {
  const positionAny = position as unknown as Record<string, unknown>
  if (positionAny.hidden !== undefined) {
    return Boolean(positionAny.hidden)
  }
  if (positionAny.v2Position) {
    const v2Position = positionAny.v2Position as Record<string, unknown>
    const pair = v2Position.pair as Record<string, unknown>
    const reserveUSD =
      typeof pair.reserveUSD === 'string'
        ? parseFloat(pair.reserveUSD)
        : typeof pair.reserveUSD === 'number'
        ? pair.reserveUSD
        : 0
    return reserveUSD <= 0
  }
  if (positionAny.v3Position) {
    const v3Position = positionAny.v3Position as Record<string, unknown>
    const liquidity = v3Position.liquidity
    const liquidityValue =
      typeof liquidity === 'string'
        ? parseFloat(liquidity)
        : typeof liquidity === 'number'
        ? liquidity
        : 0
    return liquidityValue <= 0
  }
  return false
}

interface SubgraphV2PositionsListData {
  pairs: Array<{
    id: string
    token0: {
      id: string
      symbol?: string | null
      name?: string | null
      decimals?: string | number | null
    } | null
    token1: {
      id: string
      symbol?: string | null
      name?: string | null
      decimals?: string | number | null
    } | null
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
      token0: {
        id: string
        symbol?: string | null
        name?: string | null
        decimals?: string | number | null
      } | null
      token1: {
        id: string
        symbol?: string | null
        name?: string | null
        decimals?: string | number | null
      } | null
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
  config: ListPositionsConfig,
): Position | null {
  if (!pair || !pair.token0 || !pair.token1) {
    return null
  }
  if (config.enableValidation) {
    const addressRegex = /^0x[a-fA-F0-9]{40}$/
    if (
      !addressRegex.test(pair.id) ||
      !addressRegex.test(pair.token0.id) ||
      !addressRegex.test(pair.token1.id)
    ) {
      return null
    }
  }
  const token0Display = resolveTokenDisplayInfo(
    pair.token0.id,
    pair.token0.symbol,
    pair.token0.name,
    chainId,
  )
  const token1Display = resolveTokenDisplayInfo(
    pair.token1.id,
    pair.token1.symbol,
    pair.token1.name,
    chainId,
  )
  return buildV2PositionProto({
    chainId,
    owner,
    pairAddress: pair.id,
    pair: {
      ...pair,
      token0: { ...pair.token0, ...token0Display },
      token1: { ...pair.token1, ...token1Display },
    },
  })
}

function convertV3PositionToListPosition(
  positionData: SubgraphV3PositionsListData['positions'][0],
  chainId: number,
  config: ListPositionsConfig,
): Position | null {
  if (
    !positionData ||
    !positionData.pool ||
    !positionData.pool.token0 ||
    !positionData.pool.token1
  ) {
    return null
  }
  if (config.enableValidation) {
    const addressRegex = /^0x[a-fA-F0-9]{40}$/
    if (
      !addressRegex.test(positionData.owner) ||
      !addressRegex.test(positionData.pool.id) ||
      !addressRegex.test(positionData.pool.token0.id) ||
      !addressRegex.test(positionData.pool.token1.id)
    ) {
      return null
    }
  }
  const token0Display = resolveTokenDisplayInfo(
    positionData.pool.token0.id,
    positionData.pool.token0.symbol,
    positionData.pool.token0.name,
    chainId,
  )
  const token1Display = resolveTokenDisplayInfo(
    positionData.pool.token1.id,
    positionData.pool.token1.symbol,
    positionData.pool.token1.name,
    chainId,
  )
  return buildV3PositionProto({
    chainId,
    owner: positionData.owner,
    tokenId: positionData.tokenId,
    pool: {
      ...positionData.pool,
      token0: { ...positionData.pool.token0, ...token0Display },
      token1: { ...positionData.pool.token1, ...token1Display },
      feeTier: normalizeFeeTier(positionData.pool.feeTier),
      liquidity: '0',
      token0Price: '0',
      token1Price: '0',
    },
    tickLower: positionData.tickLower?.tickIdx ? String(positionData.tickLower.tickIdx) : undefined,
    tickUpper: positionData.tickUpper?.tickIdx ? String(positionData.tickUpper.tickIdx) : undefined,
    liquidity: positionData.liquidity,
    depositedToken0: positionData.depositedToken0,
    depositedToken1: positionData.depositedToken1,
    withdrawnToken0: positionData.withdrawnToken0,
    withdrawnToken1: positionData.withdrawnToken1,
    collectedFeesToken0: positionData.collectedFeesToken0,
    collectedFeesToken1: positionData.collectedFeesToken1,
  })
}

function convertV4PositionToListPosition(
  positionData: SubgraphV4PositionsListData['positions'][0],
  chainId: number,
  config: ListPositionsConfig,
): Position | null {
  if (!positionData) {
    return null
  }
  if (config.enableValidation) {
    const addressRegex = /^0x[a-fA-F0-9]{40}$/
    if (!addressRegex.test(positionData.owner)) {
      return null
    }
  }
  return buildV4PositionProto({
    chainId,
    owner: positionData.owner,
    tokenId: positionData.tokenId,
    origin: positionData.origin,
    createdAtTimestamp: positionData.createdAtTimestamp,
  })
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
  clientOptions?: ChainApolloClientOptions,
): Promise<Position[]> {
  const allPositions: Position[] = []
  let skip = 0
  if (pageToken) {
    const match = pageToken.match(/page_(\d+)_(\d+)/)
    if (match) {
      skip = parseInt(match[2], 10)
    }
  }

  const queryV2 = protocolVersions.length === 0 || protocolVersions.includes(ProtocolVersion.V2)
  const queryV3 = protocolVersions.length === 0 || protocolVersions.includes(ProtocolVersion.V3)
  const queryV4 = protocolVersions.length === 0 || protocolVersions.includes(ProtocolVersion.V4)

  for (const chainId of chainIds.length > 0 ? chainIds : [1]) {
    const chain = getChainFromChainId(chainId)
    if (!chain) {
      continue
    }
    if (config.filterTestnets && isTestnetChainId(chainId)) {
      continue
    }

    try {
      const validatedChain = AddressValidator.validateChain(chain, 'chain')

      if (queryV2) {
        try {
          const chainClient = createChainApolloClient(
            validatedChain,
            ProtocolVersionEnum.V2,
            clientOptions,
          )
          const result = await retryWithBackoff(
            () =>
              withRpcOperationTimeout(
                chainClient.query<SubgraphV2PositionsListData>({
                  query: LIST_V2_POSITIONS_QUERY,
                  variables: {
                    first: pageSize * 2,
                    skip,
                    orderBy: 'reserveUSD',
                    orderDirection: 'desc',
                  },
                  fetchPolicy: 'network-only',
                }),
                config.subgraphTimeout,
                'ListPositions V2 subgraph',
              ),
            { maxAttempts: 3, initialDelay: 500, maxDelay: 3000 },
          ).catch(() => null)
          if (result?.data?.pairs) {
            for (const pair of result.data.pairs) {
              const pos = convertV2PairToPosition(pair, chainId, owner, config)
              if (pos) {
                allPositions.push(pos)
              }
            }
          }
        } catch {
          // ignore
        }
      }

      if (queryV3) {
        try {
          const chainClient = createChainApolloClient(
            validatedChain,
            ProtocolVersionEnum.V3,
            clientOptions,
          )
          const result = await retryWithBackoff(
            () =>
              withRpcOperationTimeout(
                chainClient.query<SubgraphV3PositionsListData>({
                  query: LIST_V3_POSITIONS_QUERY,
                  variables: { owner: owner.toLowerCase(), first: pageSize * 2, skip },
                  fetchPolicy: 'network-only',
                }),
                config.subgraphTimeout,
                'ListPositions V3 subgraph',
              ),
            { maxAttempts: 3, initialDelay: 500, maxDelay: 3000 },
          ).catch(() => null)
          if (result?.data?.positions) {
            for (const p of result.data.positions) {
              const pos = convertV3PositionToListPosition(p, chainId, config)
              if (pos) {
                allPositions.push(pos)
              }
            }
          }
        } catch {
          // ignore
        }
      }

      if (queryV4) {
        try {
          const chainClient = createChainApolloClient(
            validatedChain,
            ProtocolVersionEnum.V4,
            clientOptions,
          )
          const result = await retryWithBackoff(
            () =>
              withRpcOperationTimeout(
                chainClient.query<SubgraphV4PositionsListData>({
                  query: LIST_V4_POSITIONS_QUERY,
                  variables: { owner: owner.toLowerCase(), first: pageSize * 2, skip },
                  fetchPolicy: 'network-only',
                }),
                config.subgraphTimeout,
                'ListPositions V4 subgraph',
              ),
            { maxAttempts: 3, initialDelay: 500, maxDelay: 3000 },
          ).catch(() => null)
          if (result?.data?.positions) {
            for (const p of result.data.positions) {
              const pos = convertV4PositionToListPosition(p, chainId, config)
              if (pos) {
                allPositions.push(pos)
              }
            }
          }
        } catch {
          // ignore
        }
      }
    } catch (error) {
      if (config.enableDetailedLogging) {
        getLogger().debug('ListPositions subgraph: Query error for chain', {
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
    getLogger().debug('ListPositions subgraph: Fetched positions', {
      owner,
      chainIds,
      totalPositions: allPositions.length,
      paginatedPositions: paginated.length,
    })
  }
  return paginated
}
