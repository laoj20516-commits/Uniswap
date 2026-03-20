/**
 * 集中配置：Tenderly 超时、RPC 调用级故障转移、报价响应可观测性 HTTP 头。
 * 通过环境变量调参，无需改 CDK 即可在 Lambda 控制台覆盖。
 */

const BOOL_TRUE = new Set(['1', 'true', 'yes', 'on'])

function parseBoolEnv(value: string | undefined, defaultTrue: boolean): boolean {
  if (value === undefined || value === '') return defaultTrue
  return BOOL_TRUE.has(value.trim().toLowerCase())
}

/** Tenderly HTTP 客户端超时（毫秒），与 injector-sor 中原先硬编码 2500 对齐为默认值 */
export function getTenderlyHttpTimeoutMs(): number {
  const raw = process.env.TENDERLY_HTTP_TIMEOUT_MS
  if (raw === undefined || raw === '') return 2500
  const n = Number.parseInt(raw, 10)
  if (!Number.isFinite(n)) return 2500
  return Math.min(120_000, Math.max(1000, n))
}

/** 是否在单次 RPC 调用失败时尝试同链其它健康节点（需至少 2 个 provider） */
export function isRpcGatewayCallFailoverEnabled(): boolean {
  return parseBoolEnv(process.env.RPC_GATEWAY_CALL_FAILOVER_ENABLED, false)
}

/** 单次调用最多尝试的 provider 数量（含首次） */
export function getRpcGatewayCallFailoverMaxAttempts(): number {
  const raw = process.env.RPC_GATEWAY_CALL_FAILOVER_MAX_ATTEMPTS
  if (raw === undefined || raw === '') return 3
  const n = Number.parseInt(raw, 10)
  if (!Number.isFinite(n) || n < 1) return 3
  return Math.min(8, n)
}

export function getEffectiveRpcFailoverMaxAttempts(providerCount: number): number {
  if (!isRpcGatewayCallFailoverEnabled() || providerCount < 2) return 1
  const cap = getRpcGatewayCallFailoverMaxAttempts()
  return Math.min(cap, providerCount)
}

/** 是否在 JSON 报价响应外附加 X-Routing-* / Cache-Control（默认开启） */
export function isRoutingApiQuoteResilienceHeadersEnabled(): boolean {
  return parseBoolEnv(process.env.ROUTING_API_QUOTE_RESILIENCE_HEADERS, true)
}

/** 命中 Dynamo 路由缓存时 Cache-Control 的 max-age（秒）；0 表示不发送 max-age（仍 no-store） */
export function getQuoteRouteCacheHitMaxAgeSeconds(): number {
  const raw = process.env.ROUTING_API_QUOTE_CACHE_HIT_MAX_AGE_SEC
  if (raw === undefined || raw === '') return 5
  const n = Number.parseInt(raw, 10)
  if (!Number.isFinite(n) || n < 0) return 5
  return Math.min(120, n)
}

export type QuoteResilienceHeaderContext = {
  hitsCachedRoutes: boolean
  /** 与响应体 `simulationStatus` 相同（RoutingApiSimulationStatus 字符串值） */
  simulationStatus: string
  /** 请求是否携带 simulateFromAddress（意图走 Tenderly 路径） */
  tenderlyRequested: boolean
}

/**
 * 供客户端 / 网关观测：路由缓存命中、模拟与 gas 估算路径、短缓存提示。
 */
export function buildQuoteResponseResilienceHeaders(ctx: QuoteResilienceHeaderContext): Record<string, string> {
  if (!isRoutingApiQuoteResilienceHeadersEnabled()) {
    return {}
  }

  const headers: Record<string, string> = {
    'X-Routing-Route-Cache': ctx.hitsCachedRoutes ? 'HIT' : 'MISS',
  }

  let gasMode: 'TENDERLY' | 'TENDERLY_DEGRADED' | 'HEURISTIC' = 'HEURISTIC'
  if (ctx.tenderlyRequested) {
    gasMode = ctx.simulationStatus === 'SUCCESS' ? 'TENDERLY' : 'TENDERLY_DEGRADED'
  }

  headers['X-Routing-Gas-Estimate-Mode'] = gasMode
  headers['X-Routing-Simulation-Status'] = ctx.simulationStatus

  const maxAge = getQuoteRouteCacheHitMaxAgeSeconds()
  if (ctx.hitsCachedRoutes && maxAge > 0) {
    headers['Cache-Control'] = `private, max-age=${maxAge}, stale-while-revalidate=2`
  } else {
    headers['Cache-Control'] = 'private, no-store'
  }

  return headers
}
