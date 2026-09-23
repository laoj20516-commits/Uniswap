/**
 * Apollo Server setup for /v1/graphql endpoint
 *
 * This server provides a GraphQL API that matches the frontend's expected schema,
 * transforming subgraph data to match frontend requirements.
 *
 * 与 ConnectRPC / Trading API 一致：可覆盖配置从请求获取。
 * - variables.logLevel 或 header x-graphql-log-level → context.logLevel
 * - variables.subgraphQueryTimeout（毫秒）→ context.subgraphQueryTimeout（供 resolvers 传给 graphql/client）
 * - 未传则使用 env（GRAPHQL_LOG_LEVEL、SUBGRAPH_QUERY_TIMEOUT 等）。
 *
 * 解析层防护（graphQLHttpRequestGuards）：POST body 校验 variables 为对象、体积/深度/键数上限。
 * Schema：scalar EthereumAddress 等与前端同源（packages/uniswap/.../schema.graphql → yarn generate:backend-schema）；抽样审计见 createGraphQLResponseAuditPlugin。
 */

import type { GraphQLRequestContext, GraphQLRequestContextDidEncounterErrors } from '@apollo/server'
import { ApolloServer, BaseContext, HeaderMap } from '@apollo/server'
import { makeExecutableSchema } from '@graphql-tools/schema'
import type { NextFunction, Request, Response } from 'express'
import type { GraphQLSchema } from 'graphql'
import { getBackendGraphQLHttpPath } from './graphqlHttpPath.js'
import { resolvers } from './resolvers/index.js'
import { typeDefs } from './schema.js'

import { graphQLConfig } from '../config/graphql.js'
import { generateRequestId, generateShortHash } from '../services/hash-helpers.js'
import {
  formatInterval,
  formatTimestamp,
  getCurrentTimestamp,
} from '../services/time-helpers/index.js'
import type { Chain } from '../types/chain.js'
import { Chain as ChainEnum } from '../types/chain.js'
import type { LocalTokenDataSource, UnifiedDataSourceStructure } from '../types/dataSource.types.js'
import type { ResolversParentTypes } from '../types/graphql.resolvers.js'
import { createDnsUtils } from '../utils/dnsUtils.js'
import { getLogger, normalizeInboundRequestId } from '../utils/logger.js'
import { redactSubgraphUrlForLog } from '../utils/redactSubgraphUrlForLog.js'
import { recordGraphqlHttpE2eTrace } from './graphqlE2eTrace.js'
import { validateAndNormalizeGraphQLHttpBody } from './graphQLHttpRequestGuards.js'
import { createGraphQLFieldPerformancePlugin } from './plugins/graphQLFieldPerformancePlugin.js'
import { createGraphQLResponseAuditPlugin } from './plugins/graphQLResponseAuditPlugin.js'
import { getUnifiedDataSource } from './services/localDataService.js'
import { getUnifiedDataSourceManager } from './services/unifiedDataSourceManager.js'
import { stripUniswapGraphqlTransportVariables } from './transportVariables.js'
import { CacheKeys } from './utils/CacheKeyBuilder.js'
import { getTTLByKeySync, TTL_PRESETS } from './utils/CacheTTL.js'
import { CACHE_TTL, clearCacheKey, getCached, hasCached, setCached } from './utils/graphQLcache.js'
import type { ErrorContext } from './utils/validation.js'
import { AddressValidator, resolveGraphqlChainFromTokenFields } from './utils/validation.js'

/** Apollo HTTP POST body（guard 之后 query / variables 已规范化） */
type GraphQLHttpPostBody = {
  query?: string
  operationName?: string
  variables: Record<string, unknown>
  extensions?: Record<string, unknown>
}

/** 重新导出：供测试与其它模块引用传输层 variables 键集合 */
export {
  stripUniswapGraphqlTransportVariables,
  UNISWAP_GRAPHQL_TRANSPORT_VARIABLE_KEYS,
} from './transportVariables.js'

/** Executable schema for both Apollo Server and WebSocket subscriptions (graphql-ws) */
export function getGraphQLSchema(): GraphQLSchema {
  return makeExecutableSchema({ typeDefs, resolvers })
}

/** 统一数据源为空时的默认结构（HTTP context、GraphQL WS、internal-meta 等复用；勿在业务处再复制一份） */
export const DEFAULT_EMPTY_UNIFIED_DATA_SOURCE: UnifiedDataSourceStructure = {
  metadata: {
    version: { major: 1, minor: 0, patch: 0 },
    generatedAt: formatTimestamp(getCurrentTimestamp()),
    description:
      'The.list.of.tokens.compatible.with.the.Uniswap.Interface,generated.by.the.Uniswap.Protocol',
  },
  tokens: [],
  pools: [],
  portfolios: [],
}

