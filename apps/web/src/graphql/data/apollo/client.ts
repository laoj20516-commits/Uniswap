import { ApolloClient, HttpLink, from, split, type NormalizedCacheObject } from '@apollo/client'
import type { ApolloCache, ApolloLink } from '@apollo/client'
import { getMainDefinition } from '@apollo/client/utilities'
import { GraphQLWsLink } from '@apollo/client/link/subscriptions'
import { uniswapUrls } from 'uniswap/src/constants/urls'
import { setupSharedApolloCache } from 'uniswap/src/data/cache'
import {
  buildDefaultGraphqlHttpHeaders,
  isLocalOrRelativeGraphqlHttpUrl,
} from 'uniswap/src/data/graphqlHttpHeaders'
import { normalizeGraphqlWsSubscribeError } from 'uniswap/src/data/graphqlWsClientError'
import { getLogger } from 'utilities/src/logger/logger'
import { createGraphqlWsClient, resolveGraphqlSubscriptionWsUrl } from 'uniswap/src/data/links'
import { getDatadogApolloLink } from 'utilities/src/logger/datadog/datadogLink'
import { matchRecoverableWsInterruptionError } from 'graphql/data/isRecoverableWsInterruptionError'
import { createGraphqlE2eApolloLink } from 'graphql/data/apollo/graphqlE2eApolloLink'
import { InterfaceEventNameLocal } from 'uniswap/src/features/telemetry/constants/interface'
import { sendAnalyticsEvent } from 'uniswap/src/features/telemetry/send'
import { isPlaywrightEnv } from 'utilities/src/environment/env'

// GraphQL URL 统一走 config：graphqlUrlOverride（GRAPHQL_URL_OVERRIDE）或 Cloudflare
// 本地开发：BACKEND_BASE_URL 设置后，GraphQL/Statsig/Amplitude 等统一走本地
const API_URL = uniswapUrls.graphQLUrl
const isLocalBackend = isLocalOrRelativeGraphqlHttpUrl(API_URL)

const httpLink = new HttpLink({
  uri: API_URL,
  headers: buildDefaultGraphqlHttpHeaders({ graphqlHttpUrl: API_URL, addSsrOrigin: true }),
})

const baseHttpLinkChain: ApolloLink = isLocalBackend
  ? httpLink
  : from([
      getDatadogApolloLink(),
      httpLink,
    ])

/** Playwright-only: prepend GraphQL E2E emit + x-request-id before Datadog/Http. */
const httpLinkChain: ApolloLink = isPlaywrightEnv()
  ? from([createGraphqlE2eApolloLink(), baseHttpLinkChain])
  : baseHttpLinkChain
const seenRecoverableInterruptionTags = new Set<string>()
export const telemetryDispatchers = { sendAnalyticsEvent }

export function recordRecoverableGraphqlWsInterruptionForTelemetry(
  telemetryTag: string | undefined,
  surface: 'apollo' | 'global_guard' | 'permit_hook' = 'apollo',
): void {
  if (!telemetryTag) {
    return
  }
  const dedupeKey = `${surface}:${telemetryTag}`
  if (seenRecoverableInterruptionTags.has(dedupeKey)) {
    return
  }
  seenRecoverableInterruptionTags.add(dedupeKey)
  telemetryDispatchers.sendAnalyticsEvent(InterfaceEventNameLocal.RecoverableGraphqlWsInterruptionSuppressed, {
    telemetryTag,
    surface,
  })
}

export function resetRecoverableGraphqlWsInterruptionTelemetryDedupeForTests(): void {
  seenRecoverableInterruptionTags.clear()
}

function buildApolloLink(): import('@apollo/client').ApolloLink {
  const wsUrl = resolveGraphqlSubscriptionWsUrl(API_URL)
  if (!wsUrl) {
    return httpLinkChain
  }

  // Same graphql-ws contract as `uniswap/src/data/links` createGraphqlWsClient (lazy + local retries).
  const wsLink = new GraphQLWsLink(
    createGraphqlWsClient(wsUrl, API_URL, {
      onError: (raw: unknown) => {
        const normalized = normalizeGraphqlWsSubscribeError(raw)
        if (normalized.wsCloseCode === 1000 && normalized.kind === 'close') {
          return
        }
        const recoverable = matchRecoverableWsInterruptionError(normalized.message)
        if (recoverable.isRecoverable) {
          recordRecoverableGraphqlWsInterruptionForTelemetry(recoverable.telemetryTag, 'apollo')
          getLogger().debug('apollo/client', 'graphql-ws', 'recoverable interruption', {
            ...normalized,
            telemetryTag: recoverable.telemetryTag,
          })
          return
        }
        getLogger().debug('apollo/client', 'graphql-ws', 'client error', normalized)
      },
    }),
  )

  return split(
    ({ query }) => {
      const def = getMainDefinition(query)
      return def.kind === 'OperationDefinition' && def.operation === 'subscription'
    },
    wsLink,
    httpLinkChain,
  )
}

export const apolloLink = buildApolloLink()

/** 创建使用给定 cache 的 Apollo Client（供 ApolloPersistProvider 在 restore 后调用） */
export function createApolloClient(cache: ApolloCache<NormalizedCacheObject>): ApolloClient<NormalizedCacheObject> {
  // 默认 GraphQL 头挂在 HttpLink（与 `getGraphqlHttpLink` 同源）；MOB-3883：浏览器不注入 Origin，SSR 由 buildDefaultGraphqlHttpHeaders 写入
  return new ApolloClient<NormalizedCacheObject>({
    connectToDevTools: true,
    link: apolloLink,
    cache,
    defaultOptions: {
      watchQuery: {
        fetchPolicy: 'cache-and-network',
      },
    },
  })
}

// 可被 ApolloPersistProvider 在 restore 后替换，保证全站使用同一（持久化）client
let currentClient = createApolloClient(setupSharedApolloCache())

export function setApolloClient(client: ApolloClient<NormalizedCacheObject>): void {
  currentClient = client
}

/** 导出的 apolloClient 始终指向当前 client（先 fallback，restore 后为持久化 client） */
export const apolloClient = new Proxy({} as ApolloClient<NormalizedCacheObject>, {
  get(_target, prop, receiver) {
    return Reflect.get(currentClient, prop, receiver)
  },
})
