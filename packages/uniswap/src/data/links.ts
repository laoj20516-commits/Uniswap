import { ApolloLink, createHttpLink, split } from '@apollo/client'
import { GraphQLWsLink } from '@apollo/client/link/subscriptions'
import { onError } from '@apollo/client/link/error'
import { RestLink } from 'apollo-link-rest'
import { getMainDefinition } from '@apollo/client/utilities'
import { createClient } from 'graphql-ws'
import { config } from 'uniswap/src/config'
import { uniswapUrls } from 'uniswap/src/constants/urls'
import { REQUEST_SOURCE, getVersionHeader } from 'uniswap/src/data/constants'
import { stripOriginHeaders } from 'uniswap/src/data/sanitizeRequestHeaders'
import { logger } from 'utilities/src/logger/logger'
import { isMobileApp } from 'utilities/src/platform'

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
      const wsUrl = getWebSocketUrl(endpoint.url)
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
      logger.debug(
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
 * 将 HTTP URL 转换为 WebSocket URL
 * Graph Node 的 WebSocket 端点与 HTTP 端点使用相同的路径
 */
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

function getWebSocketUrl(httpUrl: string): string {
  const url = new URL(httpUrl)
  // 将协议从 http/https 转换为 ws/wss
  const wsProtocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
  const wsUrl = `${wsProtocol}//${url.host}${url.pathname}`

  // 记录 WebSocket URL（仅用于调试）
  if (wsUrl.includes('localhost') || wsUrl.includes('127.0.0.1')) {
    logger.debug('data/links', 'getWebSocketUrl', `Local subgraph WebSocket URL: ${wsUrl}`)
  }

  return wsUrl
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

  const isLocalSubgraph = wsUrl.includes('localhost') ||
                          wsUrl.includes('127.0.0.1') ||
                          wsUrl.includes('0.0.0.0')

  const connectionParams: Record<string, string> = stripOriginHeaders({
    'x-request-source': REQUEST_SOURCE,
    'x-app-version': getVersionHeader(),
  })
  if (!isLocalSubgraph && config.uniswapApiKey && config.uniswapApiKey !== 'demo-key' && config.uniswapApiKey.trim() !== '') {
    connectionParams['X-API-KEY'] = config.uniswapApiKey
  }

  const wsClient = createClient({
    url: wsUrl,
    connectionParams,
    lazy: true,
    retryAttempts: isLocalSubgraph ? 10 : 5,
    retryWait: async (retries) => {
      const delay = Math.min(1000 * Math.pow(2, retries), 16000)
      await new Promise((r) => setTimeout(r, delay))
    },
    webSocketImpl: typeof WebSocket !== 'undefined' ? WebSocket : undefined,
    on: {
      connected: () => {
        logger.debug('data/links', 'createWebSocketLink', `WebSocket connected (${isLocalSubgraph ? 'local' : 'remote'})`)
      },
      closed: (event: unknown) => {
        const ev = event as { code?: number; reason?: string }
        if (ev?.code !== 1000) {
          logger.debug('data/links', 'createWebSocketLink', `WebSocket closed: ${ev?.code} ${ev?.reason}`)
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
  // 检测是否为本地子图
  const isLocalSubgraph = uniswapUrls.graphQLUrl.includes('localhost') ||
                          uniswapUrls.graphQLUrl.includes('127.0.0.1') ||
                          uniswapUrls.graphQLUrl.includes('0.0.0.0')

  const headers: Record<string, string> = stripOriginHeaders({
    'Content-Type': 'application/json',
    'x-request-source': REQUEST_SOURCE,
    'x-app-version': getVersionHeader(),
  })

  if (!isLocalSubgraph) {
    headers['X-API-KEY'] = config.uniswapApiKey
  }

  const httpLink = createHttpLink({
    uri: uniswapUrls.graphQLUrl,
    headers,
  })

  // 支持 WebSocket 的环境（含 Web 和移动端，后端已支持 mobile origin）
  if (typeof WebSocket !== 'undefined') {
    try {
      const wsUrl = getWebSocketUrl(uniswapUrls.graphQLUrl)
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
      logger.debug(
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
            logger.error(`GraphQL ${operationName} error: ${message}`, {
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
        () => logger.error(networkError, { tags: { file: 'data/links', function: 'getErrorLink' } }),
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
