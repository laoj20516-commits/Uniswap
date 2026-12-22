/**
 * GraphQL 内存缓存 → Redis 双写（与 graphQLcache.setCached 对齐）
 *
 * - 键：与 CacheKeys.* / resolveFieldCache 一致，不改写 key
 * - TTL：与 graphQLcache 条目一致（秒），由 setCached 在写入 Map 后传入
 * - 关闭：DISABLE_CACHE=true、REDIS_CACHE_ENABLED≠true、GRAPHQL_REDIS_MIRROR_ENABLED=false
 */

function isRedisMirrorGloballyEnabled(): boolean {
  if (process.env.DISABLE_CACHE === 'true') {return false}
  const mirrorOff = (process.env.GRAPHQL_REDIS_MIRROR_ENABLED || '').toLowerCase()
  if (mirrorOff === 'false' || mirrorOff === '0') {return false}
  const v = (process.env.REDIS_CACHE_ENABLED || '').toLowerCase()
  return v === 'true' || v === '1'
}

/**
 * 需镜像到 Redis 的键前缀（LAYER3 行情/费用/保护 + LAYER2 热点）
 * 与 CacheLayer / 产品路径对齐；不含 token: 等 LAYER1，避免全量 Token 进 Redis。
 */
export function shouldMirrorGraphqlCacheKeyToRedis(key: string): boolean {
  if (!key || typeof key !== 'string') {return false}

  // LAYER3
  if (key.includes(':layer3:')) {return true}
  if (key.startsWith('tokenMarket')) {return true}
  if (key.startsWith('tokenFeeData:')) {return true}
  if (key.startsWith('tokenProtectionInfo:')) {return true}
  if (key.startsWith('protectionInfo:')) {return true}
  if (key.startsWith('price:') || key.startsWith('priceHistory:')) {return true}
  if (key.startsWith('feeData:')) {return true}

  // LAYER2 热点（多副本共享）
  if (key.startsWith('swappableTokens')) {return true}
  if (key.startsWith('exploreStats')) {return true}
  if (key.startsWith('topV3Pools:') || key.startsWith('topV2Pairs:') || key.startsWith('topV4Pools:')) {return true}
  if (key.startsWith('convert:')) {return true}
  if (key.startsWith('currency:')) {return true}
  if (key.startsWith('exchangeRate:')) {return true}
  if (key.startsWith('tokenProjects:')) {return true}

  return false
}

/**
 * 异步写入 Redis，不阻塞 GraphQL 解析；失败静默（与既有 cacheSet 策略一致）
 */
export function scheduleGraphqlCacheMirrorToRedis(key: string, value: unknown, ttlSeconds: number): void {
  if (!isRedisMirrorGloballyEnabled()) {return}
  if (!shouldMirrorGraphqlCacheKeyToRedis(key)) {return}
  if (value === undefined) {return}
  if (Buffer.isBuffer(value)) {return}

  let ttl = Math.floor(ttlSeconds)
  if (!Number.isFinite(ttl) || ttl <= 0) {ttl = 1}

  void import('./redis.js')
    .then(({ cacheSet }) => cacheSet(key, value, ttl, true))
    .catch(() => {})
}