/** 根据 chain 构建 cacheDataSource，供每次请求的 context 复用 */
export function buildCacheDataSource(chain: Chain): GraphQLContext['cacheDataSource'] {
  return {
    chain,
    dns: createDnsUtils(),
    getTTLByKey: (cacheKey: string) => getTTLByKeySync(cacheKey),
    getCached,
    setCached,
    clearCacheKey,
    hasCached,
    CacheKeys,
    CACHE_TTL,
    TTL_PRESETS,
  }
}

/**
 * 进程内 GraphQL 执行（meta / OG 等）使用的 context，与 HTTP /v1/graphql 请求路径一致的数据源与缓存。
 * 不经过 Apollo HTTP 层，避免 axios 自调用。
 */
export async function buildInternalGraphQLContext(params: {
  chain: Chain
  requestOrigin?: string
}): Promise<GraphQLContext> {
  const unifiedDataSourceStructure = await getUnifiedDataSourceForRequest()
  const tokenIndex = buildTokenIndex(unifiedDataSourceStructure)
  const requestId = `internal-meta-${generateShortHash(generateRequestId(), 16)}`
  const logLevel = getGraphQLLogLevel()
  return {
    requestId,
    unifiedDataSourceStructure,
    tokenIndex,
    cacheDataSource: buildCacheDataSource(params.chain),
    shouldLogDebug: logLevel === 'debug',
    logLevel,
    subgraphQueryTimeout: getSubgraphQueryTimeoutFromRequest(undefined),
    requestOrigin: params.requestOrigin,
    body: { source: 'internal-meta-web' },
  }
}

/** 获取统一数据源：优先 manager，失败则 getUnifiedDataSource，再失败则返回默认空结构 */
async function getUnifiedDataSourceForRequest(): Promise<UnifiedDataSourceStructure> {
  try {
    const manager = getUnifiedDataSourceManager()
    if (manager.isInitialized()) {
      const dataSource = manager.getDataSource()
      if (dataSource) {
        return dataSource
      }
      getLogger().debug('UnifiedDataSourceManager data is null, using fallback')
    } else {
      getLogger().debug('UnifiedDataSourceManager not initialized, using direct service call')
    }
    return getUnifiedDataSource() ?? DEFAULT_EMPTY_UNIFIED_DATA_SOURCE
  } catch (dataSourceError) {
    getLogger().error('Error getting unified data source, using empty fallback', {
      error: dataSourceError instanceof Error ? dataSourceError.message : String(dataSourceError),
      stack: dataSourceError instanceof Error ? dataSourceError.stack : undefined,
    })
    return DEFAULT_EMPTY_UNIFIED_DATA_SOURCE
  }
}

/** 从统一数据源构建 token 索引 Map<"chain:address", LocalTokenDataSource> */
export function buildTokenIndex(
  unifiedDataSourceStructure: UnifiedDataSourceStructure,
): Map<string, LocalTokenDataSource> {
  const tokenIndex = new Map<string, LocalTokenDataSource>()
  if (!unifiedDataSourceStructure?.tokens) {
    return tokenIndex
  }
  for (const token of unifiedDataSourceStructure.tokens) {
    if (!token.address) {
      continue
    }
    const gqlChain = resolveGraphqlChainFromTokenFields(token.chain, token.chainId)
    if (!gqlChain) {
      continue
    }
    try {
      const address = AddressValidator.isSolana(gqlChain)
        ? token.address
        : token.address.toLowerCase()
      const key = `${gqlChain}:${address}`
      tokenIndex.set(key, token)
      if (token.id && token.id !== key) {
        tokenIndex.set(token.id.toLowerCase(), token)
      }
    } catch (tokenError) {
      getLogger().debug('Skipping invalid token in index build', {
        error: tokenError instanceof Error ? tokenError.message : String(tokenError),
        chain: token.chain,
        address: token.address,
      })
    }
  }
  return tokenIndex
}

/** 合法日志级别 */
const VALID_LOG_LEVELS = ['off', 'concise', 'debug'] as const
export type GraphQLLogLevel = (typeof VALID_LOG_LEVELS)[number]

/** 从 process.env 读取 GraphQL 日志级别，便于测试和复用 */
export function getGraphQLLogLevel(): GraphQLLogLevel {
  const envLevel = process.env.GRAPHQL_LOG_LEVEL as GraphQLLogLevel | undefined
  if (envLevel && VALID_LOG_LEVELS.includes(envLevel)) {
    return envLevel
  }
  if (process.env.VERBOSE_LOGS === 'true') {
    return 'debug'
  }
  if (process.env.NODE_ENV === 'development') {
    return 'concise'
  }
  return 'off'
}

