/**
 * Get Position Service
 *
 * Service for fetching position information (V2, V3, V4) by tokenId or pairAddress
 * with caching, external API support, subgraph fallback, and local data support.
 *
 * 链/测试网逻辑统一：getChainFromChainId、isTestnetChainId 均来自 constants/chainAddresses.js，
 * 与 getPairService、listPoolsService、listPositionsService、getRewardsService 一致，单一数据源。
 */

import logger from '../utils/logger.js'
import { GetPositionConfig, loadGetPositionConfig } from './config/getPositionConfig.js'
import { CacheKeys } from '../graphql/utils/CacheKeyBuilder.js'
import { getCached, setCached } from '../graphql/utils/graphQLcache.js'
import { getGetPositionTTLMs } from './routeCacheTTL.js'
import { Chain } from '../types/chain.js'
import { ProtocolVersion as ProtocolVersionEnum } from '../types/graphql.js'
import type { GetPositionRequest } from '../types/connectrpc.js'
import { GetPositionResponse } from '@uniswap/client-pools/dist/pools/v1/api_pb.js'
import { Position, ProtocolVersion } from '@uniswap/client-pools/dist/pools/v1/types_pb.js'
import { createChainApolloClient } from '../graphql/client.js'
import { getChainFromChainId, isTestnetChainId } from '../constants/chainAddresses.js'
import { AddressValidator } from '../graphql/utils/validation.js'
import { GET_V2_POSITION_QUERY, GET_V3_POSITION_QUERY, GET_V4_POSITION_QUERY } from '../graphql/queries/poolQueries.js'
import { getLocalPool } from '../graphql/services/localDataService.js'
import axios from 'axios'
import { retryWithBackoff } from '../graphql/utils/retry.js'

/**
 * Validate and normalize request parameters
 */
function validateRequest(
  request: Partial<GetPositionRequest>,
  config: GetPositionConfig
): {
  owner: string | undefined
  chainId: number | undefined
  protocolVersion: ProtocolVersion | undefined
  tokenId: string | undefined
  pairAddress: string | undefined
  chain: Chain | null
} {
  const requestAny = request as Record<string, unknown>
  const owner = requestAny.owner as string | undefined
  const chainId = requestAny.chainId as number | undefined
  const protocolVersion = requestAny.protocolVersion as ProtocolVersion | undefined
  const tokenId = requestAny.tokenId as string | undefined
  const pairAddress = requestAny.pairAddress as string | undefined

  // Convert chainId to Chain enum for logging and validation
  const chain = chainId ? getChainFromChainId(chainId) : null

  // Validate owner address format (should be a valid Ethereum address)
  if (owner) {
    const addressRegex = /^0x[a-fA-F0-9]{40}$/
    if (!addressRegex.test(owner)) {
      if (config.enableDetailedLogging) {
        logger.warn('GetPosition: Invalid owner address format', {
          chainId,
          chain,
          owner,
        })
      }
      return {
        owner: undefined,
        chainId: undefined,
        protocolVersion: undefined,
        tokenId: undefined,
        pairAddress: undefined,
        chain: null,
      }
    }
  }

  // Validate tokenId or pairAddress is provided
  if (!tokenId && !pairAddress) {
    if (config.enableDetailedLogging) {
      logger.warn('GetPosition: Missing tokenId or pairAddress', {
        chainId,
        chain,
        owner,
      })
    }
  }

  // Validate pairAddress format if provided
  if (pairAddress) {
    const addressRegex = /^0x[a-fA-F0-9]{40}$/
    if (!addressRegex.test(pairAddress)) {
      if (config.enableDetailedLogging) {
        logger.warn('GetPosition: Invalid pairAddress format', {
          chainId,
          chain,
          owner,
          pairAddress,
        })
      }
      return {
        owner,
        chainId,
        protocolVersion,
        tokenId,
        pairAddress: undefined,
        chain,
      }
    }
  }

  // Filter testnets if configured
  if (config.filterTestnets && chainId && isTestnetChainId(chainId)) {
    if (config.enableDetailedLogging) {
      logger.debug('GetPosition: Filtered out testnet chain', {
        chainId,
        chain,
        owner,
        tokenId,
        pairAddress,
      })
    }
    return {
      owner: undefined,
      chainId: undefined,
      protocolVersion: undefined,
      tokenId: undefined,
      pairAddress: undefined,
      chain: null,
    }
  }

  // Validate chainId exists in our mapping
  if (chainId && !chain) {
    if (config.enableDetailedLogging) {
      logger.warn('GetPosition: Unknown chainId', {
        chainId,
        owner,
        tokenId,
        pairAddress,
      })
    }
    // Continue processing but log the warning
  }

  return {
    owner,
    chainId,
    protocolVersion,
    tokenId,
    pairAddress,
    chain,
  }
}

/**
 * Fetch position from external API
 */
