'use strict'

/**
 * 每个 Jest worker / globalTeardown 共用的清理：axios 子图孤儿请求、AlphaRouter RPC、CacheCleanupManager 定时器、Winston transport。
 *
 * @param {{ destroyGlobalHttpAgents?: boolean }} [options]
 *   - `destroyGlobalHttpAgents` (default true for process/globalTeardown): `http(s).globalAgent.destroy()`.
 *   - Per-test-file `afterAll` should pass `false` so we do not nuke keep-alive mid-worker the way
 *     `teardownAlphaRouter` avoids (next suite can 500 / leave half-closed sockets → force-exit).
 *   - RPC sockets are still cleared via `destroyAllRpcProviders` → `destroyHttpKeepAliveSocketsForUrl`.
 */
async function runJestWorkerTeardown(options = {}) {
  if (
    process.env.JEST_SKIP_WINSTON_TEARDOWN === 'true' ||
    process.env.JEST_SKIP_WINSTON_TEARDOWN === '1'
  ) {
    return
  }
  const destroyGlobalHttpAgents = options.destroyGlobalHttpAgents !== false
  try {
    const { flushExploreStatsStaleRevalidateForTests } = await import(
      './src/services/exploreStatsService.js'
    )
    await flushExploreStatsStaleRevalidateForTests()
  } catch {
    /* 模块未加载 */
  }
  try {
    const { stopExploreStatsWarmupCron, stopPeriodicBundleWarmup } = await import(
      './src/graphql/utils/cacheWarmup.js'
    )
    stopPeriodicBundleWarmup()
    stopExploreStatsWarmupCron()
  } catch {
    /* 模块未加载 */
  }
  try {
    const { cancelScheduledGetRewardsCleanupInit } = await import(
      './src/services/getRewardsService.js'
    )
    cancelScheduledGetRewardsCleanupInit()
  } catch {
    /* 模块未加载 */
  }
  try {
    const { abortTrackedAxiosRequests, resetAxiosAbortTracking } = await import(
      './src/utils/axiosAbortTracking.js'
    )
    await abortTrackedAxiosRequests()
    resetAxiosAbortTracking()
  } catch {
    /* 模块未加载 */
  }
  try {
    const { shutdownAlphaRouterBackgroundWork } = await import(
      './src/services/quoteAlphaRouter/generateQuoteAlphaRouter.js'
    )
    // Never destroy globalAgent inside SOR shutdown here — controlled below for Jest file vs process scope.
    await shutdownAlphaRouterBackgroundWork(undefined, { destroyHttpKeepAliveAgents: false })
  } catch {
    /* 模块未加载 */
  }
  try {
    const { cacheCleanupManager } = await import('./src/graphql/utils/CacheCleanupManager.js')
    cacheCleanupManager.stopAll()
  } catch {
    /* 模块未加载 */
  }
  try {
    const { closeRedisConnection } = await import('./src/graphql/utils/redis.js')
    await closeRedisConnection()
  } catch {
    /* 模块未加载 */
  }
  try {
    const { destroyAllRpcProviders, destroyHttpKeepAliveAgents } = await import(
      './src/utils/rpc.js'
    )
    // shutdownAlphaRouter already destroyAllRpcProviders; call again for workers that never loaded SOR.
    destroyAllRpcProviders()
    if (destroyGlobalHttpAgents) {
      destroyHttpKeepAliveAgents()
    }
  } catch {
    /* 模块未加载 */
  }
  try {
    const { __resetGasEstimateProviderCacheForTests } = await import(
      './src/routes/tradingApi/services/gasEstimates.js'
    )
    __resetGasEstimateProviderCacheForTests()
  } catch {
    /* 模块未加载 */
  }
  try {
    const { shutdownChainApolloClientsForTests } = await import('./src/graphql/client.js')
    await shutdownChainApolloClientsForTests()
  } catch {
    /* 模块未加载 */
  }
  try {
    const { shutdownTimestampManagerForTests } = await import(
      './src/services/time-helpers/index.js'
    )
    shutdownTimestampManagerForTests()
  } catch {
    /* 模块未加载 */
  }
  try {
    const { closeWinstonTransports } = await import('./src/utils/logger.js')
    closeWinstonTransports()
  } catch {
    /* 模块未加载 */
  }
}

module.exports = { runJestWorkerTeardown }
