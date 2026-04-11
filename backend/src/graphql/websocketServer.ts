/**
 * WebSocket server for GraphQL subscriptions (graphql-ws protocol)
 *
 * Clients: browser (desktop + mobile web), extension, React Native — any host using
 * GraphQLWsLink / graphql-ws against this path. CORS for the upgrade is handled by
 * the main CORS middleware (including mobile origins like uniswap://, capacitor://).
 */

import type { Server } from 'http'
import { WebSocketServer } from 'ws'
import { useServer } from 'graphql-ws/use/ws'
import type { GraphQLSchema } from 'graphql'
import { getLogger } from '../utils/logger.js'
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
          getLogger().warn('GraphQL WS context error', {
            error: err instanceof Error ? err.message : String(err),
          })
          throw err
        }
      },
      onConnect: async (ctx) => {
        getLogger().debug('GraphQL WS client connected', {
          url: ctx.extra?.request?.url,
          connectionParams: ctx.connectionParams,
        })
        return true
      },
      onDisconnect: (ctx, code, reason) => {
        getLogger().debug('GraphQL WS client disconnected', {
          url: ctx.extra?.request?.url,
          connectionParams: ctx.connectionParams,
          code,
          reason: String(reason ?? ''),
        })
      },
    },
    wsServer
  )

  getLogger().info(
    `GraphQL WebSocket server listening on ws path ${GRAPHQL_WS_PATH} (graphql-ws: web desktop/mobile, extension, native app)`,
  )

  return async () => {
    try {
      await serverCleanup.dispose()
    } catch (error) {
      getLogger().warn('Error disposing GraphQL WebSocket server', {
        error: error instanceof Error ? error.message : String(error),
      })
    }
  }
}
