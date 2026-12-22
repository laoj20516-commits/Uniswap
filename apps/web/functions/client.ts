import { ApolloClient, HttpLink, InMemoryCache, type NormalizedCacheObject } from '@apollo/client'
import { buildDefaultGraphqlHttpHeaders, isLocalOrRelativeGraphqlHttpUrl } from 'uniswap/src/data/graphqlHttpHeaders'
import { resolveGraphQLHttpUrl } from './utils/resolveGraphQLHttpUrl'

const clientsByResolvedUri = new Map<string, ApolloClient<NormalizedCacheObject>>()

/**
 * Worker 内 Apollo Client：GraphQL 地址与 {@link resolveGraphQLHttpUrl} / 诊断接口完全一致（含 `GRAPHQL_URL_OVERRIDE`）。
 * 按解析后的 URI 缓存实例，避免同冷启动重复建链。
 *
 * @param origin 页面请求的 origin（`getToken` / `getPool` 可从 `new URL(url).origin` 传入）；相对路径 env 时必须提供。
 */
export function getFunctionsApolloClient(origin?: string): ApolloClient<NormalizedCacheObject> {
  const uri = resolveGraphQLHttpUrl(origin)
  if (!uri) {
    throw new Error(
      'Cannot resolve GraphQL URL: set GRAPHQL_URL_OVERRIDE or an absolute REACT_APP_GRAPHQL_URL, or pass `origin` when using a relative GraphQL path.',
    )
  }

  let client = clientsByResolvedUri.get(uri)
  if (!client) {
    const addSsrOrigin = !isLocalOrRelativeGraphqlHttpUrl(uri)
    client = new ApolloClient<NormalizedCacheObject>({
      connectToDevTools: false,
      link: new HttpLink({
        uri,
        headers: buildDefaultGraphqlHttpHeaders({
          graphqlHttpUrl: uri,
          addSsrOrigin,
        }),
      }),
      cache: new InMemoryCache(),
      defaultOptions: {
        watchQuery: {
          fetchPolicy: 'cache-first',
        },
      },
    })
    clientsByResolvedUri.set(uri, client)
  }
  return client
}