/** 从请求（variables 或 header）解析日志级别，与 ConnectRPC/Trading API「配置从请求获取」一致；未传或非法则用 getGraphQLLogLevel() */
export function getGraphQLLogLevelFromRequest(
  variables: Record<string, unknown> | undefined,
  headerValue: string | string[] | undefined,
): GraphQLLogLevel {
  const fromVar = variables?.logLevel
  if (typeof fromVar === 'string' && VALID_LOG_LEVELS.includes(fromVar as GraphQLLogLevel)) {
    return fromVar as GraphQLLogLevel
  }
  const raw = Array.isArray(headerValue) ? headerValue[0] : headerValue
  if (
    typeof raw === 'string' &&
    VALID_LOG_LEVELS.includes(raw.trim().toLowerCase() as GraphQLLogLevel)
  ) {
    return raw.trim().toLowerCase() as GraphQLLogLevel
  }
  return getGraphQLLogLevel()
}

/** 从请求 variables 解析子图查询超时（毫秒），合法正整数才覆盖；未传或非法则返回 undefined（调用方用 config 默认值） */
export function getSubgraphQueryTimeoutFromRequest(
  variables: Record<string, unknown> | undefined,
): number | undefined {
  const v = variables?.subgraphQueryTimeout
  if (v == null) {
    return undefined
  }
  const n = typeof v === 'number' ? v : parseInt(String(v), 10)
  return Number.isInteger(n) && n > 0 ? n : undefined
}

/** 从 x-feature-flags header 解析：支持 "a,b,c" => string[] 或 "a=true,b=false" => Record<string, boolean> */
export function parseFeatureFlags(
  headerValue: string | string[] | undefined,
): Record<string, boolean> | string[] | undefined {
  if (headerValue == null || headerValue === '') {
    return undefined
  }
  const raw = Array.isArray(headerValue) ? headerValue.join(',') : String(headerValue)
  if (!raw.trim()) {
    return undefined
  }
  if (raw.includes('=')) {
    return raw.split(',').reduce<Record<string, boolean>>((acc, pair) => {
      const [key, value] = pair.split('=').map((s) => s.trim())
      if (!key) {
        return acc
      }
      acc[key] = value === 'true' || value === '1'
      return acc
    }, {})
  }
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
}

/** 构建请求元数据（供 graphQLContextData 及日志复用） */
export function buildContextData(params: {
  req: Request
  chain: Chain
  requestId: string
  ipAddress?: string
  userId?: string
  featureFlags?: Record<string, boolean> | string[]
  body?: Record<string, unknown>
}): Record<string, unknown> {
  const { req, chain, requestId, ipAddress, userId, featureFlags, body } = params
  return {
    requestId,
    chain,
    method: req.method,
    url: req.url,
    path: req.path,
    originalUrl: req.originalUrl,
    ipAddress,
    userAgent: req.headers['user-agent'],
    referer: req.headers['referer'] || req.headers['referrer'],
    userId,
    featureFlags,
    bodyPreview: body ? JSON.stringify(body).substring(0, 500) : 'no body',
  }
}

/**
 * Apollo Server Context
 *
 * Context object passed to GraphQL resolvers.
 * Contains request-specific information that can be used throughout the resolver chain.
 *
 * ⚠️ 注意：parent, args, info 不是 context 的一部分
 * 这些参数由 Apollo Server 在调用 resolver 时自动传递：
 * - parent: 父对象（由 GraphQL 执行引擎传递）
 * - args: 查询参数（由 GraphQL 执行引擎传递）
 * - info: GraphQLResolveInfo（由 GraphQL 执行引擎传递）
 *
 * Note: parent, args, info are NOT part of context
 * These parameters are automatically passed by Apollo Server when calling resolvers:
 * - parent: Parent object (passed by GraphQL execution engine)
 * - args: Query arguments (passed by GraphQL execution engine)
 * - info: GraphQLResolveInfo (passed by GraphQL execution engine)
 */
