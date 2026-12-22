import { ApolloLink, createHttpLink, split } from '@apollo/client'
import { onError } from '@apollo/client/link/error'
import { GraphQLWsLink } from '@apollo/client/link/subscriptions'
import { getMainDefinition } from '@apollo/client/utilities'
import { RestLink } from 'apollo-link-rest'
import { createClient } from 'graphql-ws'
import { config } from 'uniswap/src/config'
import { uniswapUrls } from 'uniswap/src/constants/urls'
import type { UniswapRestLink } from 'uniswap/src/data/apolloLinkRestContract'
import { REQUEST_SOURCE, getVersionHeader } from 'uniswap/src/data/constants'
import {
  buildDefaultGraphqlHttpHeaders,
  buildGraphqlWsConnectionParams,
  isLocalOrRelativeGraphqlHttpUrl,
} from 'uniswap/src/data/graphqlHttpHeaders'
import {
  getBackendBaseUrlForGraphqlSubscriptionWs,
  getBackendPortForGraphqlSubscriptionWs,
} from 'uniswap/src/data/graphqlSubscriptionWsEnv'
import { normalizeGraphqlWsSubscribeError } from 'uniswap/src/data/graphqlWsClientError'
import { stripOriginHeaders } from 'uniswap/src/data/sanitizeRequestHeaders'
import { getGraphqlHttpMountPath } from 'uniswap/src/utils/graphqlHttpPath'
import { isLoopbackHttpOrigin } from 'uniswap/src/utils/isLoopbackHttpOrigin'
import { getLogger } from 'utilities/src/logger/logger'
import { isMobileApp } from 'utilities/src/platform'

/**
 * 将 GraphQL HTTP(S) 地址转为 graphql-ws 的 WebSocket URL（**不含** Jest 短路）。
 * 单测应覆盖本函数以保证协议/相对路径/回退逻辑与生产一致；运行时代码请用 {@link resolveGraphqlSubscriptionWsUrl}。
 *
 * - 绝对 `https:` / `http:`：协议替换为 `wss:` / `ws:`（不依赖 `window`，RN 也可用）。
 * - 相对路径：需 `window`（本地 CRA + `getGraphqlHttpMountPath()`）或 `BACKEND_BASE_URL` / `REACT_APP_BACKEND_PORT` 回退。
 */
export function computeGraphqlSubscriptionWsUrl(graphqlHttpUrl: string): string | undefined {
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
  const backendBase = getBackendBaseUrlForGraphqlSubscriptionWs()
  // A loopback backend base (e.g. http://127.0.0.1:4000) is the *visitor's* machine on remote pages
  // (Tailscale Funnel, LAN IP); the dev server forwards same-origin `/v1/graphql` upgrades instead.
  const loopbackBackendOnRemotePage =
    !isLoopbackHost && backendBase !== '' && isLoopbackHttpOrigin(backendBase)

  if (graphqlHttpUrl.startsWith('/') && (isLoopbackHost || loopbackBackendOnRemotePage)) {
    const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
    const wsUrl = `${wsProto}//${window.location.host}${graphqlHttpUrl}`
    if (wsUrl.includes('localhost') || wsUrl.includes('127.0.0.1')) {
      getLogger().debug(
        'data/links',
        'resolveGraphqlSubscriptionWsUrl',
        `Local subgraph WebSocket URL: ${wsUrl}`,
      )
    }
    return wsUrl
  }

  if (backendBase) {
    try {
      const u = new URL(backendBase)
      const wsProto = u.protocol === 'https:' ? 'wss:' : 'ws:'
      return `${wsProto}//${u.host}${getGraphqlHttpMountPath()}`
    } catch {
      /* continue */
    }
  }

  if (graphqlHttpUrl.startsWith('/')) {
    const port = getBackendPortForGraphqlSubscriptionWs()
    const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
    return `${wsProto}//${window.location.hostname}:${port}${graphqlHttpUrl}`
  }

  return undefined
}

/**
 * 将 GraphQL HTTP(S) 地址转为 graphql-ws 的 WebSocket URL。
 * 与 `apps/web/src/graphql/data/apollo/client.ts` 中订阅链路语义对齐，供 web 与 `getGraphqlHttpLink` / `getCustomGraphqlHttpLink` 共用。
 *
 * - Jest worker 内返回 `undefined`，避免单测拉起真实 WebSocket；逻辑覆盖见 {@link computeGraphqlSubscriptionWsUrl}。
 */
export function resolveGraphqlSubscriptionWsUrl(graphqlHttpUrl: string): string | undefined {
  if (typeof process !== 'undefined' && process.env.JEST_WORKER_ID) {
    return undefined
  }
  return computeGraphqlSubscriptionWsUrl(graphqlHttpUrl)
}

/**
 * Handles fetching data from REST APIs (`@rest` fields); responses are written into the Apollo cache.
 *
 * Production contract (apollo-link-rest + Apollo Client 3):
 * {@link RestLink} **extends** {@link ApolloLink} from `@apollo/client/core` (same class re-exported by
 * `@apollo/client`). Return the official instance and put it in {@link ApolloLink.from} / `link` arrays —
 * do not wrap `request` or cast through `unknown`.
 *
 * Return type {@link UniswapRestLink} is a compile-time guard that RestLink remains an ApolloLink
 * ({@link apolloLinkRestContract.ts}).
 *
 * @see https://github.com/apollographql/apollo-link-rest#setup
 */
