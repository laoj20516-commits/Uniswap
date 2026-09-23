import { Interceptor, StreamResponse, Transport, UnaryResponse } from '@connectrpc/connect'
import { ConnectTransportOptions, createConnectTransport } from '@connectrpc/connect-web'
import { config } from 'uniswap/src/config'
import { BASE_UNISWAP_HEADERS } from 'uniswap/src/data/apiClients/createApiClient'
import { isTestEnv } from 'utilities/src/environment/env'
import { getLogger } from 'utilities/src/logger/logger'
import { isMobileApp } from 'utilities/src/platform'

/** Connect protocol timeout (ms), digits only — set by @connectrpc when callOptions.timeoutMs is used. */
const CONNECT_TIMEOUT_MS_HEADER = 'Connect-Timeout-Ms'
/** Alias for gateways / CORS lists that expect this name; value matches Connect-Timeout-Ms. */
const CONNECT_TIMEOUT_HEADER = 'Connect-Timeout'

/**
 * Ensures the legacy-style Connect-Timeout header is present whenever Connect-Timeout-Ms is set
 * (e.g. exploreStats callOptions.timeoutMs), so proxies and preflight allowlists see an explicit deadline.
 */
function connectTimeoutMirrorInterceptor(): Interceptor {
  return (next) => (request) => {
    const timeoutMs = request.header.get(CONNECT_TIMEOUT_MS_HEADER)
    if (timeoutMs !== null && timeoutMs !== '') {
      request.header.set(CONNECT_TIMEOUT_HEADER, timeoutMs)
    }
    return next(request)
  }
}

/**
 * 获取 ConnectRPC baseUrl
 * 只认本地：不请求 interface.gateway.uniswap.org。
 * - 有 apiBaseUrlV2Override 时用 override（REACT_APP_BACKEND_BASE_URL 或 API_BASE_URL_V2_OVERRIDE）
 * - 否则本地开发用当前页 origin + /v2（与 README 一致请用 http://localhost:3000，勿与 127.0.0.1 混用）
 * - 其余情况用相对路径 /v2（同源后端）
 *
 * 官方网关快照（与 `apps/web` `setupProxy` /v2 同一路径语义，用于离线 JSON）：
 * `yarn workspace uniswap generate:connect-rest-fixtures` → `fixtures/generated/*.json`，见 `fixtures/README-connect-rest-fixtures.md`。
 */
export function getConnectRpcBaseUrl(): string {
  if (config.apiBaseUrlV2Override) {
    return config.apiBaseUrlV2Override.replace(/\/$/, '')
  }
  if (
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
  ) {
    // 必须与当前页 host 一致：用 127.0.0.1 打开时若写死 localhost，浏览器会当成跨域（Origin 与请求 URL 不同）
    const { protocol, hostname, port } = window.location
    const portPart = port ? `:${port}` : ':3000'
    return `${protocol}//${hostname}${portPart}/v2`
  }
  return '/v2'
}

export function createConnectTransportWithDefaults(
  options: Partial<ConnectTransportOptions> = {},
): Transport {
  const { interceptors: optionInterceptors = [], ...restOptions } = options
  const baseUrl = getConnectRpcBaseUrl()

  // 开发环境调试：输出 baseUrl / transport（Jest 中 isTestEnv() 为 true，不会输出）
  if (
    !isTestEnv() &&
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
  ) {
    getLogger().info(
      'base',
      'createConnectTransportWithDefaults',
      '[ConnectRPC] baseUrl configured',
      { baseUrl },
    )
    getLogger().info(
      'base',
      'createConnectTransportWithDefaults',
      '[ConnectRPC] createConnectTransport config',
      {
        baseUrl,
        useHttpGet: restOptions.useHttpGet,
        fullConfig: { baseUrl, ...restOptions },
      },
    )
  }

  const interceptors: Interceptor[] = [connectTimeoutMirrorInterceptor()]

  if (isMobileApp) {
    interceptors.push((next) => (request): Promise<UnaryResponse | StreamResponse> => {
      // Set all base headers from BASE_UNISWAP_HEADERS
      // This ensures mobile apps include the same headers as web requests
      Object.entries(BASE_UNISWAP_HEADERS).forEach(([key, value]) => {
        if (value) {
          request.header.set(key, value)
        }
      })
      return next(request)
    })
  }

  return createConnectTransport({
    baseUrl,
    ...restOptions,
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
    interceptors: [...interceptors, ...optionInterceptors],
  })
}

/**
 * Connectrpc transports for Uniswap REST BE service
 */
export const uniswapGetTransport = createConnectTransportWithDefaults({ useHttpGet: true })
export const uniswapPostTransport = createConnectTransportWithDefaults()

/**
 * Literal `chainId` sent on **live** ConnectRPC requests (Explore / Protocol / TokenRankings, etc.)
 * when the UI needs aggregated multi-chain data. Must stay aligned with the backend contract.
 *
 * **Not** the switch for fixture mode: whether Explore uses static JSON and **which HTTP base** loads it
 * are only `connectRestFixtureEnv` (`isConnectRestExploreFixtureActive`, `getConnectRestFixtureBaseUrl`, …).
 * Fixture code reuses this same string only so snapshot names (`*.ALL_NETWORKS.json`) match the wire value.
 *
 * @see `uniswap/src/data/rest/fixtures/connectRestFixtureEnv.ts`
 */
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
 *    - Use GET: uniswapGetTransport (exploreStats, protocolStats, tokenRankings, getPosition, getPair, getPool, getPools, getPoolsRewards, getPositions).
 *    - Use POST: uniswapPostTransport (searchTokens).
 *    - Use restQueryEnabled(input, enabled) so the query does not run without valid input.
 *
 * 3. For requests that accept an optional chainId (e.g. ExploreStats, ProtocolStats),
 *    pass ALL_NETWORKS_ARG as chainId to request aggregated data for all networks.
 *    With `REACT_APP_CONNECT_REST_EXPLORE_FIXTURE` on, aggregated `ALL_NETWORKS` still uses **live /v2**
 *    (`shouldServeExploreConnectRestFixtureForChainId`); per-chain fixtures use static JSON only.
 *
 * 4. Add JSDoc: Backend service/path, @param input, @param enabled, and when the query runs.
 *
 * Existing hooks (reference): exploreStats, protocolStats, tokenRankings, searchTokens, getPosition, getPositions,
 * getPair, getPool, getPools, getPoolsRewards.
 * EmbeddedWallet Unary：`data/rest/embeddedWallet/requests.ts` 默认共用本 transport（`credentials: 'include'` + 请求头拦截器）；可选 env 直连 Evervault。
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
