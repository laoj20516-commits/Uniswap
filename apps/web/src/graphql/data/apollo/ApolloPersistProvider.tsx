import { ApolloProvider } from '@apollo/client'
import type { NormalizedCacheObject } from '@apollo/client'
import { persistCache } from 'apollo3-cache-persist'
import type { PersistentStorage } from 'apollo3-cache-persist/lib/types'
import { createApolloClient, setApolloClient } from 'graphql/data/apollo/client'
import { setupSharedApolloCache } from 'uniswap/src/data/cache'
import { isTestEnv } from 'utilities/src/environment/env'
import { logger } from 'utilities/src/logger/logger'
import { PropsWithChildren, useEffect, useState } from 'react'

const MAX_CACHE_SIZE_BYTES = 2 * 1024 * 1024 // 2MB

const localStorageAdapter: PersistentStorage<string> = {
  getItem: (key: string) => Promise.resolve(typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null),
  setItem: (key: string, value: string) => {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, value)
    }
    return Promise.resolve()
  },
  removeItem: (key: string) => {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(key)
    }
    return Promise.resolve()
  },
}

/**
 * 先恢复 Apollo cache（localStorage），再创建并注入 client，供全站使用。
 * 二次进入/刷新时先展示缓存再发请求。测试环境不持久化。
 */
export function ApolloPersistProvider({ children }: PropsWithChildren) {
  const [client, setClient] = useState<ReturnType<typeof createApolloClient> | null>(null)

  useEffect(() => {
    if (isTestEnv()) {
      const cache = setupSharedApolloCache() as unknown as import('@apollo/client').ApolloCache<NormalizedCacheObject>
      const c = createApolloClient(cache)
      setApolloClient(c)
      setClient(c)
      return () => {}
    }

    let cancelled = false
    const cache = setupSharedApolloCache() as unknown as import('@apollo/client').InMemoryCache

    persistCache({
      cache,
      storage: localStorageAdapter,
      maxSize: MAX_CACHE_SIZE_BYTES,
    })
      .then(() => {
        if (cancelled) {
          return
        }
        const c = createApolloClient(cache as unknown as import('@apollo/client').ApolloCache<NormalizedCacheObject>)
        setApolloClient(c)
        setClient(c)
      })
      .catch((err) => {
        logger.error(err, { tags: { file: 'ApolloPersistProvider', function: 'persistCache' } })
        if (cancelled) {
          return
        }
        const c = createApolloClient(cache as unknown as import('@apollo/client').ApolloCache<NormalizedCacheObject>)
        setApolloClient(c)
        setClient(c)
      })

    return () => {
      cancelled = true
    }
  }, [])

  if (!client) {
    return null
  }

  return <ApolloProvider client={client}>{children}</ApolloProvider>
}
