import { ApolloCache, InMemoryCache, NormalizedCacheObject } from '@apollo/client'
import { persistCache } from 'apollo3-cache-persist'
import { PersistentStorage } from 'apollo3-cache-persist/lib/types'
import { setupSharedApolloCache } from 'uniswap/src/data/cache'
import { getLogger } from 'utilities/src/logger/logger'

/**
 * Initializes and persists/rehydrates cache
 */
export async function initAndPersistCache({
  storage,
  maxCacheSizeInBytes,
}: {
  storage: PersistentStorage<string>
  maxCacheSizeInBytes: number
}): Promise<ApolloCache<NormalizedCacheObject>> {
  const cache = setupSharedApolloCache() as unknown as InMemoryCache

  try {
    await persistCache({
      cache,
      storage,
      maxSize: maxCacheSizeInBytes,
    })
  } catch (error) {
    getLogger().error(error, { tags: { file: 'cache', function: 'initAndPersistCache' } })
  }

  return cache
}
