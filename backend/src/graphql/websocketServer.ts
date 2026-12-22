/**
 * WebSocket server for GraphQL subscriptions (graphql-ws protocol)
 *
 * Clients: browser (desktop + mobile web), extension, React Native — any host using
 * GraphQLWsLink / graphql-ws against this path. CORS for the upgrade is handled by
 * the main CORS middleware (including mobile origins like uniswap://, capacitor://).
 *
 * 升级路径：`ws` 在 `server + path` 模式下对 path 不匹配会 `abortHandshake(400)`；此处改为 `noServer` + 自管 `upgrade`，
 * 对「WebSocket 升级但非 GraphQL mount path」返回 **404**，与资源不存在语义一致，并避免误用 400。
 *
 * Context：`graphql-ws` 在消息处理中若 `context()` 抛错会 `console.error` 并粗暴关连接；此处 **永不从 context 抛出**，
 * 失败时 `warn` 结构化日志并回落到最小可用 `GraphQLContext`，由 GraphQL 执行层返回业务错误而非进程级 noise。
 */

import http, { type IncomingMessage, type Server } from 'node:http'
import type { Duplex } from 'stream'
import { WebSocketServer } from 'ws'
import { useServer } from 'graphql-ws/use/ws'
import type { GraphQLSchema } from 'graphql'
import { getLogger } from '../utils/logger.js'
import { getUnifiedDataSource } from './services/localDataService.js'
import {
  buildTokenIndex,
  buildCacheDataSource,
  getGraphQLLogLevel,
  DEFAULT_EMPTY_UNIFIED_DATA_SOURCE,
  type GraphQLContext,
} from './server.js'
import { Chain as ChainEnum, type Chain } from '../types/chain.js'
import { getCurrentTimestamp } from '../services/time-helpers/index.js'
import { getBackendGraphQLHttpPath } from './graphqlHttpPath.js'

/**
 * 从 graphql-ws `connectionParams` 解析 `Chain`。
 * 与前端 `packages/uniswap` 的 `buildGraphqlWsConnectionParams` 可并存：后者默认传 `x-request-source` / `x-app-version` / 可选 `X-API-KEY`；
 * `X-API-KEY` 是否发送须与 HttpLink URI 一致（见前端 `buildGraphqlWsConnectionParams` 的说明），与 HTTP 默认 GraphQL 头策略对齐，避免相对路径本地 GraphQL 误带网关密钥。
 * `chain` 为扩展字段（字符串，大小写不敏感）。非法或未知值回退到 Ethereum，并打 debug，避免任意字符串被当作合法 `Chain`。
 */
export function resolveChainFromWsConnectionParams(connectionParams?: Record<string, unknown>): Chain {
  const raw = connectionParams?.chain
  if (raw === undefined || raw === null || raw === '') {
    return ChainEnum.Ethereum
  }
  const normalized = String(raw).trim().toUpperCase().replace(/-/g, '_')
  const allowed = Object.values(ChainEnum) as string[]
  if (allowed.includes(normalized)) {
    return normalized as Chain
  }
  getLogger().debug('GraphQL WS: ignoring unknown connectionParams.chain, using Ethereum', {
    chain: raw,
  })
  return ChainEnum.Ethereum
}

/** 与 HTTP `server.ts` 中 `requestOrigin` 语义对齐：浏览器 WS 升级会带 `Origin`（或少数客户端 `Sec-WebSocket-Origin`） */
function requestOriginFromWsUpgrade(request: IncomingMessage | undefined): string | undefined {
  if (!request?.headers) {
    return undefined
  }
  const raw = request.headers.origin ?? request.headers['sec-websocket-origin']
  const s = Array.isArray(raw) ? raw[0] : raw
  if (typeof s !== 'string') {
    return undefined
  }
  const t = s.trim()
  return t.length > 0 ? t : undefined
}

function upgradePathname(url: string | undefined): string {
  if (!url) {
    return '/'
  }
  const q = url.indexOf('?')
  return q === -1 ? url : url.slice(0, q)
}

/**
 * 对「Upgrade: websocket」但路径非 GraphQL mount 的握手返回 404（RFC 语义：未知资源），
 * 替代 `ws` 内置 `path` 过滤使用的 400。
 */
function rejectWebSocketUpgradeUnknownMountPath(socket: Duplex): void {
  const code = 404
  const reasonPhrase = http.STATUS_CODES[code] ?? 'Not Found'
  const body = 'Not Found'
  const headers: Record<string, string> = {
    Connection: 'close',
    'Content-Type': 'text/plain; charset=utf-8',
    'Content-Length': String(Buffer.byteLength(body)),
  }
  try {
    socket.once('finish', () => socket.destroy())
    socket.end(
      `HTTP/1.1 ${code} ${reasonPhrase}\r\n` +
        Object.entries(headers)
          .map(([k, v]) => `${k}: ${v}`)
          .join('\r\n') +
        '\r\n\r\n' +
        body,
    )
  } catch {
    try {
      socket.destroy()
    } catch {
      // ignore
    }
  }
}

