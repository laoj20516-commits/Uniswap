import { ApolloCache, NormalizedCacheObject } from '@apollo/client'
import { persistCache } from 'apollo3-cache-persist'
import { PersistentStorage } from 'apollo3-cache-persist/lib/types'
import { setupSharedApolloCache } from 'uniswap/src/data/cache'
import { getLogger } from 'utilities/src/logger/logger'
import { isExtension } from 'utilities/src/platform'

/** chrome.storage-backed persist can hang under some Extension tab loads — don't block Apollo forever. */
const EXTENSION_PERSIST_CACHE_TIMEOUT_MS = 2_000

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
  const cache = setupSharedApolloCache()

  try {
    const persist = persistCache({
      cache,
      storage,
      maxSize: maxCacheSizeInBytes,
    })
    if (isExtension) {
      await Promise.race([
        persist,
        new Promise<void>((resolve) => {
          setTimeout(resolve, EXTENSION_PERSIST_CACHE_TIMEOUT_MS)
        }),
      ])
    } else {
      await persist
    }
  } catch (error) {
    getLogger().error(error, { tags: { file: 'cache', function: 'initAndPersistCache' } })
  }

  return cache
}