export interface GraphQLContext extends BaseContext {
  /** Optional request ID for tracking and logging purposes */
  requestId: string
  /** Optional user identifier (from auth headers or request body, if available) */
  userId?: string
  /** Client IP address (from X-Forwarded-For or req.ip) */
  ipAddress?: string
  /** Feature flags for this request (parsed from headers or body) */
  featureFlags?: Record<string, boolean> | string[]
  /** Unified data source structure (for debugging purposes, not used in production, used for local data service) */
  unifiedDataSourceStructure: UnifiedDataSourceStructure
  /** Token index for O(1) lookup: Map<"chain:address", LocalTokenDataSource> */
  tokenIndex: Map<string, LocalTokenDataSource>
  /**
   * 统一缓存数据源：chain/dns 与 CacheKeyBuilder 一致，所有键与 schema.ts 类型及查询参数一致。
   * 用法：context.cacheDataSource.getCached(context.cacheDataSource.CacheKeys.xxx(params))。
   */
  cacheDataSource: {
    /** 当前请求链（与 CacheKeyBuilder 键参数一致，默认 'ETHEREUM'） */
    chain: Chain
    /** DNS 解析（hostname 解析等，与缓存键无直接关系但同属基础设施） */
    dns: {
      resolveHostname: (hostname: string, retries?: number) => Promise<string>
      checkSystemDnsHealth: () => Promise<boolean>
      checkDnsServerHealth: (dnsServer: string, timeout?: number) => Promise<boolean>
    }
    getTTLByKey: (cacheKey: string) => number
    getCached: <T>(key: string) => T | null
    setCached: <T>(key: string, value: T, ttl?: number) => void
    clearCacheKey: (key: string) => void
    hasCached: (key: string) => boolean
    /** 与 schema 一致的缓存键构建（见 CacheKeyBuilder.ts） */
    CacheKeys: typeof CacheKeys
    CACHE_TTL: typeof CACHE_TTL
    TTL_PRESETS: typeof TTL_PRESETS
  }
  /** Optional request body (for debugging purposes, not used in production) */
  body?: Record<string, unknown>
  /**
   * Request origin (e.g. https://app.example.com) for building absolute URLs (e.g. image proxy).
   * From req: protocol + host; behind proxy use PUBLIC_ORIGIN or X-Forwarded-* headers.
   */
  requestOrigin?: string
  /** Context data for debugging purposes, not used in production */
  graphQLContextData?: Record<string, unknown>
  /**
   * Request-scoped cache for TokenProject.tokens: projectId → tokens[].
   * 同一请求内多个 Token 共用一个 project 时只解析一次，避免重复 getLocalTokens + batch。
   */
  _tokenProjectTokensByProjectId?: Map<string, ResolversParentTypes['TokenProject']['tokens']>
  /** Request-scoped inflight coalescing for TokenProject.tokens fetch path (avoids cross-request blocking). */
  _tokenProjectTokensInflight?: Map<string, Promise<ResolversParentTypes['TokenProject']['tokens']>>
  /**
   * tokenProjects(contracts: …) request contracts — scopes nested Token.protectionInfo to official parity
   * (explicit-address matches only; bridged / native nested tokens → null).
   */
  _tokenProjectsRequestContracts?: import('../types/graphql.inputs.js').ContractInput[]
  /** Whether to log debug messages (controlled by VERBOSE_LOGS env var or NODE_ENV). @deprecated Prefer logLevel */
  shouldLogDebug?: boolean
  /**
   * Resolver 日志级别，可在 context 中统一设置，便于实现简洁日志。
   * - off: 不输出 debug
   * - concise: 仅输出一行关键信息（如 cache HIT/MISS、条件加载结果）
   * - debug: 输出完整上下文（与 shouldLogDebug 一致）
   * 优先从请求 variables.logLevel 或 header x-graphql-log-level 读取，未传则用 GRAPHQL_LOG_LEVEL / VERBOSE_LOGS / NODE_ENV。
   */
  logLevel?: 'off' | 'concise' | 'debug'
  /** 子图查询超时（毫秒），可选；优先从请求 variables.subgraphQueryTimeout 读取，供 resolvers 传给 graphql/client 使用。 */
  subgraphQueryTimeout?: number
  /**
   * Error context for logging and tracking (used by createTokenResolverErrorContext).
   */
  errorGraphQLContext?: ErrorContext & { graphQLContextData: Record<string, unknown> }
}

let apolloServer: ApolloServer<GraphQLContext> | null = null

/**
 * Create and configure Apollo Server
 *
 * HTTP 状态码：Apollo Server 对 **解析失败、校验失败**（未知字段、未使用变量定义、非法语法等）会返回 **400** 与 `errors`，
 * 这是 Apollo 的默认语义，不是 Express guard 的 bug；业务 resolver 错误常见为 **200 + errors**。
 */