function buildGraphQLWsContextCore(
  connectionParams?: Record<string, unknown>,
  upgradeRequest?: IncomingMessage,
): GraphQLContext {
  const chain = resolveChainFromWsConnectionParams(connectionParams)
  const unifiedDataSourceStructure = getUnifiedDataSource()
  const tokenIndex = buildTokenIndex(unifiedDataSourceStructure ?? DEFAULT_EMPTY_UNIFIED_DATA_SOURCE)
  const requestOrigin = requestOriginFromWsUpgrade(upgradeRequest)
  return {
    requestId: `ws-${getCurrentTimestamp()}`,
    unifiedDataSourceStructure: (unifiedDataSourceStructure ??
      DEFAULT_EMPTY_UNIFIED_DATA_SOURCE) as GraphQLContext['unifiedDataSourceStructure'],
    tokenIndex,
    cacheDataSource: buildCacheDataSource(chain),
    logLevel: getGraphQLLogLevel(),
    graphQLContextData: { ws: true, connectionParams },
    body: undefined,
    requestOrigin,
  }
}

function buildGraphQLWsContextAfterFailure(
  connectionParams: Record<string, unknown> | undefined,
  err: unknown,
  upgradeRequest?: IncomingMessage,
): GraphQLContext {
  const chain = resolveChainFromWsConnectionParams(connectionParams)
  const requestOrigin = requestOriginFromWsUpgrade(upgradeRequest)
  return {
    requestId: `ws-${getCurrentTimestamp()}`,
    unifiedDataSourceStructure: DEFAULT_EMPTY_UNIFIED_DATA_SOURCE as GraphQLContext['unifiedDataSourceStructure'],
    tokenIndex: new Map(),
    cacheDataSource: buildCacheDataSource(chain),
    logLevel: getGraphQLLogLevel(),
    graphQLContextData: {
      ws: true,
      connectionParams,
      contextBuildFailed: true,
      contextBuildError: err instanceof Error ? err.message : String(err),
    },
    body: undefined,
    requestOrigin,
  }
}

/**
 * 构建 graphql-ws 订阅用 `GraphQLContext`：**永不抛错**；失败时打 `warn` 并回落最小上下文（见 `graphQLContextData.contextBuildFailed`）。
 * 供单测直接断言行为，避免依赖 graphql-ws 内部异常路径。
 *
 * @param upgradeRequest 可选：WS 升级请求，用于填充 `requestOrigin`（`Origin` / `Sec-WebSocket-Origin`），与 HTTP Apollo context 对齐。
 */
export function buildGraphQLWsContextOrFallback(
  connectionParams?: Record<string, unknown>,
  upgradeRequest?: IncomingMessage,
): GraphQLContext {
  try {
    return buildGraphQLWsContextCore(connectionParams, upgradeRequest)
  } catch (err) {
    getLogger().warn('GraphQL WS context error', {
      error: err instanceof Error ? err.message : String(err),
    })
    return buildGraphQLWsContextAfterFailure(connectionParams, err, upgradeRequest)
  }
}

export function createGraphQLWebSocketServer(
  httpServer: Server,
  schema: GraphQLSchema
): () => Promise<void> {
  const graphqlWsPath = getBackendGraphQLHttpPath()
  const wsServer = new WebSocketServer({ noServer: true })

  const serverCleanup = useServer(
    {
      schema,
      context: async (ctx) =>
        buildGraphQLWsContextOrFallback(
          ctx.connectionParams as Record<string, unknown> | undefined,
          ctx.extra.request,
        ),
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
    wsServer,
  )

  const onHttpUpgrade = (request: IncomingMessage, socket: Duplex, head: Buffer) => {
    const upgradeHeader = request.headers.upgrade
    if (!upgradeHeader || upgradeHeader.toLowerCase() !== 'websocket') {
      return
    }
    const pathname = upgradePathname(request.url)
    if (pathname !== graphqlWsPath) {
      getLogger().debug('GraphQL WS: rejecting WebSocket upgrade for non-GraphQL path', {
        pathname,
        expectedPath: graphqlWsPath,
      })
      rejectWebSocketUpgradeUnknownMountPath(socket)
      return
    }
    wsServer.handleUpgrade(request, socket, head, (ws) => {
      wsServer.emit('connection', ws, request)
    })
  }

  httpServer.on('upgrade', onHttpUpgrade)

  getLogger().info(
    `GraphQL WebSocket server listening on ws path ${graphqlWsPath} (graphql-ws: web desktop/mobile, extension, native app)`,
  )

  return async () => {
    httpServer.off('upgrade', onHttpUpgrade)
    try {
      await serverCleanup.dispose()
    } catch (error) {
      getLogger().warn('Error disposing GraphQL WebSocket server', {
        error: error instanceof Error ? error.message : String(error),
      })
    }
  }
}
