/**
 * Get Position Service - External Subgraph
 *
 * Shared subgraph fetcher for single position lookup.
 * Used by ConnectRPC getPositionService so the /v2 PoolsService path reuses the same
 * GraphQL client, queries, retry logic, and conversion rules as the GraphQL layer.
 */

import { getLogger } from '../../utils/logger.js'
import { createChainApolloClient } from '../client.js'
import type { ChainApolloClientOptions } from '../chainApolloClientOptionsFromContext.js'
import { getChainFromChainId } from '../../constants/chainAddresses.js'
import { AddressValidator } from '../utils/validation.js'
import {
  GET_V2_POSITION_QUERY,
  GET_V3_POSITION_QUERY,
  GET_V4_POSITION_QUERY,
} from '../queries/poolQueries.js'
import { retryWithBackoff } from '../utils/retry.js'
import { Position, ProtocolVersion } from '@uniswap/client-pools/dist/pools/v1/types_pb.js'
import { ProtocolVersion as ProtocolVersionEnum } from '../../types/graphql.js'
import type { GetPositionConfig } from '../../services/config/getPositionConfig.js'
import {
  buildV2PositionProto,
  buildV3PositionProto,
  buildV4PositionProto,
} from './positionProtoBuilders.js'
import { resolveTokenDisplayInfo } from './tokenDisplayResolver.js'

interface SubgraphV2PositionData {
  pair: {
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
  } | null
}

interface SubgraphV3PositionData {
  position: {
    id: string
    tokenId: string
    owner: string
    tickLower?: string | number | null
    tickUpper?: string | number | null
    liquidity?: string | null
    pool: {
      id: string
      token0: { id: string; symbol?: string | null; name?: string | null; decimals?: string | number | null } | null
      token1: { id: string; symbol?: string | null; name?: string | null; decimals?: string | number | null } | null
      feeTier?: string | number | null
      liquidity?: string | null
      sqrtPrice?: string | null
      tick?: string | number | null
      token0Price?: string | null
      token1Price?: string | null
      totalValueLockedToken0?: string | null
      totalValueLockedToken1?: string | null
      totalValueLockedUSD?: string | null
    } | null
    depositedToken0?: string | null
    depositedToken1?: string | null
    withdrawnToken0?: string | null
    withdrawnToken1?: string | null
    collectedFeesToken0?: string | null
    collectedFeesToken1?: string | null
  } | null
}

interface SubgraphV4PositionData {
  position: {
    id: string
    tokenId: string
    owner: string
    origin?: string | null
    createdAtTimestamp?: string | number | null
  } | null
}

function convertV2SubgraphToPosition(
  pair: SubgraphV2PositionData['pair'],
  chainId: number,
  owner: string,
  pairAddress: string,
  config: GetPositionConfig
): Position | null {
  if (!pair) {
    if (config.enableDetailedLogging) {
      getLogger().debug('GetPosition: V2 subgraph pair data is null', { chainId, owner, pairAddress })
    }
    return null
  }

  const chain = getChainFromChainId(chainId)
  if (!pair.token0 || !pair.token1) {
    if (config.enableDetailedLogging) {
      getLogger().warn('GetPosition: V2 subgraph pair missing token0 or token1', {
        chainId,
        chain,
        owner,
        pairAddress,
        hasToken0: !!pair.token0,
        hasToken1: !!pair.token1,
      })
    }
    return null
  }

  const token0Display = resolveTokenDisplayInfo(pair.token0.id, pair.token0.symbol, pair.token0.name, chainId)
  const token1Display = resolveTokenDisplayInfo(pair.token1.id, pair.token1.symbol, pair.token1.name, chainId)

  return buildV2PositionProto({
    chainId,
    owner,
    pairAddress,
    pair: {
      ...pair,
      token0: { ...pair.token0, ...token0Display },
      token1: { ...pair.token1, ...token1Display },
    },
  })
}

function convertV3SubgraphToPosition(
  positionData: SubgraphV3PositionData['position'],
  chainId: number,
  owner: string,
  tokenId: string,
  config: GetPositionConfig
): Position | null {
  if (!positionData) {
    if (config.enableDetailedLogging) {
      getLogger().debug('GetPosition: V3 subgraph position data is null', { chainId, owner, tokenId })
    }
    return null
  }
  if (!positionData.pool) {
    if (config.enableDetailedLogging) {
      getLogger().warn('GetPosition: V3 subgraph position missing pool data', {
        chainId,
        owner,
        tokenId,
        positionId: positionData.id,
      })
    }
    return null
  }

  const chain = getChainFromChainId(chainId)
  if (!positionData.pool.token0 || !positionData.pool.token1) {
    if (config.enableDetailedLogging) {
      getLogger().warn('GetPosition: V3 subgraph pool missing token0 or token1', {
        chainId,
        chain,
        owner,
        tokenId,
        poolId: positionData.pool.id,
      })
    }
    return null
  }

  const token0Display = resolveTokenDisplayInfo(
    positionData.pool.token0.id,
    positionData.pool.token0.symbol,
    positionData.pool.token0.name,
    chainId
  )
  const token1Display = resolveTokenDisplayInfo(
    positionData.pool.token1.id,
    positionData.pool.token1.symbol,
    positionData.pool.token1.name,
    chainId
  )

  return buildV3PositionProto({
    chainId,
    owner,
    tokenId,
    pool: {
      ...positionData.pool,
      token0: { ...positionData.pool.token0, ...token0Display },
      token1: { ...positionData.pool.token1, ...token1Display },
    },
    tickLower: positionData.tickLower ? String(positionData.tickLower) : undefined,
    tickUpper: positionData.tickUpper ? String(positionData.tickUpper) : undefined,
    liquidity: positionData.liquidity,
    depositedToken0: positionData.depositedToken0,
    depositedToken1: positionData.depositedToken1,
    withdrawnToken0: positionData.withdrawnToken0,
    withdrawnToken1: positionData.withdrawnToken1,
    collectedFeesToken0: positionData.collectedFeesToken0,
    collectedFeesToken1: positionData.collectedFeesToken1,
  })
}