export async function createApolloServer(): Promise<ApolloServer<GraphQLContext>> {
  if (apolloServer) {
    getLogger().debug('Apollo Server: Using cached instance')
    return apolloServer
  }

  getLogger().debug('Apollo Server: Creating new instance', {
    hasTypeDefs: !!typeDefs,
    hasResolvers: !!resolvers,
    resolverKeys: Object.keys(resolvers),
  })

  const server = new ApolloServer<GraphQLContext>({
    typeDefs,
    resolvers,
    introspection: process.env.NODE_ENV !== 'production', // Enable introspection in dev
    formatError: (error) => {
      getLogger().error('GraphQL Error', {
        message: error.message,
        locations: error.locations,
        path: error.path,
        extensions: error.extensions,
      })

      // Don't expose internal errors in production
      if (process.env.NODE_ENV === 'production' && !error.message.includes('subgraph')) {
        return {
          message: 'Internal server error',
          extensions: {
            code: error.extensions?.code || 'INTERNAL_SERVER_ERROR',
          },
        }
      }

      return error
    },
    plugins: [
      createGraphQLFieldPerformancePlugin<GraphQLContext>(),
      createGraphQLResponseAuditPlugin<GraphQLContext>(),
      {
        async requestDidStart(initialRequestContext: GraphQLRequestContext<GraphQLContext>) {
          // Log request start with initial context information
          const requestStartTime = getCurrentTimestamp()
          getLogger().debug('GraphQL Request Started', {
            operationName: initialRequestContext.request.operationName,
            query: initialRequestContext.request.query?.substring(0, 100),
          })

          return {
            async didResolveOperation(requestContext: GraphQLRequestContext<GraphQLContext>) {
              const duration = getCurrentTimestamp() - requestStartTime
              getLogger().debug('GraphQL Query Resolved', {
                operationName: requestContext.request.operationName,
                query: requestContext.request.query?.substring(0, 200),
                duration: formatInterval(duration),
              })
            },
            async didEncounterErrors(
              requestContext: GraphQLRequestContextDidEncounterErrors<GraphQLContext>,
            ) {
              const duration = getCurrentTimestamp() - requestStartTime
              getLogger().error('GraphQL Errors', {
                errors: requestContext.errors,
                operationName: requestContext.request.operationName,
                duration: formatInterval(duration),
              })
            },
          }
        },
      },
    ],
  })

  apolloServer = server
  await server.start()
  getLogger().info('Apollo Server started successfully')
  getLogger().info(
    `Subgraph URL: ${redactSubgraphUrlForLog(graphQLConfig.UNISWAP_V3_SUBGRAPH_URL)}`,
  )

  // Initialize UnifiedDataSourceManager（成功/失败/回退日志在 manager.initialize() 内已打一条，此处不再重复）
  await getUnifiedDataSourceManager().initialize()

  // Log resolver info for debugging
  getLogger().debug('Apollo Server resolvers loaded', {
    resolverKeys: Object.keys(resolvers),
    hasQuery: 'Query' in resolvers,
    hasAmount: 'Amount' in resolvers,
    hasToken: 'Token' in resolvers,
    hasTokenProject: 'TokenProject' in resolvers,
    queryFields: resolvers.Query ? Object.keys(resolvers.Query) : [],
  })

  return server
}

/**
 * Get Apollo Server middleware for Express
 *
 * Apollo Server v5 integration with Express.
 * We use executeHTTPGraphQLRequest for manual integration.
 */
