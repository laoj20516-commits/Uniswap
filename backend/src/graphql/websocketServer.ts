/**
 * WebSocket server for GraphQL subscriptions (graphql-ws protocol)
 *
 * Supports both web and mobile clients. CORS for WebSocket upgrade is handled
 * by the main CORS middleware - mobile origins (uniswap://, capacitor://, etc.)
 * are already allowed.
 */

import type { Server } from 'http'
import { WebSocketServer } from 'ws'
import { useServer } from 'graphql-ws/use/ws'
import type { GraphQLSchema } from 'graphql'
import logger from '../utils/logger.js'
import { getUnifiedDataSource } from './services/localDataService.js'
import {
  buildTokenIndex,
  buildCacheDataSource,
  getGraphQLLogLevel,
  type GraphQLContext,
} from './server.js'
import { Chain as ChainEnum, type Chain } from '../types/chain.js'
import { getCurrentTimestamp } from '../services/time-helpers/index.js'

const GRAPHQL_WS_PATH = '/v1/graphql'

/**
 * Create WebSocket server for GraphQL subscriptions.
 * Uses graphql-ws protocol (compatible with GraphQLWsLink / createClient from graphql-ws).
 *
 * @param httpServer - The HTTP server to attach WebSocket to
 * @param schema - Executable GraphQL schema
 * @returns Cleanup function to call on shutdown
 */
function buildWSContext(connectionParams?: Record<string, unknown>): GraphQLContext {
  const chain = (connectionParams?.chain as Chain) || ChainEnum.Ethereum
  const unifiedDataSourceStructure = getUnifiedDataSource()
  const tokenIndex = buildTokenIndex(
    unifiedDataSourceStructure ?? { metadata: { version: { major: 1, minor: 0, patch: 0 }, generatedAt: '', description: '' }, tokens: [], pools: [], portfolios: [] }
  )
  return {
    requestId: `ws-${getCurrentTimestamp()}`,
    unifiedDataSourceStructure: unifiedDataSourceStructure ?? { metadata: { version: { major: 1, minor: 0, patch: 0 }, generatedAt: '', description: '' }, tokens: [], pools: [], portfolios: [] } as GraphQLContext['unifiedDataSourceStructure'],
    tokenIndex,
    cacheDataSource: buildCacheDataSource(chain),
    logLevel: getGraphQLLogLevel(),
    graphQLContextData: { ws: true, connectionParams },
    body: undefined,
  }
}

export function createGraphQLWebSocketServer(
  httpServer: Server,
  schema: GraphQLSchema
): () => Promise<void> {
  const wsServer = new WebSocketServer({
    server: httpServer,
    path: GRAPHQL_WS_PATH,
  })

  const serverCleanup = useServer(
    {
      schema,
      context: async (ctx) => {
        try {
          return buildWSContext(ctx.connectionParams as Record<string, unknown>)
        } catch (err) {
          logger.warn('GraphQL WS context error', {
            error: err instanceof Error ? err.message : String(err),
          })
          throw err
        }
      },
      onConnect: async (ctx) => {
        logger.debug('GraphQL WS client connected', {
          url: ctx.extra?.request?.url,
          connectionParams: ctx.connectionParams,
        })
        return true
      },
      onDisconnect: (ctx, code, reason) => {
        logger.debug('GraphQL WS client disconnected', {
          url: ctx.extra?.request?.url,
          connectionParams: ctx.connectionParams,
          code,
          reason: String(reason ?? ''),
        })
      },
    },
    wsServer
  )

  logger.info(`GraphQL WebSocket server listening on ws path ${GRAPHQL_WS_PATH} (supports mobile)`)

  return async () => {
    try {
      await serverCleanup.dispose()
    } catch (error) {
      logger.warn('Error disposing GraphQL WebSocket server', {
        error: error instanceof Error ? error.message : String(error),
      })
    }
  }
}
