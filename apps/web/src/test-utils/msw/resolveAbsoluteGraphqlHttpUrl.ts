import { uniswapUrls } from 'uniswap/src/constants/urls'

/**
 * Apollo `HttpLink` 与 MSW 判定共用：把 `uniswapUrls.graphQLUrl`（可能为相对路径）解析成请求绝对 URL。
 */
export function resolveAbsoluteGraphqlHttpUrl(): string {
  const gql = uniswapUrls.graphQLUrl
  if (gql.startsWith('http://') || gql.startsWith('https://')) {
    return gql
  }
  const origin =
    typeof window !== 'undefined' && window.location?.origin ? window.location.origin : 'http://localhost'
  const path = gql.startsWith('/') ? gql : `/${gql}`
  return new URL(path, origin).href
}