export async function getApolloMiddleware() {
  const server = await createApolloServer()

  const GRAPHQL_PATH = getBackendGraphQLHttpPath()

  /**
   * 检查请求路径是否匹配 GraphQL 路径
   * 默认 /v1/graphql；与 `BACKEND_GRAPHQL_PATH`、前端 Apollo 一致（见 apps/web/src/graphql/data/apollo/client.ts）
   */
  const isGraphQLPath = (path: string, originalUrl: string): boolean => {
    return path.startsWith(GRAPHQL_PATH) || originalUrl.startsWith(GRAPHQL_PATH)
  }

  return async (req: Request, res: Response, next: NextFunction) => {
    // Only handle POST requests to GraphQL endpoints
    if (req.method !== 'POST') {
      getLogger().debug('GraphQL middleware: Skipping non-POST request', {
        method: req.method,
        url: req.url,
        path: req.path,
      })
      return next()
    }

    // Check if the request path matches any supported GraphQL path
    if (!isGraphQLPath(req.path, req.originalUrl)) {
      getLogger().debug('GraphQL middleware: Path mismatch, calling next()', {
        path: req.path,
        originalUrl: req.originalUrl,
        url: req.url,
        expectedPath: GRAPHQL_PATH,
      })
      return next()
    }

    try {
      // Log request details for debugging (especially for 400 errors)
      getLogger().info('GraphQL request received', {
        method: req.method,
        url: req.url,
        path: req.path,
        originalUrl: req.originalUrl,
        contentType: req.headers['content-type'],
        bodyType: typeof req.body,
        bodyKeys: req.body ? Object.keys(req.body) : [],
        hasQuery: !!req.body?.query,
        hasVariables: !!req.body?.variables,
        bodyString: req.body ? JSON.stringify(req.body).substring(0, 200) : 'no body',
      })

      const rawBody = req.body
      if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
        getLogger().warn('GraphQL request: Invalid body format', { body: rawBody })
        return res.status(400).json({
          errors: [
            {
              message: 'Invalid request body. Expected JSON object with query field.',
              extensions: { code: 'BAD_REQUEST' },
            },
          ],
        })
      }

      const guard = validateAndNormalizeGraphQLHttpBody(rawBody as Record<string, unknown>)
      if (!guard.ok) {
        getLogger().warn('GraphQL request: body guard rejected', { message: guard.message })
        return res.status(400).json({
          errors: [{ message: guard.message, extensions: { code: guard.extensionsCode } }],
        })
      }
      const body = guard.body as GraphQLHttpPostBody
      req.body = body

      // Check if query is present
      if (!body.query && !body.operationName) {
        getLogger().warn('GraphQL request: Missing query and operationName', { body })
        return res.status(400).json({
          errors: [
            {
              message: 'Missing required field: query or operationName',
              extensions: { code: 'BAD_REQUEST' },
            },
          ],
        })
      }

      const chain = (body.variables?.chain || ChainEnum.Ethereum) as Chain
      // Prefer HTTP transport ID from requestLogger so GraphQL + access logs share one RID.
      const requestId =
        normalizeInboundRequestId(req.headers['x-request-id']) ||
        normalizeInboundRequestId((req as { requestId?: unknown }).requestId) ||
        normalizeInboundRequestId((body.variables as Record<string, unknown>)?.requestId) ||
        generateShortHash(generateRequestId(), 16)
      const ipAddress =
        (req.headers['x-forwarded-for'] as string | undefined)?.split(',')[0]?.trim() ||
        (req.socket && 'remoteAddress' in req.socket
          ? req.socket.remoteAddress || undefined
          : undefined) ||
        (req as unknown as { ip?: string }).ip
      const userIdHeader =
        (req.headers['x-user-id'] as string | undefined) ||
        (req.headers['x-user-address'] as string | undefined) ||
        ((body.variables as Record<string, unknown>)?.userId as string | undefined)
      const featureFlags = parseFeatureFlags(req.headers['x-feature-flags'])

      const unifiedDataSourceStructure = await getUnifiedDataSourceForRequest()
      const tokenIndex = buildTokenIndex(unifiedDataSourceStructure)

      // 与 ConnectRPC/Trading API 一致：可覆盖配置从请求（variables / header）读取，未传则用 env 默认值
      const vars = (body.variables as Record<string, unknown>) || {}
      const logLevel = getGraphQLLogLevelFromRequest(vars, req.headers['x-graphql-log-level'])
      const subgraphQueryTimeout = getSubgraphQueryTimeoutFromRequest(vars)
      const shouldLogDebug = logLevel === 'debug'
      const contextData = buildContextData({
        req,
        chain,
        requestId,
        ipAddress,
        userId: userIdHeader,
        featureFlags,
        body,
      })
      const requestOrigin =
        (process.env.PUBLIC_ORIGIN as string) ||
        (req.headers['x-forwarded-proto'] && req.get('host')
          ? `${(req.headers['x-forwarded-proto'] as string).split(',')[0].trim()}://${req.get(
              'host',
            )}`
          : undefined) ||
        (req.protocol && req.get('host') ? `${req.protocol}://${req.get('host')}` : undefined)

      const graphQLContext: GraphQLContext = {
        graphQLContextData: contextData,
        requestId,
        userId: userIdHeader,
        ipAddress,
        featureFlags,
        body: req.body,
        requestOrigin: requestOrigin || undefined,
        unifiedDataSourceStructure,
        tokenIndex,
        cacheDataSource: buildCacheDataSource(chain),
        shouldLogDebug,
        logLevel,
        subgraphQueryTimeout,
      }

      // Convert Express headers to HeaderMap format
      const headers = new HeaderMap()
      Object.entries(req.headers).forEach(([key, value]) => {
        if (typeof value === 'string') {
          headers.set(key.toLowerCase(), value)
        } else if (Array.isArray(value)) {
          headers.set(key.toLowerCase(), value.join(', '))
        }
      })

      // Apollo 只应收到「真实 GraphQL variables」；传输层 hints 已读入 context，此处剥离
      const bodyForApollo: GraphQLHttpPostBody = {
        ...body,
        variables: stripUniswapGraphqlTransportVariables(vars),
      }

      const isPlaywrightE2e =
        process.env.PLAYWRIGHT_E2E === '1' ||
        process.env.PLAYWRIGHT_E2E === 'true' ||
        process.env.IS_E2E_TEST === 'true'
      const e2eOperationName = body.operationName
      const e2eGraphqlStartedAt = isPlaywrightE2e ? Date.now() : 0

      // Execute GraphQL query
      // req.method is always 'POST' here since we checked it above
      let httpGraphQLResponse
      try {
        httpGraphQLResponse = await server.executeHTTPGraphQLRequest({
          httpGraphQLRequest: {
            body: bodyForApollo,
            headers,
            method: 'POST',
            search: req.url.split('?')[1] || '',
          },
          context: async () => graphQLContext as unknown as Promise<GraphQLContext>,
        })
      } catch (executeError) {
        getLogger().error('Error executing GraphQL request', {
          error: executeError instanceof Error ? executeError.message : String(executeError),
          errorName: executeError instanceof Error ? executeError.name : typeof executeError,
          stack: executeError instanceof Error ? executeError.stack : undefined,
          operationName: body.operationName,
          queryPreview: body.query ? body.query.substring(0, 200) : undefined,
          hasQuery: !!body.query,
        })
        throw executeError // Re-throw to be caught by outer catch block
      }

      // Set response headers
      if (httpGraphQLResponse.headers) {
        httpGraphQLResponse.headers.forEach((value, key) => {
          res.setHeader(key, value)
        })
      }

      // Send response
      const statusCode = httpGraphQLResponse.status || 200
      res.statusCode = statusCode

      if (isPlaywrightE2e && e2eOperationName) {
        const durationMs = Date.now() - e2eGraphqlStartedAt
        const searchQuery = typeof vars.searchQuery === 'string' ? vars.searchQuery : undefined
        const bodyString =
          httpGraphQLResponse.body.kind === 'complete' &&
          typeof httpGraphQLResponse.body.string === 'string'
            ? httpGraphQLResponse.body.string
            : undefined
        const tokenCount =
          e2eOperationName === 'SearchTokensWeb' || e2eOperationName === 'SearchTokens'
            ? (() => {
                try {
                  if (!bodyString) {
                    return undefined
                  }
                  const parsed = JSON.parse(bodyString) as {
                    data?: { searchTokens?: unknown[] }
                  }
                  return parsed.data?.searchTokens?.length
                } catch {
                  return undefined
                }
              })()
            : undefined
        getLogger().info(
          `PLAYWRIGHT_E2E GraphQL operation completed operation=${e2eOperationName} durationMs=${durationMs}` +
            (e2eOperationName === 'SearchTokensWeb' || e2eOperationName === 'SearchTokens'
              ? ` withinSearchSla=${durationMs <= 30_000} tokenCount=${
                  tokenCount ?? 'n/a'
                } searchQuery=${searchQuery ?? ''}`
              : ''),
          {
            operationName: e2eOperationName,
            durationMs,
            statusCode,
            requestId,
            searchQuery,
            tokenCount,
            withinSearchSla:
              e2eOperationName === 'SearchTokensWeb' || e2eOperationName === 'SearchTokens'
                ? durationMs <= 30_000
                : undefined,
          },
        )

        const withinSearchSla =
          e2eOperationName === 'SearchTokensWeb' || e2eOperationName === 'SearchTokens'
            ? durationMs <= 30_000
            : undefined
        await recordGraphqlHttpE2eTrace({
          req,
          operationName: e2eOperationName,
          statusCode,
          durationMs,
          requestIdFallback: requestId,
          searchQuery,
          bodyString,
          withinSearchSla,
        })
      }

      // Log response for debugging (especially for 400 errors)
      if (statusCode >= 400) {
        getLogger().warn('GraphQL response with error status', {
          statusCode,
          operationName: body.operationName,
          query: body.query?.substring(0, 200),
          contextData: graphQLContext.graphQLContextData,
        })
      }

      if (httpGraphQLResponse.body.kind === 'complete') {
        // Complete response - send all at once
        // string is a property that is a string
        res.send(httpGraphQLResponse.body.string)
      } else {
        // Streaming response - send chunks as they arrive
        // This is used for GraphQL subscriptions or large responses
        // asyncIterator is a property that is an AsyncIterableIterator of string
        getLogger().debug('GraphQL streaming response started', {
          operationName: body.operationName,
          contextData: graphQLContext.graphQLContextData,
        })

        // Ensure Transfer-Encoding header is set for chunked transfer
        if (!res.headersSent) {
          res.setHeader('Transfer-Encoding', 'chunked')
        }

        try {
          // Handle client disconnect
          let clientDisconnected = false
          const disconnectHandler = () => {
            clientDisconnected = true
            getLogger().debug('GraphQL streaming: Client disconnected', {
              operationName: body.operationName,
            })
          }
          req.on('close', disconnectHandler)
          req.on('aborted', disconnectHandler)

          // Stream chunks from async iterator
          try {
            for await (const chunk of httpGraphQLResponse.body.asyncIterator) {
              // Check if client disconnected before writing
              if (clientDisconnected) {
                getLogger().debug('GraphQL streaming: Stopping due to client disconnect')
                break
              }

              // Check if response is still writable
              if (res.writableEnded || res.destroyed) {
                getLogger().debug('GraphQL streaming: Response ended or destroyed')
                break
              }

              try {
                // Write chunk to response stream
                const canContinue = res.write(chunk)
                // If buffer is full, wait for drain event
                if (!canContinue) {
                  await new Promise<void>((resolve) => {
                    res.once('drain', resolve)
                    // Also check if client disconnected while waiting
                    if (clientDisconnected) {
                      resolve()
                    }
                  })
                }
              } catch (writeError) {
                // Handle write errors (e.g., client disconnected during write)
                if (writeError instanceof Error) {
                  const errorCode = (writeError as NodeJS.ErrnoException).code
                  if (
                    errorCode === 'ECONNRESET' ||
                    errorCode === 'EPIPE' ||
                    writeError.message.includes('ECONNRESET') ||
                    writeError.message.includes('EPIPE')
                  ) {
                    getLogger().debug('GraphQL streaming: Connection reset by client', {
                      operationName: body.operationName,
                      errorCode,
                      contextData: graphQLContext.graphQLContextData,
                    })
                    break
                  }
                }
                throw writeError
              }
            }
          } finally {
            // Clean up event listeners
            req.removeListener('close', disconnectHandler)
            req.removeListener('aborted', disconnectHandler)
          }

          // End the response if not already ended
          if (!res.writableEnded && !res.destroyed) {
            res.end()
            getLogger().debug('GraphQL streaming response completed', {
              operationName: body.operationName,
              contextData: graphQLContext.graphQLContextData,
            })
          }
        } catch (streamError) {
          // Handle streaming errors
          getLogger().error('GraphQL streaming error', {
            error: streamError instanceof Error ? streamError.message : String(streamError),
            operationName: body.operationName,
            stack: streamError instanceof Error ? streamError.stack : undefined,
            contextData: graphQLContext.graphQLContextData,
          })

          // Try to send error response if headers not sent
          if (!res.headersSent) {
            res.status(500).json({
              errors: [
                {
                  message: 'Error during streaming response',
                  extensions: { code: 'INTERNAL_SERVER_ERROR' },
                },
              ],
            })
          } else if (!res.writableEnded && !res.destroyed) {
            // If headers already sent, try to end the response gracefully
            res.end()
          }
        }
      }
      return undefined
    } catch (error) {
      // 记录详细的错误信息以便诊断
      const errorDetails = {
        error: error instanceof Error ? error.message : String(error),
        errorName: error instanceof Error ? error.name : typeof error,
        stack: error instanceof Error ? error.stack : undefined,
        method: req.method,
        url: req.url,
        path: req.path,
        originalUrl: req.originalUrl,
        contentType: req.headers['content-type'],
        bodyType: typeof req.body,
        body: req.body ? JSON.stringify(req.body).substring(0, 500) : 'no body',
        // 添加更多诊断信息
        hasServer: !!server,
        serverStarted: server ? 'unknown' : 'no server',
        bodyKeys: req.body && typeof req.body === 'object' ? Object.keys(req.body) : [],
        hasQuery: !!req.body?.query,
        queryPreview: req.body?.query ? req.body.query.substring(0, 200) : undefined,
      }

      getLogger().error('Apollo Server middleware error:', errorDetails)

      // 同时输出到 console 以确保错误信息可见（特别是在开发环境中）
      if (process.env.NODE_ENV !== 'production') {
        // eslint-disable-next-line no-console
        console.error('❌ Apollo Server middleware error:', {
          message: errorDetails.error,
          name: errorDetails.errorName,
          stack: errorDetails.stack?.split('\n').slice(0, 10).join('\n'), // 前10行堆栈
          url: errorDetails.url,
          method: errorDetails.method,
          hasQuery: errorDetails.hasQuery,
          queryPreview: errorDetails.queryPreview,
        })
      }

      // Always send a response, even if headers were already sent (try to end gracefully)
      if (!res.headersSent) {
        // Check if it's a validation error (400) or server error (500)
        const statusCode =
          error instanceof Error &&
          (error.message.includes('Invalid') ||
            error.message.includes('Missing') ||
            error.message.includes('BAD_REQUEST'))
            ? 400
            : 500

        // 在开发环境中返回更详细的错误信息
        const errorMessage =
          process.env.NODE_ENV === 'production'
            ? 'Internal server error'
            : error instanceof Error
            ? error.message
            : 'Internal server error'

        return res.status(statusCode).json({
          errors: [
            {
              message: errorMessage,
              extensions: {
                code: statusCode === 400 ? 'BAD_REQUEST' : 'INTERNAL_SERVER_ERROR',
                ...(process.env.NODE_ENV !== 'production' && error instanceof Error
                  ? {
                      errorName: error.name,
                      stack: error.stack?.split('\n').slice(0, 5).join('\n'), // 只返回前5行堆栈
                    }
                  : {}),
              },
            },
          ],
        })
      }
      return next(error)
    }
  }
}

/**
 * Stop Apollo Server (for graceful shutdown)
 */
export async function stopApolloServer(): Promise<void> {
  if (apolloServer) {
    await apolloServer.stop()
    apolloServer = null
    getLogger().info('Apollo Server stopped')
  }
}