async function fetchPositionFromAPI(
  owner: string,
  chainId: number,
  protocolVersion: ProtocolVersion | undefined,
  tokenId: string | undefined,
  pairAddress: string | undefined,
  config: GetPositionConfig
): Promise<Position | null> {
  const chain = getChainFromChainId(chainId)

  if (!config.apiEnabled || !config.useExternalAPI) {
    if (config.enableDetailedLogging) {
      logger.debug('GetPosition: API disabled or not configured', {
        chainId,
        chain,
        owner,
        tokenId,
        pairAddress,
      })
    }
    return null
  }

  try {
    // Attempt 1: ConnectRPC-style endpoint (POST with JSON body)
    const connectRpcEndpoint = `${config.apiUrl}/pools.v1.PoolsService/GetPosition`

    if (config.enableDetailedLogging) {
      logger.debug('GetPosition: Trying ConnectRPC endpoint', {
        endpoint: connectRpcEndpoint,
        chainId,
        chain,
        owner,
        tokenId,
        pairAddress,
      })
    }

    const requestBody: Record<string, unknown> = {
      owner: owner.toLowerCase(),
      chainId,
    }

    if (protocolVersion !== undefined) {
      requestBody.protocolVersion = protocolVersion
    }
    if (tokenId) {
      requestBody.tokenId = tokenId
    }
    if (pairAddress) {
      requestBody.pairAddress = pairAddress.toLowerCase()
    }

    let response
    try {
      response = await Promise.race([
        axios.post(connectRpcEndpoint, requestBody, {
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            'Accept-Encoding': 'gzip, deflate, br',
          },
          timeout: config.apiTimeout,
          validateStatus: (status) => status >= 200 && status < 500,
        }),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('GetPosition API timeout')), config.apiTimeout)
        ),
      ])

      if (config.enableDetailedLogging) {
        logger.debug('GetPosition: ConnectRPC endpoint succeeded', {
          chainId,
          chain,
          owner,
          tokenId,
          pairAddress,
          status: response.status,
        })
      }
    } catch (postError) {
      // Attempt 2: REST-style endpoint (GET with query params) as fallback
      if (axios.isAxiosError(postError) && postError.response?.status === 404) {
        try {
          if (config.enableDetailedLogging) {
            logger.debug('GetPosition: ConnectRPC endpoint 404, trying REST endpoint', {
              chainId,
              chain,
              owner,
              tokenId,
              pairAddress,
            })
          }

          const restEndpoint = `${config.apiUrl}/pools/v1/position`
          response = await Promise.race([
            axios.get(restEndpoint, {
              params: {
                owner: owner.toLowerCase(),
                chainId,
                ...(protocolVersion !== undefined && { protocolVersion }),
                ...(tokenId && { tokenId }),
                ...(pairAddress && { pairAddress: pairAddress.toLowerCase() }),
              },
              headers: {
                Accept: 'application/json',
              },
              timeout: config.apiTimeout,
              validateStatus: (status) => status >= 200 && status < 500,
            }),
            new Promise<never>((_, reject) =>
              setTimeout(() => reject(new Error('GetPosition API timeout')), config.apiTimeout)
            ),
          ])

          if (config.enableDetailedLogging) {
            logger.debug('GetPosition: REST endpoint succeeded', {
              chainId,
              chain,
              owner,
              tokenId,
              pairAddress,
              status: response.status,
            })
          }
        } catch (getError) {
          if (config.enableDetailedLogging) {
            logger.debug('GetPosition: Both endpoints failed', {
              chainId,
              chain,
              owner,
              tokenId,
              pairAddress,
              connectRpcError: postError instanceof Error ? postError.message : String(postError),
              restError: getError instanceof Error ? getError.message : String(getError),
            })
          }
          return null
        }
      } else {
        if (config.enableDetailedLogging) {
          logger.debug('GetPosition: ConnectRPC endpoint error', {
            chainId,
            chain,
            owner,
            tokenId,
            pairAddress,
            error: postError instanceof Error ? postError.message : String(postError),
            status: axios.isAxiosError(postError) ? postError.response?.status : undefined,
          })
        }
        return null
      }
    }

    // Handle API response
    if (response.status === 404 || response.status === 400) {
      // Position not found - this is expected, not an error
      if (config.enableDetailedLogging) {
        logger.debug('GetPosition: API returned 404/400', {
          chainId,
          chain,
          owner,
          tokenId,
          pairAddress,
          note: 'Position may not exist',
        })
      }
      return null
    }

    if (response.status !== 200) {
      if (config.enableDetailedLogging) {
        logger.debug('GetPosition: API returned non-200 status', {
          chainId,
          chain,
          owner,
          tokenId,
          pairAddress,
          status: response.status,
        })
      }
      return null
    }

    const data = response.data
    // Extract position from response
    const positionData = data?.position || data

    if (!positionData) {
      return null
    }

    // Convert API response to Position protobuf message
    // The API response may have the position nested under a 'position' field
    // or directly as the response data
    const actualPositionData = positionData.position || positionData

    if (!actualPositionData || typeof actualPositionData !== 'object') {
      return null
    }

    // Create Position protobuf message
    const position = new Position()
    const positionAny = position as unknown as Record<string, unknown>

    // Set basic fields
    if (actualPositionData.chainId !== undefined) {
      positionAny.chainId = actualPositionData.chainId
    }
    if (actualPositionData.protocolVersion !== undefined) {
      positionAny.protocolVersion = actualPositionData.protocolVersion
    }
    if (actualPositionData.owner !== undefined) {
      positionAny.owner = actualPositionData.owner
    }
    if (actualPositionData.tokenId !== undefined) {
      positionAny.tokenId = actualPositionData.tokenId
    }
    if (actualPositionData.pairAddress !== undefined) {
      positionAny.pairAddress = actualPositionData.pairAddress
    }

    // Set protocol-specific fields
    // Position protobuf uses oneof for v2Position, v3Position, v4Position
    if (actualPositionData.v2Position) {
      positionAny.v2Position = actualPositionData.v2Position
    }
    if (actualPositionData.v3Position) {
      positionAny.v3Position = actualPositionData.v3Position
    }
    if (actualPositionData.v4Position) {
      positionAny.v4Position = actualPositionData.v4Position
    }

    // Set status field
    if (actualPositionData.status !== undefined) {
      positionAny.status = actualPositionData.status
    }

    if (config.enableDetailedLogging) {
      logger.debug('GetPosition: Converted API response to Position', {
        chainId,
        chain,
        owner,
        tokenId,
        pairAddress,
        hasV2Position: !!actualPositionData.v2Position,
        hasV3Position: !!actualPositionData.v3Position,
        hasV4Position: !!actualPositionData.v4Position,
        status: actualPositionData.status,
      })
    }

    return position
  } catch (error) {
    // Handle axios errors and timeouts gracefully
    if (axios.isAxiosError(error)) {
      if (error.response?.status === 404 || error.response?.status === 400) {
        if (config.enableDetailedLogging) {
          logger.debug('GetPosition: Position not found', {
            chainId,
            chain,
            owner,
            tokenId,
            pairAddress,
          })
        }
        return null
      }

      if (error.code === 'ECONNABORTED' || error.message?.includes('timeout')) {
        if (config.enableDetailedLogging) {
          logger.debug('GetPosition: API timeout', {
            chainId,
            chain,
            owner,
            tokenId,
            pairAddress,
            timeout: config.apiTimeout,
          })
        }
        return null
      }

      if (config.enableDetailedLogging) {
        logger.debug('GetPosition: API error', {
          chainId,
          chain,
          owner,
          tokenId,
          pairAddress,
          status: error.response?.status,
          message: error.message,
        })
      }
    } else {
      if (config.enableDetailedLogging) {
        logger.debug('GetPosition: Unexpected error fetching from API', {
          chainId,
          chain,
          owner,
          tokenId,
          pairAddress,
          error: error instanceof Error ? error.message : String(error),
        })
      }
    }

    return null
  }
}

