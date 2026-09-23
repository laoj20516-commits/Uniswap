import { ApolloProvider } from '@apollo/client'
import { persistCache } from 'apollo3-cache-persist'
import type { PersistentStorage } from 'apollo3-cache-persist/lib/types'
import { createApolloClient, setApolloClient } from 'graphql/data/apollo/client'
import { setupSharedApolloCache } from 'uniswap/src/data/cache'
import { isUnitTestEnv } from 'utilities/src/environment/env'
import { getLogger } from 'utilities/src/logger/logger'
import { PropsWithChildren, useEffect, useState } from 'react'

const MAX_CACHE_SIZE_BYTES = 2 * 1024 * 1024 // 2MB

/** Jest 全树挂载（`InterfaceApplicationRoot`）时避免首帧 `null` → `useEffect` 再注入 client 的额外 act 边界。 */
let sharedTestApolloClient: ReturnType<typeof createApolloClient> | null = null

function getOrCreateTestApolloClient(): ReturnType<typeof createApolloClient> {
  if (!sharedTestApolloClient) {
    const cache = setupSharedApolloCache()
    sharedTestApolloClient = createApolloClient(cache)
    setApolloClient(sharedTestApolloClient)
  }
  return sharedTestApolloClient
}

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
 * 二次进入/刷新时先展示缓存再发请求。Jest/Cypress 单元测试不持久化；Playwright E2E 与生产一致。
 */
export function ApolloPersistProvider({ children }: PropsWithChildren) {
  const [client, setClient] = useState<ReturnType<typeof createApolloClient> | null>(() =>
    isUnitTestEnv() ? getOrCreateTestApolloClient() : null,
  )

  useEffect(() => {
    if (isUnitTestEnv()) {
      return () => {}
    }

    let cancelled = false
    const cache = setupSharedApolloCache()

    persistCache({
      cache,
      storage: localStorageAdapter,
      maxSize: MAX_CACHE_SIZE_BYTES,
    })
      .then(() => {
        if (cancelled) {
          return
        }
        const c = createApolloClient(cache)
        setApolloClient(c)
        setClient(c)
      })
      .catch((err) => {
        getLogger().error(err, { tags: { file: 'ApolloPersistProvider', function: 'persistCache' } })
        if (cancelled) {
          return
        }
        const c = createApolloClient(cache)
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
