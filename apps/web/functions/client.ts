import { ApolloClient, InMemoryCache } from '@apollo/client'

/** 本地开发默认连本地后端；生产请在 Cloudflare 控制台或 .dev.vars 设置 GRAPHQL_URL_OVERRIDE */
const DEFAULT_GRAPHQL = 'http://localhost:4000/v1/graphql'

/** 从 env（.dev.vars 或 Cloudflare 控制台）或 process.env 解析 GraphQL 端点 */
function getGraphQLEndpoint(env?: Record<string, unknown>): string {
  const fromEnv = env &&
    (env.GRAPHQL_URL_OVERRIDE ?? env.REACT_APP_AWS_API_ENDPOINT ?? env.REACT_APP_UNISWAP_BASE_API_URL)
  if (typeof fromEnv === 'string') return fromEnv
  try {
    if (typeof process !== 'undefined' && process.env) {
      const v =
        process.env.GRAPHQL_URL_OVERRIDE ||
        process.env.REACT_APP_AWS_API_ENDPOINT ||
        process.env.REACT_APP_UNISWAP_BASE_API_URL
      if (v) return v
    }
  } catch {
    /* process 未定义时忽略 */
  }
  return DEFAULT_GRAPHQL
}

/**
 * Create Apollo Client with optional origin and env (from PagesFunction context)
 */
export function createApolloClient(origin?: string, env?: Record<string, unknown>) {
  return new ApolloClient({
    connectToDevTools: false,
    uri: getGraphQLEndpoint(env),
    headers: {
      'Content-Type': 'application/json',
      ...(origin && { Origin: origin }),
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/114.0.5735.110 Safari/537.36',
    },
    cache: new InMemoryCache(),
    defaultOptions: {
      watchQuery: {
        fetchPolicy: 'cache-first',
      },
    },
  })
}

