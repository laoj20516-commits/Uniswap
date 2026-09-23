import { config } from 'uniswap/src/config'
import { uniswapUrls } from 'uniswap/src/constants/urls'
import { REQUEST_SOURCE, getVersionHeader } from 'uniswap/src/data/constants'
import { stripOriginHeaders } from 'uniswap/src/data/sanitizeRequestHeaders'

/**
 * 占位 API 密钥：与历史 WS 行为一致，**不**发往默认 GraphQL 网关（HTTP / WS 共用判定）。
 */
export const UNISWAP_GRAPHQL_DEMO_API_KEY = 'demo-key' as const

/**
 * 是否应向默认网关发送 `X-API-KEY`（已 trim、非空、且非 {@link UNISWAP_GRAPHQL_DEMO_API_KEY}）。
 * 纯函数，便于单测与调用方复用。
 */
export function isEligibleUniswapGraphqlApiKeyForGateway(apiKey: string | undefined): boolean {
  return normalizeUniswapGraphqlApiKeyForGateway(apiKey) !== undefined
}

/**
 * 返回可写入 `X-API-KEY` 的字符串；不应发送时返回 `undefined`（空串、仅空白、demo 占位）。
 */
export function normalizeUniswapGraphqlApiKeyForGateway(
  apiKey: string | undefined,
): string | undefined {
  const k = (apiKey ?? '').trim()
  if (k.length === 0 || k === UNISWAP_GRAPHQL_DEMO_API_KEY) {
    return undefined
  }
  return k
}

/**
 * 是否与默认 Uniswap GraphQL 网关通信时省略 `X-API-KEY`（本地子图 / 相对路径代理）。
 * 与历史 `getGraphqlHttpLink` 判定一致，并包含 web 使用的「相对 `/v1/graphql`」情形。
 */
export function isLocalOrRelativeGraphqlHttpUrl(graphqlHttpUrl: string): boolean {
  if (graphqlHttpUrl.startsWith('/')) {
    return true
  }
  return (
    graphqlHttpUrl.includes('localhost') ||
    graphqlHttpUrl.includes('127.0.0.1') ||
    graphqlHttpUrl.includes('0.0.0.0')
  )
}

export type BuildDefaultGraphqlHttpHeadersOptions = {
  /** 用于 {@link isLocalOrRelativeGraphqlHttpUrl}，决定是否附带 `X-API-KEY` */
  graphqlHttpUrl: string
  /**
   * 仅 **web** 在 SSR（无 `window`）时应为 `true`：注入 `Origin` 供服务端请求网关。
   * 移动端 / extension 使用 `getGraphqlHttpLink` 时保持默认 `false`（MOB-3883：浏览器由运行时附带 Origin）。
   */
  addSsrOrigin?: boolean
}

/**
 * 默认 GraphQL HTTP 头：`Content-Type`、`x-request-source`、`x-app-version`，以及非本地时的 `X-API-KEY`。
 * 供 `getGraphqlHttpLink` 与 `apps/web` `HttpLink` 共用，避免与包内链接层漂移。
 */
export function buildDefaultGraphqlHttpHeaders(
  options: BuildDefaultGraphqlHttpHeadersOptions,
): Record<string, string> {
  const { graphqlHttpUrl, addSsrOrigin = false } = options
  const skipApiKey = isLocalOrRelativeGraphqlHttpUrl(graphqlHttpUrl)

  const headers: Record<string, string> = stripOriginHeaders({
    'Content-Type': 'application/json',
    'x-request-source': REQUEST_SOURCE,
    'x-app-version': getVersionHeader(),
  })

  if (addSsrOrigin && typeof window === 'undefined') {
    headers.Origin = config.requestOriginOverride || uniswapUrls.requestOriginUrl
  }

  if (!skipApiKey) {
    const key = normalizeUniswapGraphqlApiKeyForGateway(config.uniswapApiKey)
    if (key !== undefined) {
      headers['X-API-KEY'] = key
    }
  }

  return headers
}

/**
 * graphql-ws `connectionParams`（与 HTTP {@link buildDefaultGraphqlHttpHeaders} 对齐的 API key 规则及身份头）。
 * 不含 `Content-Type` / `Origin`。
 *
 * **参数须与 HttpLink 的 URI 一致**（如 `uniswapUrls.graphQLUrl`、相对 `/v1/graphql`），不要用解析后的绝对 `ws:` URL。
 * 否则相对路径 + LAN/端口回退解析出的 WS host 可能不含 `localhost`/`127.0.0.1`，会与 HTTP 的「是否发往默认网关」判定漂移，误带 `X-API-KEY`（托管网关侧易出现 JWT / audience 类错误）。
 *
 * 后端 `websocketServer` 另支持扩展字段 `chain`（`Chain` 枚举字符串）；由调用方在返回值上自行 merge，本函数不写入。
 */
export function buildGraphqlWsConnectionParams(graphqlHttpUrl: string): Record<string, string> {
  const skipApiKey = isLocalOrRelativeGraphqlHttpUrl(graphqlHttpUrl)

  const params: Record<string, string> = stripOriginHeaders({
    'x-request-source': REQUEST_SOURCE,
    'x-app-version': getVersionHeader(),
  })

  if (!skipApiKey) {
    const key = normalizeUniswapGraphqlApiKeyForGateway(config.uniswapApiKey)
    if (key !== undefined) {
      params['X-API-KEY'] = key
    }
  }

  return params
}