/**
 * Subgraph V2 position data structure
 */
interface SubgraphV2PositionData {
  pair: {
    id: string
    token0: {
      id: string
      symbol?: string | null
      name?: string | null
      decimals?: string | number | null
      totalSupply?: string | null
      priceUSD?: string | null
      derivedETH?: string | null
    } | null
    token1: {
      id: string
      symbol?: string | null
      name?: string | null
      decimals?: string | number | null
      totalSupply?: string | null
      priceUSD?: string | null
      derivedETH?: string | null
    } | null
    reserve0?: string | null
    reserve1?: string | null
    reserveUSD?: string | null
    reserveETH?: string | null
    totalSupply?: string | null
    createdAtTimestamp?: string | number | null
    createdAtBlockNumber?: string | number | null
  } | null
}

/**
 * Subgraph V3 position data structure
 */
interface SubgraphV3PositionData {
  position: {
    id: string
    tokenId: string
    owner: string
    pool: {
      id: string
      token0: {
        id: string
        symbol?: string | null
        name?: string | null
        decimals?: string | number | null
        totalSupply?: string | null
        priceUSD?: string | null
        derivedETH?: string | null
      } | null
      token1: {
        id: string
        symbol?: string | null
        name?: string | null
        decimals?: string | number | null
        totalSupply?: string | null
        priceUSD?: string | null
        derivedETH?: string | null
      } | null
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
    tickLower?: string | number | null
    tickUpper?: string | number | null
    liquidity?: string | null
    depositedToken0?: string | null
    depositedToken1?: string | null
    withdrawnToken0?: string | null
    withdrawnToken1?: string | null
    collectedFeesToken0?: string | null
    collectedFeesToken1?: string | null
    transaction?: {
      id: string
      timestamp?: string | number | null
    } | null
  } | null
}

/**
 * Subgraph V4 position data structure
 */
interface SubgraphV4PositionData {
  position: {
    id: string
    tokenId: string
    owner: string
    origin?: string | null
    createdAtTimestamp?: string | number | null
  } | null
}

/**
 * Fetch position from subgraph
 * Supports V2 (by pairAddress), V3 (by tokenId), and V4 (by tokenId)
 * clientOptions: optional request-level options (e.g. queryTimeout from variables.subgraphQueryTimeout).
 */
async function fetchPositionFromSubgraph(
  owner: string,
  chainId: number,
  protocolVersion: ProtocolVersion | undefined,
  tokenId: string | undefined,
  pairAddress: string | undefined,
  config: GetPositionConfig,
  clientOptions?: import('../graphql/client.js').ChainApolloClientOptions
): Promise<Position | null> {
  const chain = getChainFromChainId(chainId)

  if (!config.useSubgraph) {
    if (config.enableDetailedLogging) {
      logger.debug('GetPosition: Subgraph disabled', {
        chainId,
        chain,
        owner,
        tokenId,
        pairAddress,
      })
    }
    return null
  }

  if (!chain) {
    if (config.enableDetailedLogging) {
      logger.warn('GetPosition: Unsupported chainId for subgraph query', {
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

    // V2: Query by pairAddress
    if (pairAddress && (!protocolVersion || protocolVersion === ProtocolVersion.V2)) {
      const chainClient = createChainApolloClient(validatedChain, ProtocolVersionEnum.V2, clientOptions)

      const result = await retryWithBackoff(
        async () => {
          return await Promise.race([
            chainClient.query<SubgraphV2PositionData>({
              query: GET_V2_POSITION_QUERY,
              variables: {
                pairId: pairAddress.toLowerCase(),
              },
              fetchPolicy: 'network-only',
            }),
            new Promise<never>((_, reject) =>
              setTimeout(() => reject(new Error('Subgraph query timeout')), config.subgraphTimeout)
            ),
          ])
        },
        {
          maxAttempts: config.maxRetries,
          initialDelay: config.retryDelay,
          maxDelay: config.retryDelay * 5,
        }
      ).catch((error) => {
        if (config.enableDetailedLogging) {
          logger.debug('GetPosition: V2 subgraph query failed', {
            chainId,
            chain,
            owner,
            pairAddress,
            error: error instanceof Error ? error.message : String(error),
          })
        }
        return null
      })

      if (result?.data?.pair) {
        position = convertV2SubgraphToPosition(result.data.pair, chainId, owner, pairAddress, config)
      }
    }
    // V3: Query by tokenId
    else if (tokenId && (!protocolVersion || protocolVersion === ProtocolVersion.V3)) {
      const chainClient = createChainApolloClient(validatedChain, ProtocolVersionEnum.V3, clientOptions)

      const result = await retryWithBackoff(
        async () => {
          return await Promise.race([
            chainClient.query<SubgraphV3PositionData>({
              query: GET_V3_POSITION_QUERY,
              variables: {
                tokenId: tokenId,
              },
              fetchPolicy: 'network-only',
            }),
            new Promise<never>((_, reject) =>
              setTimeout(() => reject(new Error('Subgraph query timeout')), config.subgraphTimeout)
            ),
          ])
        },
        {
          maxAttempts: config.maxRetries,
          initialDelay: config.retryDelay,
          maxDelay: config.retryDelay * 5,
        }
      ).catch((error) => {
        if (config.enableDetailedLogging) {
          logger.debug('GetPosition: V3 subgraph query failed', {
            chainId,
            chain,
            owner,
            tokenId,
            error: error instanceof Error ? error.message : String(error),
          })
        }
        return null
      })

      if (result?.data?.position) {
        // Validate owner matches
        if (result.data.position.owner.toLowerCase() !== owner.toLowerCase()) {
          if (config.enableDetailedLogging) {
            logger.debug('GetPosition: Subgraph position owner mismatch', {
              chainId,
              chain,
              owner,
              positionOwner: result.data.position.owner,
              tokenId,
            })
          }
          return null
        }
        position = convertV3SubgraphToPosition(result.data.position, chainId, owner, tokenId, config)
      }
    }
    // V4: Query by tokenId
    else if (tokenId && (!protocolVersion || protocolVersion === ProtocolVersion.V4)) {
      const chainClient = createChainApolloClient(validatedChain, ProtocolVersionEnum.V4, clientOptions)

      const result = await retryWithBackoff(
        async () => {
          return await Promise.race([
            chainClient.query<SubgraphV4PositionData>({
              query: GET_V4_POSITION_QUERY,
              variables: {
                tokenId: tokenId,
              },
              fetchPolicy: 'network-only',
            }),
            new Promise<never>((_, reject) =>
              setTimeout(() => reject(new Error('Subgraph query timeout')), config.subgraphTimeout)
            ),
          ])
        },
        {
          maxAttempts: config.maxRetries,
          initialDelay: config.retryDelay,
          maxDelay: config.retryDelay * 5,
        }
      ).catch((error) => {
        if (config.enableDetailedLogging) {
          logger.debug('GetPosition: V4 subgraph query failed', {
            chainId,
            chain,
            owner,
            tokenId,
            error: error instanceof Error ? error.message : String(error),
          })
        }
        return null
      })

      if (result?.data?.position) {
        // Validate owner matches
        if (result.data.position.owner.toLowerCase() !== owner.toLowerCase()) {
          if (config.enableDetailedLogging) {
            logger.debug('GetPosition: Subgraph position owner mismatch', {
              chainId,
              chain,
              owner,
              positionOwner: result.data.position.owner,
              tokenId,
            })
          }
          return null
        }
        position = convertV4SubgraphToPosition(result.data.position, chainId, owner, tokenId, config)
      }
    }

    if (position && config.enableDetailedLogging) {
      logger.debug('GetPosition: Successfully fetched position from subgraph', {
        chainId,
        chain,
        owner,
        protocolVersion: protocolVersion !== undefined ? ProtocolVersion[protocolVersion] : undefined,
        tokenId,
        pairAddress,
      })
    }

    return position
  } catch (error) {
    if (config.enableDetailedLogging) {
      logger.debug('GetPosition: Subgraph query error', {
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

/**
 * Convert V2 subgraph pair data to Position protobuf
 */
function convertV2SubgraphToPosition(
  pair: SubgraphV2PositionData['pair'],
  chainId: number,
  owner: string,
  pairAddress: string,
  config: GetPositionConfig
): Position | null {
  if (!pair) {
    if (config.enableDetailedLogging) {
      logger.debug('GetPosition: V2 subgraph pair data is null', {
        chainId,
        owner,
        pairAddress,
      })
    }
    return null
  }

  const chain = getChainFromChainId(chainId)

  // Validate required fields
  if (!pair.token0 || !pair.token1) {
    if (config.enableDetailedLogging) {
      logger.warn('GetPosition: V2 subgraph pair missing token0 or token1', {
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

  const position = new Position()
  const positionAny = position as unknown as Record<string, unknown>

  // Set basic fields
  positionAny.chainId = chainId
  positionAny.protocolVersion = ProtocolVersion.V2
  positionAny.owner = owner
  positionAny.pairAddress = pairAddress

  // Set V2 position data
  positionAny.v2Position = {
    pair: {
      id: pair.id,
      token0: {
        id: pair.token0.id,
        symbol: pair.token0.symbol || '',
        name: pair.token0.name || '',
        decimals: typeof pair.token0.decimals === 'string' ? parseInt(pair.token0.decimals, 10) : pair.token0.decimals || 18,
      },
      token1: {
        id: pair.token1.id,
        symbol: pair.token1.symbol || '',
        name: pair.token1.name || '',
        decimals: typeof pair.token1.decimals === 'string' ? parseInt(pair.token1.decimals, 10) : pair.token1.decimals || 18,
      },
      reserve0: pair.reserve0 || '0',
      reserve1: pair.reserve1 || '0',
      reserveUSD: pair.reserveUSD || '0',
      reserveETH: pair.reserveETH || '0',
      totalSupply: pair.totalSupply || '0',
      createdAtTimestamp: pair.createdAtTimestamp ? String(pair.createdAtTimestamp) : undefined,
      createdAtBlockNumber: pair.createdAtBlockNumber ? String(pair.createdAtBlockNumber) : undefined,
    },
  }

  if (config.enableDetailedLogging) {
    logger.debug('GetPosition: Converted V2 subgraph pair to Position', {
      chainId,
      chain,
      owner,
      pairAddress,
      pairId: pair.id,
      token0: pair.token0.id,
      token1: pair.token1.id,
      reserveUSD: pair.reserveUSD,
      reserveETH: pair.reserveETH,
    })
  }

  return position
}

/**
 * Convert V3 subgraph position data to Position protobuf
 */
function convertV3SubgraphToPosition(
  positionData: SubgraphV3PositionData['position'],
  chainId: number,
  owner: string,
  tokenId: string,
  config: GetPositionConfig
): Position | null {
  if (!positionData) {
    if (config.enableDetailedLogging) {
      logger.debug('GetPosition: V3 subgraph position data is null', {
        chainId,
        owner,
        tokenId,
      })
    }
    return null
  }

  if (!positionData.pool) {
    if (config.enableDetailedLogging) {
      logger.warn('GetPosition: V3 subgraph position missing pool data', {
        chainId,
        owner,
        tokenId,
        positionId: positionData.id,
      })
    }
    return null
  }

  const chain = getChainFromChainId(chainId)

  // Validate required fields
  if (!positionData.pool.token0 || !positionData.pool.token1) {
    if (config.enableDetailedLogging) {
      logger.warn('GetPosition: V3 subgraph pool missing token0 or token1', {
        chainId,
        chain,
        owner,
        tokenId,
        poolId: positionData.pool.id,
        hasToken0: !!positionData.pool.token0,
        hasToken1: !!positionData.pool.token1,
      })
    }
    return null
  }

  const position = new Position()
  const positionAny = position as unknown as Record<string, unknown>

  // Set basic fields
  positionAny.chainId = chainId
  positionAny.protocolVersion = ProtocolVersion.V3
  positionAny.owner = owner
  positionAny.tokenId = tokenId

  // Set V3 position data
  positionAny.v3Position = {
    tokenId: tokenId,
    pool: {
      id: positionData.pool.id,
      token0: {
        id: positionData.pool.token0.id,
        symbol: positionData.pool.token0.symbol || '',
        name: positionData.pool.token0.name || '',
        decimals: typeof positionData.pool.token0.decimals === 'string' ? parseInt(positionData.pool.token0.decimals, 10) : positionData.pool.token0.decimals || 18,
      },
      token1: {
        id: positionData.pool.token1.id,
        symbol: positionData.pool.token1.symbol || '',
        name: positionData.pool.token1.name || '',
        decimals: typeof positionData.pool.token1.decimals === 'string' ? parseInt(positionData.pool.token1.decimals, 10) : positionData.pool.token1.decimals || 18,
      },
      feeTier: (() => {
        // ✅ 确保 feeTier 返回整数（如 3000），而不是浮点数（如 0.0003）
        // 前端期望整数用于 Percent 构造函数：new Percent(feeTier, BIPS_BASE * 100)
        // Percent 构造函数需要整数（BigInt），不能是浮点数
        if (!positionData.pool.feeTier) return undefined
        const feeTierValue = typeof positionData.pool.feeTier === 'number'
          ? positionData.pool.feeTier
          : parseFloat(String(positionData.pool.feeTier))
        if (isNaN(feeTierValue)) return undefined
        // 如果值 < 1，说明已经是小数形式（如 0.0003），需要转换为整数（0.0003 * 10000 = 3）
        // 如果值 >= 1，说明已经是整数形式（如 3000），直接返回
        if (feeTierValue < 1) {
          const result = feeTierValue * 10000
          return isNaN(result) ? undefined : String(Math.round(result))
        } else {
          return String(Math.round(feeTierValue))
        }
      })(),
      liquidity: positionData.pool.liquidity || '0',
      sqrtPrice: positionData.pool.sqrtPrice || '0',
      tick: positionData.pool.tick ? String(positionData.pool.tick) : undefined,
      token0Price: positionData.pool.token0Price || '0',
      token1Price: positionData.pool.token1Price || '0',
      totalValueLockedToken0: positionData.pool.totalValueLockedToken0 || '0',
      totalValueLockedToken1: positionData.pool.totalValueLockedToken1 || '0',
      totalValueLockedUSD: positionData.pool.totalValueLockedUSD || '0',
    },
    tickLower: positionData.tickLower ? String(positionData.tickLower) : undefined,
    tickUpper: positionData.tickUpper ? String(positionData.tickUpper) : undefined,
    liquidity: positionData.liquidity || '0',
    depositedToken0: positionData.depositedToken0 || '0',
    depositedToken1: positionData.depositedToken1 || '0',
    withdrawnToken0: positionData.withdrawnToken0 || '0',
    withdrawnToken1: positionData.withdrawnToken1 || '0',
    collectedFeesToken0: positionData.collectedFeesToken0 || '0',
    collectedFeesToken1: positionData.collectedFeesToken1 || '0',
  }

  if (config.enableDetailedLogging) {
    logger.debug('GetPosition: Converted V3 subgraph position to Position', {
      chainId,
      chain,
      owner,
      tokenId,
      positionId: positionData.id,
      poolId: positionData.pool.id,
      token0: positionData.pool.token0.id,
      token1: positionData.pool.token1.id,
      tickLower: positionData.tickLower,
      tickUpper: positionData.tickUpper,
      liquidity: positionData.liquidity,
    })
  }

  return position
}

/**
 * Convert V4 subgraph position data to Position protobuf
 */
function convertV4SubgraphToPosition(
  positionData: SubgraphV4PositionData['position'],
  chainId: number,
  owner: string,
  tokenId: string,
  config: GetPositionConfig
): Position | null {
  if (!positionData) {
    if (config.enableDetailedLogging) {
      logger.debug('GetPosition: V4 subgraph position data is null', {
        chainId,
        owner,
        tokenId,
      })
    }
    return null
  }

  const position = new Position()
  const positionAny = position as unknown as Record<string, unknown>

  // Set basic fields
  positionAny.chainId = chainId
  positionAny.protocolVersion = ProtocolVersion.V4
  positionAny.owner = owner
  positionAny.tokenId = tokenId

  // Set V4 position data (minimal structure from subgraph)
  positionAny.v4Position = {
    tokenId: tokenId,
    owner: owner,
    origin: positionData.origin || owner,
    createdAtTimestamp: positionData.createdAtTimestamp ? String(positionData.createdAtTimestamp) : undefined,
  }

  const chain = getChainFromChainId(chainId)

  if (config.enableDetailedLogging) {
    logger.debug('GetPosition: Converted V4 subgraph position to Position', {
      chainId,
      chain,
      owner,
      tokenId,
      positionId: positionData.id,
      origin: positionData.origin || owner,
      createdAtTimestamp: positionData.createdAtTimestamp,
    })
  }

  return position
}

/**
 * Fetch position from local data (fallback)
 * For V2: Uses local pool data to construct position
 * For V3/V4: Returns null (positions are NFT-based and not stored locally)
 */
async function fetchPositionFromLocalData(
  owner: string,
  chainId: number,
  protocolVersion: ProtocolVersion | undefined,
  tokenId: string | undefined,
  pairAddress: string | undefined,
  config: GetPositionConfig
): Promise<Position | null> {
  const chain = getChainFromChainId(chainId)

  if (!config.fallbackToLocalData) {
    if (config.enableDetailedLogging) {
      logger.debug('GetPosition: Local data source disabled', {
        chainId,
        chain,
        owner,
        tokenId,
        pairAddress,
      })
    }
    return null
  }

  if (!chain) {
    if (config.enableDetailedLogging) {
      logger.debug('GetPosition: Unsupported chainId for local data', {
        chainId,
        owner,
        tokenId,
        pairAddress,
      })
    }
    return null
  }

  try {
    // V2: Try to get position from local pool data
    if (pairAddress && (!protocolVersion || protocolVersion === ProtocolVersion.V2)) {
      const localPool = getLocalPool(chainId, pairAddress.toLowerCase())

      if (localPool) {
        if (config.enableDetailedLogging) {
          logger.debug('GetPosition: Found V2 position in local data', {
            chainId,
            owner,
            pairAddress,
          })
        }

        const position = new Position()
        const positionAny = position as unknown as Record<string, unknown>

        // Set basic fields
        positionAny.chainId = chainId
        positionAny.protocolVersion = ProtocolVersion.V2
        positionAny.owner = owner
        positionAny.pairAddress = pairAddress

        // Set V2 position data from local pool
        if (localPool.token0 && localPool.token1) {
          positionAny.v2Position = {
            pair: {
              id: pairAddress,
              token0: {
                id: localPool.token0.address,
                symbol: localPool.token0.symbol || '',
                name: localPool.token0.name || '',
                decimals: localPool.token0.decimals || 18,
              },
              token1: {
                id: localPool.token1.address,
                symbol: localPool.token1.symbol || '',
                name: localPool.token1.name || '',
                decimals: localPool.token1.decimals || 18,
              },
              reserve0: localPool.token0Supply || '0',
              reserve1: localPool.token1Supply || '0',
              reserveUSD: localPool.totalValueLockedUSD?.value ? String(localPool.totalValueLockedUSD.value) : '0',
              reserveETH: localPool.totalValueLockedETH
                ? typeof localPool.totalValueLockedETH === 'object' && 'value' in localPool.totalValueLockedETH
                  ? String(localPool.totalValueLockedETH.value)
                  : String(localPool.totalValueLockedETH)
                : '0', // Calculate from reserveUSD if ETH price available, otherwise use 0
              totalSupply: localPool.totalLiquidityAmount?.value ? String(localPool.totalLiquidityAmount.value) : (typeof localPool.totalLiquidity === 'string' ? localPool.totalLiquidity : '0'),
              createdAtTimestamp: localPool.createdAtTimestamp ? String(localPool.createdAtTimestamp) : undefined,
              createdAtBlockNumber: localPool.createdAtBlockNumber ? String(localPool.createdAtBlockNumber) : undefined,
            },
          }
        }

        return position
      }
    }

    // V3/V4: Positions are NFT-based and not stored in local data
    // We cannot construct a position from local data without the NFT contract state
    if (config.enableDetailedLogging) {
      logger.debug('GetPosition: V3/V4 positions not available in local data (NFT-based)', {
        chainId,
        chain,
        owner,
        protocolVersion: protocolVersion !== undefined ? ProtocolVersion[protocolVersion] : undefined,
        tokenId,
      })
    }

    return null
  } catch (error) {
    if (config.enableDetailedLogging) {
      logger.debug('GetPosition: Local data fetch error', {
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

/**
 * Validate position response
 */
function validatePositionResponse(
  response: GetPositionResponse,
  chainId: number,
  owner: string,
  config: GetPositionConfig
): boolean {
  if (!config.enableValidation) {
    return true
  }

  const chain = getChainFromChainId(chainId)

  // Basic validation: response should be valid
  if (!response) {
    logger.warn('GetPosition: Response validation failed - response is null', {
      chainId,
      chain,
      owner,
    })
    return false
  }

  // Validate position exists
  const responseAny = response as unknown as Record<string, unknown>
  const position = responseAny.position as Position | undefined

  if (!position) {
    // Empty response is valid (position may not exist)
    if (config.enableDetailedLogging) {
      logger.debug('GetPosition: Response has no position (position may not exist)', {
        chainId,
        chain,
        owner,
      })
    }
    return true // Empty response is valid
  }

  // Validate position structure
  const positionAny = position as unknown as Record<string, unknown>

  // Validate owner matches
  if (positionAny.owner && typeof positionAny.owner === 'string') {
    if (positionAny.owner.toLowerCase() !== owner.toLowerCase()) {
      logger.warn('GetPosition: Response validation failed - owner mismatch', {
        chainId,
        chain,
        owner,
        positionOwner: positionAny.owner,
      })
      return false
    }
  }

  // Validate chainId matches
  if (positionAny.chainId !== undefined && positionAny.chainId !== chainId) {
    logger.warn('GetPosition: Response validation failed - chainId mismatch', {
      chainId,
      chain,
      owner,
      positionChainId: positionAny.chainId,
    })
    return false
  }

  return true
}

/**
 * Get position with caching and fallback support
 * @param request GetPositionRequest
 * @param config Optional configuration override
 * @returns GetPositionResponse
 */
export async function getPosition(
  request: Partial<GetPositionRequest>,
  config?: Partial<GetPositionConfig>,
  clientOptions?: import('../graphql/client.js').ChainApolloClientOptions
): Promise<GetPositionResponse> {
  try {
    // Load configuration
    const fullConfig = config ? { ...loadGetPositionConfig(), ...config } : loadGetPositionConfig()

    // Validate and normalize request
    const { owner, chainId, protocolVersion, tokenId, pairAddress, chain } = validateRequest(
      request,
      fullConfig
    )

    if (!owner || !chainId) {
      const response = new GetPositionResponse()
      if (fullConfig.enableDetailedLogging) {
        logger.debug('GetPosition: Missing required parameters', {
          chainId,
          chain,
          owner,
          tokenId,
          pairAddress,
        })
      }
      return response
    }

    // Validate that either tokenId or pairAddress is provided
    if (!tokenId && !pairAddress) {
      const response = new GetPositionResponse()
      if (fullConfig.enableDetailedLogging) {
        logger.debug('GetPosition: Missing tokenId or pairAddress', {
          chainId,
          chain,
          owner,
        })
      }
      return response
    }

    // Build cache key
    const cacheKey = CacheKeys.getPosition({
      owner: owner.toLowerCase(),
      chainId,
      protocolVersion,
      tokenId,
      pairAddress,
    })

    // Check cache
    if (fullConfig.enableCache) {
      const cached = getCached<GetPositionResponse>(cacheKey)
      if (cached) {
        if (fullConfig.enableDetailedLogging) {
          logger.debug('GetPosition: Cache HIT', {
            cacheKey,
            chainId,
            chain,
            owner,
            tokenId,
            pairAddress,
          })
        }
        return cached
      }
    }

    if (fullConfig.enableDetailedLogging) {
      logger.debug('GetPosition: Cache MISS, fetching position', {
        cacheKey,
        chainId,
        chain,
        owner,
        tokenId,
        pairAddress,
      })
    }

    // Fetch position with retry logic
    let position: Position | null = null

    if (fullConfig.useExternalAPI) {
      position = await retryWithBackoff(
        async () => {
          return await fetchPositionFromAPI(
            owner,
            chainId,
            protocolVersion,
            tokenId,
            pairAddress,
            fullConfig
          )
        },
        {
          maxAttempts: fullConfig.maxRetries,
          initialDelay: fullConfig.retryDelay,
          maxDelay: fullConfig.retryDelay * 5,
        }
      )
    }

    // Fallback to subgraph if API failed or returned null
    if (!position && fullConfig.useSubgraph) {
      if (fullConfig.enableDetailedLogging) {
        logger.debug('GetPosition: API did not return data, trying subgraph', {
          chainId,
          chain,
          owner,
          tokenId,
          pairAddress,
        })
      }
      position = await fetchPositionFromSubgraph(
        owner,
        chainId,
        protocolVersion,
        tokenId,
        pairAddress,
        fullConfig,
        clientOptions
      )
    }

    // Fallback to local data if subgraph failed or returned null
    if (!position && fullConfig.fallbackToLocalData) {
      if (fullConfig.enableDetailedLogging) {
        logger.debug('GetPosition: Subgraph did not return data, trying local data source', {
          chainId,
          chain,
          owner,
          tokenId,
          pairAddress,
        })
      }
      position = await fetchPositionFromLocalData(
        owner,
        chainId,
        protocolVersion,
        tokenId,
        pairAddress,
        fullConfig
      )
    }

    // Build response
    const response = new GetPositionResponse()
    if (position) {
      const responseAny = response as unknown as Record<string, unknown>
      responseAny.position = position
    }

    // Validate response
    if (!validatePositionResponse(response, chainId, owner, fullConfig)) {
      logger.warn('GetPosition: Response validation failed', {
        chainId,
        chain,
        owner,
        tokenId,
        pairAddress,
      })
      return new GetPositionResponse()
    }

    // Cache the response
    if (fullConfig.enableCache) {
      setCached(cacheKey, response, getGetPositionTTLMs())
      if (fullConfig.enableDetailedLogging) {
        logger.debug('GetPosition: Cached response', {
          cacheKey,
          chainId,
          chain,
          owner,
          tokenId,
          pairAddress,
          ttlMs: getGetPositionTTLMs(),
        })
      }
    }

    return response
  } catch (error) {
    const requestAny = request as Record<string, unknown>
    const chainId = requestAny.chainId as number | undefined
    const owner = requestAny.owner as string | undefined
    const chain = chainId ? getChainFromChainId(chainId) : null

    logger.error('Error in getPosition', {
      error: error instanceof Error ? error.message : String(error),
      chainId,
      chain,
      owner,
    })
    throw error
  }
}

/**
 * Clear expired GET_POSITION cache entries from unified cache (graphQLcache).
 * Keys are cleared when age >= TTL (GET_POSITION_CACHE_TTL, default 2min).
 */
export function cleanupGetPositionCache(): void {
  const { cleanupByCacheType } = require('../graphql/utils/CacheCleanupManager.js') as {
    cleanupByCacheType: (cacheType: 'GET_POSITION') => number
  }
  const cleared = cleanupByCacheType('GET_POSITION')
  const effectiveConfig = loadGetPositionConfig()
  if (effectiveConfig.enableDetailedLogging && cleared > 0) {
    logger.debug('GetPosition: Cleaned expired cache entries', { cleared })
  }
}

// 使用统一的清理管理器（延迟初始化，避免循环依赖）
let cleanupManagerInitialized = false
export async function initializeGetPositionCleanup(): Promise<void> {
  if (!cleanupManagerInitialized && typeof setInterval !== 'undefined') {
    const { cacheCleanupManager, getRecommendedCleanupInterval } = await import(
      '../graphql/utils/CacheCleanupManager.js'
    )

    // 注册 Get Position 清理策略
    // TTL: 2分钟（GET_POSITION），前端轮询: 频繁（位置数据变化频繁）
    // 清理间隔: 1分钟（TTL的1/2，确保及时清理过期数据）
    cacheCleanupManager.registerStrategy('getPosition', {
      interval: getRecommendedCleanupInterval('GET_POSITION', {
        frontendPollingInterval: 30 * 1000, // 前端30秒轮询
        cleanupRatio: 0.5, // TTL的1/2
      }),
      cleanupFn: cleanupGetPositionCache,
      description: 'Get Position 缓存清理（1分钟间隔，TTL=2分钟，前端轮询频繁）',
    })

    cleanupManagerInitialized = true
  }
}

// 延迟初始化（在模块加载后初始化）
if (typeof setInterval !== 'undefined') {
  setTimeout(async () => {
    await initializeGetPositionCleanup()
  }, 2000)
}

