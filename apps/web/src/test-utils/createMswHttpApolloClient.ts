import { ApolloClient, HttpLink, InMemoryCache, type NormalizedCacheObject } from '@apollo/client'
import { buildDefaultGraphqlHttpHeaders } from 'uniswap/src/data/graphqlHttpHeaders'
import { resolveAbsoluteGraphqlHttpUrl } from 'test-utils/msw/resolveAbsoluteGraphqlHttpUrl'

/**
 * Apollo client used with MSW: **HTTP only** (no GraphQL-WS), so Jest 不会拉起订阅 WebSocket。
 * 请求由 `currencyListGraphqlMswHandlers` 或 `JEST_MS_GRAPHQL_PASSTHROUGH` 真实后端处理。
 */
export function createMswHttpApolloClient(): ApolloClient<NormalizedCacheObject> {
  const uri = resolveAbsoluteGraphqlHttpUrl()
  return new ApolloClient<NormalizedCacheObject>({
    cache: new InMemoryCache(),
    link: new HttpLink({
      uri,
      headers: buildDefaultGraphqlHttpHeaders({ graphqlHttpUrl: uri, addSsrOrigin: false }),
    }),
    defaultOptions: {
      watchQuery: { errorPolicy: 'all', fetchPolicy: 'network-only' },
      query: { errorPolicy: 'all', fetchPolicy: 'network-only' },
    },
  })
}