function convertV4SubgraphToPosition(
  positionData: SubgraphV4PositionData['position'],
  chainId: number,
  owner: string,
  tokenId: string,
  config: GetPositionConfig
): Position | null {
  if (!positionData) {
    if (config.enableDetailedLogging) {
      getLogger().debug('GetPosition: V4 subgraph position data is null', { chainId, owner, tokenId })
    }
    return null
  }

  return buildV4PositionProto({
    chainId,
    owner,
    tokenId,
    origin: positionData.origin,
    createdAtTimestamp: positionData.createdAtTimestamp,
  })
}

export async function fetchPositionFromSubgraph(
  owner: string,
  chainId: number,
  protocolVersion: ProtocolVersion | undefined,
  tokenId: string | undefined,
  pairAddress: string | undefined,
  config: GetPositionConfig,
  clientOptions?: ChainApolloClientOptions
): Promise<Position | null> {
  const chain = getChainFromChainId(chainId)

  if (!config.useSubgraph) {return null}
  if (!chain) {
    if (config.enableDetailedLogging) {
      getLogger().warn('GetPosition: Unsupported chainId for subgraph query', {
        chainId,
        owner,
        tokenId,
        pairAddress,
      })
    }
    return null
  }

  try {
    const validatedChain = AddressValidator.validateChain(chain, 'chain')
    let position: Position | null = null

    if (pairAddress && (!protocolVersion || protocolVersion === ProtocolVersion.V2)) {
      const chainClient = createChainApolloClient(validatedChain, ProtocolVersionEnum.V2, clientOptions)
      const result = await retryWithBackoff(
        async () =>
          await Promise.race([
            chainClient.query<SubgraphV2PositionData>({
              query: GET_V2_POSITION_QUERY,
              variables: { pairId: pairAddress.toLowerCase() },
              fetchPolicy: 'network-only',
            }),
            new Promise<never>((_, reject) =>
              setTimeout(() => reject(new Error('Subgraph query timeout')), config.subgraphTimeout)
            ),
          ]),
        { maxAttempts: config.maxRetries, initialDelay: config.retryDelay, maxDelay: config.retryDelay * 5 }
      ).catch(() => null)

      if (result?.data?.pair) {
        position = convertV2SubgraphToPosition(result.data.pair, chainId, owner, pairAddress, config)
      }
    } else if (tokenId && (!protocolVersion || protocolVersion === ProtocolVersion.V3)) {
      const chainClient = createChainApolloClient(validatedChain, ProtocolVersionEnum.V3, clientOptions)
      const result = await retryWithBackoff(
        async () =>
          await Promise.race([
            chainClient.query<SubgraphV3PositionData>({
              query: GET_V3_POSITION_QUERY,
              variables: { tokenId },
              fetchPolicy: 'network-only',
            }),
            new Promise<never>((_, reject) =>
              setTimeout(() => reject(new Error('Subgraph query timeout')), config.subgraphTimeout)
            ),
          ]),
        { maxAttempts: config.maxRetries, initialDelay: config.retryDelay, maxDelay: config.retryDelay * 5 }
      ).catch(() => null)

      if (result?.data?.position) {
        if (result.data.position.owner.toLowerCase() !== owner.toLowerCase()) {return null}
        position = convertV3SubgraphToPosition(result.data.position, chainId, owner, tokenId, config)
      }
    } else if (tokenId && (!protocolVersion || protocolVersion === ProtocolVersion.V4)) {
      const chainClient = createChainApolloClient(validatedChain, ProtocolVersionEnum.V4, clientOptions)
      const result = await retryWithBackoff(
        async () =>
          await Promise.race([
            chainClient.query<SubgraphV4PositionData>({
              query: GET_V4_POSITION_QUERY,
              variables: { tokenId },
              fetchPolicy: 'network-only',
            }),
            new Promise<never>((_, reject) =>
              setTimeout(() => reject(new Error('Subgraph query timeout')), config.subgraphTimeout)
            ),
          ]),
        { maxAttempts: config.maxRetries, initialDelay: config.retryDelay, maxDelay: config.retryDelay * 5 }
      ).catch(() => null)

      if (result?.data?.position) {
        if (result.data.position.owner.toLowerCase() !== owner.toLowerCase()) {return null}
        position = convertV4SubgraphToPosition(result.data.position, chainId, owner, tokenId, config)
      }
    }

    return position
  } catch (error) {
    if (config.enableDetailedLogging) {
      getLogger().debug('GetPosition: Shared subgraph query error', {
        chainId,
        chain,
        owner,
        protocolVersion: protocolVersion !== undefined ? ProtocolVersion[protocolVersion] : undefined,
        tokenId,
        pairAddress,
        error: error instanceof Error ? error.message : String(error),
      })
    }
    return null
  }
}
