import prometheus from 'prom-client';
import { config } from '../config/env.js';
import { elapsedMonotonicMs, getMonotonicMs } from '../services/time-helpers/index.js';

// 创建 Prometheus 注册表
const register = new prometheus.Registry();

// 添加默认指标
prometheus.collectDefaultMetrics({ register });

// HTTP 请求持续时间直方图
export const httpRequestDurationMicroseconds = new prometheus.Histogram({
  name: 'http_request_duration_seconds',
  help: 'Duration of HTTP requests in seconds',
  labelNames: ['method', 'route', 'status_code'],
  buckets: [0.1, 0.3, 0.5, 0.7, 1, 3, 5, 7, 10],
  registers: [register],
});

// HTTP 请求总数计数器
export const httpRequestsTotal = new prometheus.Counter({
  name: 'http_requests_total',
  help: 'Total number of HTTP requests',
  labelNames: ['method', 'route', 'status_code'],
  registers: [register],
});

// 活跃连接数
export const httpRequestsInProgress = new prometheus.Gauge({
  name: 'http_requests_in_progress',
  help: 'Number of HTTP requests currently in progress',
  registers: [register],
});

// 数据库连接池指标
export const dbConnectionsActive = new prometheus.Gauge({
  name: 'db_connections_active',
  help: 'Number of active database connections',
  registers: [register],
});

export const dbConnectionsIdle = new prometheus.Gauge({
  name: 'db_connections_idle',
  help: 'Number of idle database connections',
  registers: [register],
});

// Redis 连接指标
export const redisConnectionsActive = new prometheus.Gauge({
  name: 'redis_connections_active',
  help: 'Number of active Redis connections',
  registers: [register],
});

// 业务指标
export const swapRequestsTotal = new prometheus.Counter({
  name: 'swap_requests_total',
  help: 'Total number of swap requests',
  labelNames: ['chain', 'status'],
  registers: [register],
});

export const poolRequestsTotal = new prometheus.Counter({
  name: 'pool_requests_total',
  help: 'Total number of pool requests',
  labelNames: ['chain', 'type'],
  registers: [register],
});

export const forApiRequestsTotal = new prometheus.Counter({
  name: 'for_api_requests_total',
  help: 'Total FOR API requests',
  labelNames: ['path', 'outcome', 'statusCode'],
  registers: [register],
});

export function recordForApiRequest(params: {
  path: string
  outcome: string
  statusCode: number
}): void {
  forApiRequestsTotal.inc({
    path: params.path,
    outcome: params.outcome,
    statusCode: String(params.statusCode),
  })
}

/**
 * GraphQL 进程内 / Redis 读缓存路径结果（与 graphQLcache 中 cacheStats 一致方向）。
 * key_class 仅 `token` | `other`，避免按地址等高基数打标签。
 */
const graphqlCacheLookupsTotal = new prometheus.Counter({
  name: 'graphql_cache_lookups_total',
  help: 'GraphQL cache lookup outcomes (memory/redis miss)',
  labelNames: ['outcome', 'key_class'],
  registers: [register],
})

export type GraphqlCacheLookupOutcome = 'hit_memory' | 'hit_redis' | 'miss'

export function recordGraphqlCacheLookup(outcome: GraphqlCacheLookupOutcome, cacheKey: string): void {
  if (!config?.metrics?.enabled) {
    return
  }
  const keyClass = cacheKey.startsWith('Token:') ? 'token' : 'other'
  graphqlCacheLookupsTotal.labels(outcome, keyClass).inc()
}

// 创建指标中间件
export const metricsMiddleware = (req: any, res: any, next: any) => {
  if (!config?.metrics?.enabled) {
    return next();
  }

  const startMark = getMonotonicMs();
  const route = req.route?.path || req.path;

  // 增加活跃请求计数
  httpRequestsInProgress.inc();

  // 请求完成后的回调
  res.once('finish', () => {
    const duration = elapsedMonotonicMs(startMark) / 1000; // 转换为秒

    // 记录请求持续时间
    httpRequestDurationMicroseconds
      .labels(req.method, route, res.statusCode.toString())
      .observe(duration);

    // 增加请求总数
    httpRequestsTotal
      .labels(req.method, route, res.statusCode.toString())
      .inc();

    // 减少活跃请求计数
    httpRequestsInProgress.dec();
  });

  return next();
};

// 获取指标数据
export const getMetrics = async () => {
  return await register.metrics();
};

// 重置指标（用于测试）
export const resetMetrics = () => {
  register.clear();
};

// 导出注册表
export { register };
