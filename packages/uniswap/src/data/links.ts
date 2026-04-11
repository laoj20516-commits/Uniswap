import { ApolloLink, createHttpLink, split } from '@apollo/client'
import { GraphQLWsLink } from '@apollo/client/link/subscriptions'
import { onError } from '@apollo/client/link/error'
import { RestLink } from 'apollo-link-rest'
import { getMainDefinition } from '@apollo/client/utilities'
import { createClient } from 'graphql-ws'
import { config } from 'uniswap/src/config'
import { uniswapUrls } from 'uniswap/src/constants/urls'
import { REQUEST_SOURCE, getVersionHeader } from 'uniswap/src/data/constants'
import { buildDefaultGraphqlHttpHeaders, buildGraphqlWsConnectionParams, isLocalOrRelativeGraphqlHttpUrl } from 'uniswap/src/data/graphqlHttpHeaders'
import { stripOriginHeaders } from 'uniswap/src/data/sanitizeRequestHeaders'
import { getLogger } from 'utilities/src/logger/logger'
import { isMobileApp } from 'utilities/src/platform'

/**
 * 将 GraphQL HTTP(S) 地址转为 graphql-ws 的 WebSocket URL。
 * 与 `apps/web/src/graphql/data/apollo/client.ts` 中订阅链路语义对齐，供 web 与 `getGraphqlHttpLink` / `getCustomGraphqlHttpLink` 共用。
 *
 * - 绝对 `https:` / `http:`：协议替换为 `wss:` / `ws:`（不依赖 `window`，RN 也可用）。
 * - 相对路径：需 `window`（本地 CRA + `/v1/graphql`）或 `BACKEND_BASE_URL` / `REACT_APP_BACKEND_PORT` 回退。
 * - Jest：返回 `undefined`，仅走 HTTP。
 */
export function resolveGraphqlSubscriptionWsUrl(graphqlHttpUrl: string): string | undefined {
  if (typeof process !== 'undefined' && process.env.JEST_WORKER_ID) {
    return undefined
  }

  if (/^https:\/\//i.test(graphqlHttpUrl)) {
    return graphqlHttpUrl.replace(/^https/i, 'wss')
  }
  if (/^http:\/\//i.test(graphqlHttpUrl)) {
    return graphqlHttpUrl.replace(/^http/i, 'ws')
  }

  if (typeof window === 'undefined') {
    return undefined
  }

  const isLoopbackHost =
    window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'

  if (graphqlHttpUrl.startsWith('/') && isLoopbackHost) {
    const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
    const wsUrl = `${wsProto}//${window.location.host}${graphqlHttpUrl}`
    if (wsUrl.includes('localhost') || wsUrl.includes('127.0.0.1')) {
      getLogger().debug('data/links', 'resolveGraphqlSubscriptionWsUrl', `Local subgraph WebSocket URL: ${wsUrl}`)
    }
    return wsUrl
  }

  const backendBase =
    (typeof process !== 'undefined' &&
      (process.env.REACT_APP_BACKEND_BASE_URL || process.env.BACKEND_BASE_URL)) ||
    ''

  if (backendBase) {
    try {
      const u = new URL(backendBase)
      const wsProto = u.protocol === 'https:' ? 'wss:' : 'ws:'
      return `${wsProto}//${u.host}/v1/graphql`
    } catch {
      /* continue */
    }
  }

  if (graphqlHttpUrl.startsWith('/')) {
    const port = (typeof process !== 'undefined' && process.env.REACT_APP_BACKEND_PORT) || '4000'
    const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
    return `${wsProto}//${window.location.hostname}:${port}${graphqlHttpUrl}`
  }

  return undefined
}

// Handles fetching data from REST APIs
// Responses will be stored in graphql cache
export const getRestLink = (): ApolloLink => {
  const restUri = uniswapUrls.apiBaseUrl

  return new RestLink({
    uri: restUri,
    headers: stripOriginHeaders({
      'Content-Type': 'application/json',
      'X-API-KEY': config.uniswapApiKey,
      'x-request-source': REQUEST_SOURCE,
      'x-app-version': getVersionHeader(),
    }),
  }) as unknown as ApolloLink
}

