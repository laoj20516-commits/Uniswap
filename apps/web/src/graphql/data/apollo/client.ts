import { ApolloClient, HttpLink, from, type NormalizedCacheObject } from '@apollo/client'
import type { ApolloCache } from '@apollo/client'
import { config } from 'uniswap/src/config'
import { setupSharedApolloCache } from 'uniswap/src/data/cache'
import { getDatadogApolloLink } from 'utilities/src/logger/datadog/datadogLink'
import { uniswapUrls } from 'uniswap/src/constants/urls'

// GraphQL URL 统一走 config：graphqlUrlOverride（GRAPHQL_URL_OVERRIDE）或 Cloudflare
// 本地开发：BACKEND_BASE_URL 设置后，GraphQL/Statsig/Amplitude 等统一走本地
const API_URL = uniswapUrls.graphQLUrl
const isLocalBackend = /^\/|localhost/i.test(API_URL)

const httpLink = new HttpLink({ uri: API_URL })
export const apolloLink = isLocalBackend
  ? httpLink
  : from([
      getDatadogApolloLink() as unknown as import('@apollo/client').ApolloLink,
      httpLink,
    ])

/** 浏览器使用真实 origin，SSR/非浏览器从环境配置获取（REACT_APP_APP_ORIGIN_OVERRIDE / REACT_APP_FRONTEND_URL） */
function getRequestOrigin(): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin
  }
  return config.requestOriginOverride || uniswapUrls.requestOriginUrl
}

/** 创建使用给定 cache 的 Apollo Client（供 ApolloPersistProvider 在 restore 后调用） */
export function createApolloClient(cache: ApolloCache<NormalizedCacheObject>): ApolloClient<NormalizedCacheObject> {
  // MOB-3883：浏览器不注入 Origin，由运行时自动附带；仅 SSR/无 window 时用配置 Origin 供服务端请求
  const defaultHeaders: Record<string, string> = {
    'Content-Type': 'application/json',
  }
  if (typeof window === 'undefined') {
    defaultHeaders.Origin = getRequestOrigin()
  }

  return new ApolloClient<NormalizedCacheObject>({
    connectToDevTools: true,
    link: apolloLink,
    headers: defaultHeaders,
    cache,
    defaultOptions: {
      watchQuery: {
        fetchPolicy: 'cache-and-network',
      },
    },
  })
}

// 可被 ApolloPersistProvider 在 restore 后替换，保证全站使用同一（持久化）client
let currentClient = createApolloClient(
  setupSharedApolloCache() as unknown as ApolloCache<NormalizedCacheObject>,
)

export function setApolloClient(client: ApolloClient<NormalizedCacheObject>): void {
  currentClient = client
}

/** 导出的 apolloClient 始终指向当前 client（先 fallback，restore 后为持久化 client） */
export const apolloClient = new Proxy({} as ApolloClient<NormalizedCacheObject>, {
  get(_, p: string | symbol) {
    return (currentClient as unknown as Record<string | symbol, unknown>)[p]
  },
})
