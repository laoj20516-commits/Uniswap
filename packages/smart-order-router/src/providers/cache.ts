/**
 * Generic cache used by providers. Allows caching of results to minimize
 * round trips to external data sources.
 *
 * @export
 * @interface ICache
 * @template T
 */
export interface ICache<T> {
  get(key: string): Promise<T | undefined>

  batchGet(keys: Set<CacheBatchKey>): Promise<Record<string, T | undefined>>

  set(key: string, value: T, ttl?: number): Promise<boolean>

  has(key: string): Promise<boolean>
}

export type CacheCompositeKey = {
  cacheKey: string
  block: number
}

export type CacheBatchKey = string | CacheCompositeKey

export function cacheBatchKeyToRecordKey(key: CacheBatchKey): string {
  return typeof key === 'string' ? key : `${key.cacheKey}:${key.block}`
}