export interface CustomEndpoint {
  url: string
  key: string
}

/**
 * 创建自定义 GraphQL 链接，支持查询/变更（HTTP）和订阅（WebSocket）
 */
export const getCustomGraphqlHttpLink = (endpoint: CustomEndpoint): ApolloLink => {
  const httpLink = createHttpLink({
    uri: endpoint.url,
    headers: stripOriginHeaders({
      'Content-Type': 'application/json',
      'X-API-KEY': endpoint.key,
      'x-request-source': REQUEST_SOURCE,
      'x-app-version': getVersionHeader(),
    }),
  })

  // 支持 WebSocket 的环境（含 Web 和移动端，后端已支持 mobile origin）
  if (typeof WebSocket !== 'undefined') {
    try {
      const wsUrl = resolveGraphqlSubscriptionWsUrl(endpoint.url)
      if (!wsUrl) {
        return httpLink
      }
      const wsLink = createWebSocketLink(wsUrl)

      // 如果 WebSocket 链接创建失败（例如缺少 API 密钥），直接返回 HTTP 链接
      if (!wsLink) {
        return httpLink
      }

      // 使用 split link 来区分查询/变更和订阅
      return split(
        ({ query }) => {
          const definition = getMainDefinition(query)
          return definition.kind === 'OperationDefinition' && definition.operation === 'subscription'
        },
        wsLink, // 如果是订阅，使用 WebSocket 链接
        httpLink // 否则使用 HTTP 链接
      )
    } catch (error: unknown) {
      // 如果 WebSocket 创建失败，回退到仅使用 HTTP 链接
      const errorMessage = error instanceof Error ? error.message : String(error)
      getLogger().debug(
        'data/links',
        'getCustomGraphqlHttpLink',
        `WebSocket not available, using HTTP only: ${errorMessage}`
      )
    }
  }

  // 默认返回 HTTP 链接
  return httpLink
}

/**
 * MOB-3883：在请求进入 GraphQL HTTP/WS 终结 link 之前，移除 `operation` 上下文中误设的 `Origin`/`origin`
 *（例如其它 link 或默认 client headers 注入），避免覆盖浏览器/原生真实来源。
 */
export function createStripOriginHeaderApolloLink(): ApolloLink {
  return new ApolloLink((operation, forward) => {
    const ctx = operation.getContext()
    const h = ctx.headers as Record<string, string> | undefined
    if (h && typeof h === 'object') {
      operation.setContext({
        ...ctx,
        headers: stripOriginHeaders(h),
      })
    }
    return forward(operation)
  })
}

/**
 * 创建 WebSocket 链接用于 GraphQL Subscriptions（graphql-ws 协议）
 * 支持 Web 和移动端，与后端 websocketServer 使用相同协议
 */
function createWebSocketLink(wsUrl: string): ApolloLink | null {
  // 在无 WebSocket 环境（如 SSR）返回 null
  if (typeof WebSocket === 'undefined') {
    return null
  }

  const isLocalSubgraph = isLocalOrRelativeGraphqlHttpUrl(wsUrl)

  const wsClient = createClient({
    url: wsUrl,
    connectionParams: () => buildGraphqlWsConnectionParams(wsUrl),
    lazy: true,
    retryAttempts: isLocalSubgraph ? 10 : 5,
    retryWait: async (retries) => {
      const delay = Math.min(1000 * Math.pow(2, retries), 16000)
      await new Promise((r) => setTimeout(r, delay))
    },
    webSocketImpl: typeof WebSocket !== 'undefined' ? WebSocket : undefined,
    on: {
      connected: () => {
        getLogger().debug('data/links', 'createWebSocketLink', `WebSocket connected (${isLocalSubgraph ? 'local' : 'remote'})`)
      },
      closed: (event: unknown) => {
        const ev = event as { code?: number; reason?: string }
        if (ev?.code !== 1000) {
          getLogger().debug('data/links', 'createWebSocketLink', `WebSocket closed: ${ev?.code} ${ev?.reason}`)
        }
      },
    },
  })

  return new GraphQLWsLink(wsClient)
}

