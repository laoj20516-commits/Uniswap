import { StreamResponse, Transport, UnaryResponse } from '@connectrpc/connect'
import { ConnectTransportOptions, createConnectTransport } from '@connectrpc/connect-web'
import { uniswapUrls } from 'uniswap/src/constants/urls'
import { BASE_UNISWAP_HEADERS } from 'uniswap/src/data/apiClients/createApiClient'
import { isMobileApp } from 'utilities/src/platform'

/**
 * 获取 ConnectRPC baseUrl
 * 在开发环境下，使用完整的本地 URL http://localhost:3000/v2，通过 setupProxy.js 代理到 http://localhost:4000
 * 生产环境使用完整的 Cloudflare Gateway URL
 * 注意：实际的端点过滤在 setupProxy.js 中通过精确路径匹配实现
 *
 * 为什么使用完整 URL 而不是相对路径？
 * ConnectRPC 的 createConnectTransport 在处理相对路径 baseUrl 时可能存在问题，
 * 使用完整 URL 可以确保路径拼接正确。
 */
function getConnectRpcBaseUrl(): string {
  // ConnectRPC 生成的服务路径格式：/{package}.{version}.{Service}/{Method}
  // 例如：/pools.v1.PoolsService/ListPositions
  // 但是我们的后端路由需要 /v2 前缀：/v2/pools.v1.PoolsService/ListPositions
  // 所以 baseUrl 需要包含 /v2 前缀
  if (typeof window !== 'undefined' && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')) {
    const port = window.location.port || '3000'
    // 开发环境：baseUrl 包含 /v2，通过 setupProxy.js 代理到后端
    // 最终路径：http://localhost:3000/v2 + /pools.v1.PoolsService/ListPositions
    return `http://localhost:${port}/v2`
  }
  // 生产环境：使用完整的 Cloudflare Gateway URL（包含 /v2）
  // uniswapUrls.apiBaseUrlV2 已经包含 /v2
  // 最终路径：https://interface.gateway.uniswap.org/v2 + /pools.v1.PoolsService/ListPositions
  return uniswapUrls.apiBaseUrlV2
}

export function createConnectTransportWithDefaults(
  options: Partial<ConnectTransportOptions> = {},
): Transport {
  const baseUrl = getConnectRpcBaseUrl()

  // 开发环境调试：输出 baseUrl 配置
  if (typeof window !== 'undefined' && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')) {
    console.log('[ConnectRPC] baseUrl configured:', baseUrl)
  }

  // 开发环境调试：输出完整的 transport 配置
  if (typeof window !== 'undefined' && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')) {
    console.log('[ConnectRPC] createConnectTransport config:', {
      baseUrl,
      useHttpGet: options.useHttpGet,
      fullConfig: { baseUrl, ...options },
    })
  }

  return createConnectTransport({
    baseUrl,
    // Mobile app needs to manually set headers
    //
    // 为什么需要设置 headers？
    //
    // 1. 浏览器环境 vs 移动应用环境：
    //    - 浏览器：浏览器会自动添加一些标准 headers（如 User-Agent、Referer、Origin 等）
    //    - 移动应用：没有浏览器环境，需要手动设置所有必要的 headers
    //
    // 2. ConnectRPC 的特殊性：
    //    - ConnectRPC 是一个跨平台的 RPC 框架，需要显式配置 headers
    //    - 在浏览器中，ConnectRPC 可以依赖浏览器的默认行为
    //    - 在移动应用中，必须通过拦截器（interceptor）手动设置 headers
    //
    // 3. 后端 API 的要求：
    //    - 后端需要识别请求来源（x-request-source）来区分 web、iOS、Android
    //    - 后端需要知道应用版本（x-app-version）用于日志、调试和兼容性检查
    //    - 后端需要 Origin header 来验证请求来源（CORS 和安全检查）
    //
    // 4. BASE_UNISWAP_HEADERS 包含的 headers：
    //    - x-request-source: 标识请求来源（'uniswap-web', 'uniswap-ios', 'uniswap-android'）
    //    - x-app-version: 应用版本号（用于跟踪、调试和兼容性检查）
    //    - Origin: API 源 URL（仅在移动端设置，用于 CORS 验证）
    interceptors: isMobileApp
      ? [
          (next) =>
            (request): Promise<UnaryResponse | StreamResponse> => {
              // Set all base headers from BASE_UNISWAP_HEADERS
              // This ensures mobile apps include the same headers as web requests
              Object.entries(BASE_UNISWAP_HEADERS).forEach(([key, value]) => {
                if (value) {
                  request.header.set(key, value)
                }
              })
              return next(request)
            },
        ]
      : [],
    ...options,
  })
}

/**
 * Connectrpc transports for Uniswap REST BE service
 */
export const uniswapGetTransport = createConnectTransportWithDefaults({ useHttpGet: true })
export const uniswapPostTransport = createConnectTransportWithDefaults()

// The string arg to pass to the BE for chainId to get data for all networks
export const ALL_NETWORKS_ARG = 'ALL_NETWORKS'

/**
 * Standard enabled logic for REST ConnectRPC query hooks: run only when input is present and enabled is true.
 * Use this so queries are not sent with undefined request bodies.
 */
export function restQueryEnabled(input: unknown, enabled: boolean): boolean {
  return !!input && enabled
}

/**
 * How to add a ConnectRPC hook for a new backend service
 * ---------------------------------
 *
 * 1. Create a new file in `data/rest` named after the service (e.g. exploreStats.ts, getPair.ts).
 *
 * 2. Copy the template below and replace placeholder names:
 *    - Import the client method and Request/Response types from the generated client
 *      (e.g. @uniswap/client-explore, @uniswap/client-pools, @uniswap/client-search).
 *    - Use GET: uniswapGetTransport (exploreStats, protocolStats, tokenRankings, getPosition, getPair, getPools, getPoolsRewards, getPositions).
 *    - Use POST: uniswapPostTransport (searchTokens).
 *    - Use restQueryEnabled(input, enabled) so the query does not run without valid input.
 *
 * 3. For requests that accept an optional chainId (e.g. ExploreStats, ProtocolStats),
 *    pass ALL_NETWORKS_ARG as chainId to request aggregated data for all networks.
 *
 * 4. Add JSDoc: Backend service/path, @param input, @param enabled, and when the query runs.
 *
 * Existing hooks (reference): exploreStats, protocolStats, searchTokens, getPosition, getPositions,
 * getPair, getPools, getPoolsRewards. Exception: tokenRankings uses only `enabled` (no input check).
 *
 * Template (GET):
 *
 *   export function useNewServiceQuery(
 *     input?: PartialMessage<NewServiceRequest>,
 *     enabled = true,
 *   ): UseQueryResult<NewServiceResponse, ConnectError> {
 *     return useQuery(newService, input, {
 *       transport: uniswapGetTransport,
 *       enabled: restQueryEnabled(input, enabled),
 *     })
 *   }
 *
 * Template (POST, e.g. SearchTokens):
 *
 *   return useQuery(searchTokens, input, {
 *     transport: uniswapPostTransport,
 *     enabled: restQueryEnabled(input, enabled),
 *   })
 */
