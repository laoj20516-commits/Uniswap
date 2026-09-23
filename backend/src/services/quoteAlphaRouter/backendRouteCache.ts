import type { IRouteCachingProvider } from '@uniswap/smart-order-router'

import { MemoryRouteCachingProvider } from './memoryRouteCachingProvider.js'

let memorySingleton: MemoryRouteCachingProvider | undefined

/**
 * `BACKEND_ROUTE_CACHE_PROVIDER`:
 * - `memory`（默认）：进程内 Map，对齐 routing-api Route DB 的读写语义，供 E2E / 本地 `hitsCachedRoutes`。
 * - `none` / `off` / `disabled`：不注入 `routeCachingProvider`，SOR 始终 `hitsCachedRoute === false`。
 */
export function getBackendRouteCachingProvider(): IRouteCachingProvider | undefined {
  const raw = (process.env.BACKEND_ROUTE_CACHE_PROVIDER ?? 'memory').trim().toLowerCase()
  if (raw === 'none' || raw === 'off' || raw === 'disabled' || raw === 'no') {
    memorySingleton = undefined
    return undefined
  }
  if (raw === 'memory') {
    if (!memorySingleton) {
      memorySingleton = new MemoryRouteCachingProvider()
    }
    return memorySingleton
  }
  return undefined
}

/** Clear in-memory route cache (graceful shutdown, Jest, debug scripts). */
export function resetBackendRouteCache(): void {
  memorySingleton?.clear()
  memorySingleton = undefined
}