/**
 * 创建 GraphQL 链接，支持查询/变更（HTTP）和订阅（WebSocket）
 */
export const getGraphqlHttpLink = (): ApolloLink => {
  const headers = buildDefaultGraphqlHttpHeaders({ graphqlHttpUrl: uniswapUrls.graphQLUrl })

  const httpLink = createHttpLink({
    uri: uniswapUrls.graphQLUrl,
    headers,
  })

  // 支持 WebSocket 的环境（含 Web 和移动端，后端已支持 mobile origin）
  if (typeof WebSocket !== 'undefined') {
    try {
      const wsUrl = resolveGraphqlSubscriptionWsUrl(uniswapUrls.graphQLUrl)
      if (!wsUrl) {
        return httpLink
      }
      const wsLink = createWebSocketLink(wsUrl)

      // 如果 WebSocket 链接创建失败（例如缺少 API 密钥），直接返回 HTTP 链接
      if (!wsLink) {
        return httpLink
      }

      // 使用 split link 来区分查询/变更和订阅
      return split(
        ({ query }) => {
          const definition = getMainDefinition(query)
          return definition.kind === 'OperationDefinition' && definition.operation === 'subscription'
        },
        wsLink, // 如果是订阅，使用 WebSocket 链接
        httpLink // 否则使用 HTTP 链接
      )
    } catch (error: unknown) {
      // 如果 WebSocket 创建失败，回退到仅使用 HTTP 链接
      getLogger().debug(
        'data/links',
        'getGraphqlHttpLink',
        `WebSocket not available, using HTTP only: ${
          error instanceof Error ? error.message : String(error)
        }`
      )
    }
  }

  // 默认返回 HTTP 链接
  return httpLink
}

// Samples error reports to reduce load on backend
// Recurring errors that we must fix should have enough occurrences that we detect them still
const APOLLO_GRAPHQL_ERROR_SAMPLING_RATE = 0.1
const APOLLO_NETWORK_ERROR_SAMPLING_RATE = 0.01
const APOLLO_PERFORMANCE_SAMPLING_RATE = 0.01

export function sample(cb: () => void, rate: number): void {
  if (Math.random() < rate) {
    cb()
  }
}

export function getErrorLink(
  graphqlErrorSamplingRate = APOLLO_GRAPHQL_ERROR_SAMPLING_RATE,
  networkErrorSamplingRate = APOLLO_NETWORK_ERROR_SAMPLING_RATE,
): ApolloLink {
  // Log any GraphQL errors or network error that occurred
  const errorLink = onError(({ graphQLErrors, networkError, operation }) => {
    if (graphQLErrors) {
      const operationName = operation.operationName
      const operationVariables = JSON.stringify(operation.variables)
      graphQLErrors.forEach(({ message, locations, path }) => {
        sample(
          () =>
            getLogger().error(`GraphQL ${operationName} error: ${message}`, {
              tags: {
                file: 'data/links',
                function: 'getErrorLink',
              },
              extra: { message, locations, path, operationName, operationVariables },
            }),
          graphqlErrorSamplingRate,
        )
      })
    }
    // We use DataDog to catch network errors on Mobile
    if (networkError && !isMobileApp) {
      sample(
        () => getLogger().error(networkError, { tags: { file: 'data/links', function: 'getErrorLink' } }),
        networkErrorSamplingRate,
      )
    }
  })

  return errorLink
}

export function getPerformanceLink(
  sendAnalyticsEvent: (args: Record<string, string>) => void,
  samplingRate = APOLLO_PERFORMANCE_SAMPLING_RATE,
): ApolloLink {
  return new ApolloLink((operation, forward) => {
    const startTime = Date.now()

    return forward(operation).map((data) => {
      const duration = (Date.now() - startTime).toString()
      const dataSize = JSON.stringify(data).length.toString()

      sample(
        () =>
          sendAnalyticsEvent({
            dataSize,
            duration,
            operationName: operation.operationName,
          }),
        samplingRate,
      )

      return data
    })
  })
}