export function getRestLink(): UniswapRestLink {
  return new RestLink({
    uri: uniswapUrls.apiBaseUrl,
    headers: stripOriginHeaders({
      'Content-Type': 'application/json',
      'X-API-KEY': config.uniswapApiKey,
      'x-request-source': REQUEST_SOURCE,
      'x-app-version': getVersionHeader(),
    }),
  })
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
      const wsLink = createWebSocketLink(wsUrl, endpoint.url)

      // 如果 WebSocket 链接创建失败（例如缺少 API 密钥），直接返回 HTTP 链接
      if (!wsLink) {
        return httpLink
      }

      // 使用 split link 来区分查询/变更和订阅
      return split(
        ({ query }) => {
          const definition = getMainDefinition(query)
          return (
            definition.kind === 'OperationDefinition' && definition.operation === 'subscription'
          )
        },
        wsLink, // 如果是订阅，使用 WebSocket 链接
        httpLink, // 否则使用 HTTP 链接
      )
    } catch (error: unknown) {
      // 如果 WebSocket 创建失败，回退到仅使用 HTTP 链接
      const errorMessage = error instanceof Error ? error.message : String(error)
      getLogger().debug(
        'data/links',
        'getCustomGraphqlHttpLink',
        `WebSocket not available, using HTTP only: ${errorMessage}`,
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
 *
 * @param graphqlHttpUrlForGatewayRules 与 HttpLink URI 相同，用于是否附带 `X-API-KEY` 及本地重试策略；缺省时回退为 `wsUrl`（兼容旧调用）
 */
function createWebSocketLink(
  wsUrl: string,
  graphqlHttpUrlForGatewayRules?: string,
): ApolloLink | null {
  // 在无 WebSocket 环境（如 SSR）返回 null
  if (typeof WebSocket === 'undefined') {
    return null
  }

  const gatewayRulesUrl = graphqlHttpUrlForGatewayRules ?? wsUrl
  const wsClient = createGraphqlWsClient(wsUrl, gatewayRulesUrl)

  return new GraphQLWsLink(wsClient)
}

/**
 * Official graphql-ws client for Uniswap subscriptions (web Apollo + shared `getGraphqlHttpLink`).
 * Local backends get more retries; `lazy: true` avoids opening a socket until a subscription starts
 * (prevents CRA HMR / StrictMode from racing an eager connect → setupProxy ECONNRESET on GET upgrade).
 */
export function resolveGraphqlWsRetryAttempts(graphqlHttpUrlForGatewayRules: string): number {
  return isLocalOrRelativeGraphqlHttpUrl(graphqlHttpUrlForGatewayRules) ? 10 : 5
}

export function createGraphqlWsClient(
  wsUrl: string,
  graphqlHttpUrlForGatewayRules?: string,
  hooks?: {
    onError?: (raw: unknown) => void
    onConnected?: () => void
    onClosed?: (event: unknown) => void
  },
): ReturnType<typeof createClient> {
  const gatewayRulesUrl = graphqlHttpUrlForGatewayRules ?? wsUrl
  const isLocalSubgraph = isLocalOrRelativeGraphqlHttpUrl(gatewayRulesUrl)

  return createClient({
    url: wsUrl,
    connectionParams: () => buildGraphqlWsConnectionParams(gatewayRulesUrl),
    lazy: true,
    shouldRetry: () => true,
    retryAttempts: resolveGraphqlWsRetryAttempts(gatewayRulesUrl),
    retryWait: async (retries) => {
      const delay = Math.min(1000 * Math.pow(2, retries), 16000)
      await new Promise((r) => setTimeout(r, delay))
    },
    webSocketImpl: typeof WebSocket !== 'undefined' ? WebSocket : undefined,
    on: {
      connected: () => {
        hooks?.onConnected?.()
        getLogger().debug(
          'data/links',
          'createGraphqlWsClient',
          `WebSocket connected (${isLocalSubgraph ? 'local' : 'remote'})`,
        )
      },
      closed: (event: unknown) => {
        hooks?.onClosed?.(event)
        const ev = event as { code?: number; reason?: string }
        if (ev?.code !== 1000) {
          getLogger().debug(
            'data/links',
            'createGraphqlWsClient',
            `WebSocket closed: ${ev?.code} ${ev?.reason}`,
          )
        }
      },
      /** graphql-ws 可能传入 CloseEvent / ErrorEvent（`JSON.stringify` 为空对象）；统一为可观测结构 */
      error: (raw: unknown) => {
        if (hooks?.onError) {
          hooks.onError(raw)
          return
        }
        const normalized = normalizeGraphqlWsSubscribeError(raw)
        if (normalized.wsCloseCode === 1000 && normalized.kind === 'close') {
          return
        }
        getLogger().debug(
          'data/links',
          'createGraphqlWsClient',
          'graphql-ws client error',
          normalized,
        )
      },
    },
  })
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
      const wsLink = createWebSocketLink(wsUrl, uniswapUrls.graphQLUrl)

      // 如果 WebSocket 链接创建失败（例如缺少 API 密钥），直接返回 HTTP 链接
      if (!wsLink) {
        return httpLink
      }

      // 使用 split link 来区分查询/变更和订阅
      return split(
        ({ query }) => {
          const definition = getMainDefinition(query)
          return (
            definition.kind === 'OperationDefinition' && definition.operation === 'subscription'
          )
        },
        wsLink, // 如果是订阅，使用 WebSocket 链接
        httpLink, // 否则使用 HTTP 链接
      )
    } catch (error: unknown) {
      // 如果 WebSocket 创建失败，回退到仅使用 HTTP 链接
      getLogger().debug(
        'data/links',
        'getGraphqlHttpLink',
        `WebSocket not available, using HTTP only: ${
          error instanceof Error ? error.message : String(error)
        }`,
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
        () =>
          getLogger().error(networkError, {
            tags: { file: 'data/links', function: 'getErrorLink' },
          }),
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
