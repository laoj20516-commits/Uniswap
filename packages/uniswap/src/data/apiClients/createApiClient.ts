import {
  normalizeRelativeRequestPath,
  type AxiosResponse,
  type InternalAxiosRequestConfig,
} from '@laotl5342/axios'
import {
  applyDevelopmentTradingProxyBaseUrl,
  logDebugTradingApiRequestIfNeeded,
  logDevelopmentCreateApiClientUrlConfig,
  resolveDevelopmentFinalBaseUrlForClient,
} from 'uniswap/src/data/apiClients/createApiClient.helpers'
import { createFetchErrorFromAxios } from 'uniswap/src/data/apiClients/FetchError'
import { axiosRuntime } from 'uniswap/src/data/apiClients/resolveAxios'
import { REQUEST_SOURCE, getVersionHeader } from 'uniswap/src/data/constants'
import { stripOriginHeaders } from 'uniswap/src/data/sanitizeRequestHeaders'
import { getCsrfToken, setCsrfToken } from 'uniswap/src/utils/csrf'
import {
  CSRF_HEADER_NAME,
  urlLooksLikeCsrfTokenEndpoint,
} from 'utilities/src/csrf/names'
import { getLogger } from 'utilities/src/logger/logger'
import {
  E2E_CORRELATION_ID_HEADER,
  E2E_REQUEST_ID_HEADER,
} from 'utilities/src/e2e/correlation'

/**
 * 通用 API 请求头（不含 Origin）。
 * MOB-3883：不在此设置 `Origin`，避免覆盖运行时真实来源。
 * - 浏览器：由浏览器自动附带 Origin（axios 无法可靠改写受保护头）。
 * - React Native / 其他环境：由网络栈或各客户端自行处理；若需在个别请求显式设置 Origin，应在该调用点处理，而非写进全局默认头。
 */
export const BASE_UNISWAP_HEADERS = {
  'x-request-source': REQUEST_SOURCE,
  'x-app-version': getVersionHeader(),
}

/** 合并用户传入 headers 后剥离 Origin（MOB-3883） */
function mergeApiClientHeaders(
  defaults: Record<string, string>,
  cfgHeaders?: Record<string, string>,
): Record<string, string> {
  return stripOriginHeaders({ ...defaults, ...cfgHeaders })
}

export { getGatewayDevProxyApiBasePath } from 'uniswap/src/data/apiClients/createApiClient.helpers'

/** Trading API axios deadline — matches {@link createAxiosApiClient} (10s prod, 20s Playwright E2E). */
function resolveTradingApiClientTimeoutMs(): number {
  const explicit = Number(process.env.REACT_APP_TRADING_API_CLIENT_TIMEOUT_MS)
  if (Number.isFinite(explicit) && explicit > 0) {
    return explicit
  }
  if (process.env.REACT_APP_PLAYWRIGHT_E2E === '1' || process.env.PLAYWRIGHT_E2E === '1') {
    return 20_000
  }
  return 10_000
}

export const TRADING_API_CLIENT_TIMEOUT_MS = resolveTradingApiClientTimeoutMs()

function isPlaywrightE2eClientRuntime(): boolean {
  return (
    process.env.REACT_APP_PLAYWRIGHT_E2E === '1' ||
    process.env.PLAYWRIGHT_E2E === '1' ||
    process.env.IS_E2E_TEST === 'true'
  )
}

/** Inject FE↔BE correlation headers for Playwright diary (no-op outside E2E). */
function applyPlaywrightE2eCorrelationHeaders(headers: Record<string, unknown> | undefined): void {
  if (!isPlaywrightE2eClientRuntime() || !headers) {
    return
  }
  const existingRequestId =
    (typeof headers[E2E_REQUEST_ID_HEADER] === 'string' && headers[E2E_REQUEST_ID_HEADER]) ||
    (typeof headers['X-Request-Id'] === 'string' && headers['X-Request-Id'])
  const requestId =
    existingRequestId ||
    `fe_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`
  headers[E2E_REQUEST_ID_HEADER] = requestId
  const existingCorrelation =
    (typeof headers[E2E_CORRELATION_ID_HEADER] === 'string' && headers[E2E_CORRELATION_ID_HEADER]) ||
    (typeof headers['X-Correlation-Id'] === 'string' && headers['X-Correlation-Id'])
  if (!existingCorrelation) {
    headers[E2E_CORRELATION_ID_HEADER] = requestId
  }
}

export function createAxiosApiClient(): ReturnType<typeof axiosRuntime.create> {
  const instance = axiosRuntime.create({
    baseURL: '/api/uniswap',
    headers: BASE_UNISWAP_HEADERS,
    withCredentials: true,
    timeout: TRADING_API_CLIENT_TIMEOUT_MS,
  })

  instance.interceptors.request.use(
    async (config: InternalAxiosRequestConfig) => {
      const csrf = await getCsrfToken()
      if (csrf) {
        config.headers[CSRF_HEADER_NAME] = csrf
      }

      const token = localStorage.getItem('auth_token')
      if (token) {
        config.headers.Authorization = `Bearer ${token}`
      }

      if (config.url?.includes('/unitags')) {
        config.baseURL = '/api/unitags'
      } else if (config.url?.includes('/trading')) {
        config.baseURL = '/api/trading'
      }

      applyPlaywrightE2eCorrelationHeaders(config.headers as Record<string, unknown> | undefined)

      if (config.url?.startsWith('/api/')) {
        getLogger().warn(
          'createApiClient',
          'createAxiosApiClient',
          '请求路径已包含 /api，可能导致重复前缀',
          {
            url: config.url,
            suggestion: config.url.replace('/api/', '/'),
          },
        )
      }

      return config
    },
    (err: unknown) => Promise.reject(err as Error),
  )

  instance.interceptors.response.use(
    (res: AxiosResponse) => res,
    async (err: unknown) => {
      const { response, config } = err as { response?: { status: number }; config?: unknown }
      if (response?.status === 401) {
        localStorage.removeItem('auth_token')
      }
      if (response?.status === 403) {
        try {
          await getCsrfToken()
          if (config) {
            return instance(config)
          }
        } catch {
          /* ignore */
        }
      }
      return Promise.reject(err as Error)
    },
  )

  return instance
}

/**
 * 开发环境把部分请求强制到 `/api/trading` 时，**仅**匹配 Trading 路由上的路径。
 * 不能用泛化的 `/v1/`，否则会误伤 `POST /v1/screen`（TRM）、`/v1/gas-fee` 等走主 `api` 网关的请求。
 *
 * 路径匹配使用 {@link normalizeRelativeRequestPath}（与 `@laotl5342/axios` 同一实现）。
 * 原因：axios 请求拦截器链为后注册先执行，业务拦截器可能在包内「补 `/」」拦截器之前运行，不能假定 `config.url` 已规范化。
 * 导出供 `createApiClient.integration.test.ts` 锁定契约；业务侧请通过 {@link createApiClient} 行为依赖。
 */
export function urlLooksLikeTradingApiRequest(url: string | undefined): boolean {
  if (!url) {
    return false
  }
  const pathOnly = url.split('?')[0] ?? url
  const p = normalizeRelativeRequestPath(pathOnly)
  return (
    p.includes('/v1/quote') ||
    p.includes('/v1/swappable_tokens') ||
    p.includes('/v1/swap') ||
    p.includes('/v1/order') ||
    p.includes('/v1/orders') ||
    p.includes('/v1/swaps') ||
    p.includes('/v1/check_approval') ||
    p.includes('/v1/indicative_quote') ||
    p.includes('/v1/send') ||
    p.includes('/v1/limit_order_quote') ||
    p.includes('/v1/swap_5792') ||
    p.includes('/v1/swap_7702') ||
    p.includes('/v1/chains') ||
    p.includes('/v1/bridging/') ||
    p.includes('/v1/lp/') ||
    p.includes('/v1/wallet/') ||
    p.includes('/v1/permissions') ||
    p.includes('/v1/check_delegation') ||
    urlLooksLikeCsrfTokenEndpoint(p)
  )
}

export function createApiClient(
  baseUrl: string,
  cfg?: {
    headers?: Record<string, string>
    isBackendApi?: boolean
  },
): ReturnType<typeof axiosRuntime.create> {
  if (typeof baseUrl !== 'string') {
    throw new Error(`createApiClient: baseUrl must be a string, got ${typeof baseUrl}`)
  }

  // 在开发环境，如果 baseUrl 是 Uniswap API URL 或相对路径，使用本地代理路径
  // 生产环境使用原始 baseUrl（Cloudflare Gateway）
  const isUniswapApi =
    baseUrl.includes('interface.gateway.uniswap.org') ||
    baseUrl.includes('gateway.uniswap.org') ||
    baseUrl.includes('trading-api-labs.interface.gateway.uniswap.org') ||
    baseUrl.includes('trade-api.gateway.uniswap.org')
  const isDevelopment =
    process.env.NODE_ENV === 'development' ||
    (typeof window !== 'undefined' &&
      (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'))

  // 检查是否是相对路径（以 / 开头，但不是完整的 URL）
  const isRelativePath = baseUrl.startsWith('/') && !baseUrl.startsWith('http')

  // 检查是否是 Trading API 相关的 URL
  // 注意：排除 unitags API，因为它有自己的处理逻辑
  const isTradingApiUrl =
    (isUniswapApi && !baseUrl.includes('unitags')) ||
    baseUrl.includes('trading-api') ||
    baseUrl.includes('trade-api') ||
    (baseUrl.includes('trading') && !baseUrl.includes('unitags')) ||
    baseUrl === '/trading' ||
    baseUrl.startsWith('/trading/') ||
    baseUrl === '/api/trading' ||
    baseUrl.startsWith('/api/trading/')

  // 开发环境：如果 baseUrl 是 Uniswap API URL 或相对路径，统一使用本地代理路径
  // 如果 baseUrl 已经是 /api/trading 或 /trading，统一规范化为 /api/trading
  // 生产环境：使用原始 Cloudflare Gateway URL
  const finalBaseURL = resolveDevelopmentFinalBaseUrlForClient(baseUrl, isDevelopment, {
    isTradingApiUrl,
    isUniswapApi,
    isRelativePath,
  })

  if (isDevelopment) {
    logDevelopmentCreateApiClientUrlConfig(baseUrl, finalBaseURL, {
      isUniswapApi,
      isTradingApiUrl,
      isRelativePath,
      isDevelopment,
    })
  }

  // 与 createAxiosApiClient 一致：Content-Type + BASE_UNISWAP_HEADERS（x-app-version 由 getVersionHeader 统一处理）
  const defaultApiHeaders: Record<string, string> = {
    'Content-Type': 'application/json',
    ...BASE_UNISWAP_HEADERS,
  }

  const client = axiosRuntime.create({
    baseURL: finalBaseURL,
    headers: mergeApiClientHeaders(defaultApiHeaders, cfg?.headers),
    withCredentials: false,
    timeout: TRADING_API_CLIENT_TIMEOUT_MS,
  })

  client.interceptors.request.use(
    async (config: InternalAxiosRequestConfig & { isBackendApi?: boolean }) => {
      // MOB-3883：单次请求上也不允许 Origin 覆盖（拦截器里再剥一层）
      if (config.headers) {
        delete (config.headers as Record<string, unknown>).Origin
        delete (config.headers as Record<string, unknown>).origin
      }

      // 开发环境：强制修正 baseURL，确保所有 Trading API 请求都使用 /api/trading
      if (isDevelopment && config.baseURL && config.baseURL !== '') {
        const isTradingApiRequest =
          urlLooksLikeTradingApiRequest(config.url) ||
          config.baseURL.includes('trading') ||
          config.baseURL.includes('trade-api') ||
          config.baseURL === '/trading' ||
          config.baseURL.startsWith('/trading/') ||
          config.baseURL === '/api/trading' ||
          config.baseURL.startsWith('/api/trading/')

        if (isTradingApiRequest) {
          applyDevelopmentTradingProxyBaseUrl(config, isDevelopment, isTradingApiRequest)
        }
      }

      logDebugTradingApiRequestIfNeeded(config, finalBaseURL)

      if (isUniswapApi) {
        config.headers['X-Original-URL'] = baseUrl + config.url
      }
      if (config.isBackendApi) {
        const csrf = await getCsrfToken()
        if (csrf) {
          config.headers[CSRF_HEADER_NAME] = csrf
        }
      }
      applyPlaywrightE2eCorrelationHeaders(config.headers as Record<string, unknown> | undefined)
      return config
    },
    (err) => Promise.reject(err),
  )

  client.interceptors.response.use(
    (res) => {
      const newToken = res.headers[CSRF_HEADER_NAME]
      if (newToken) {
        setCsrfToken(newToken)
      }
      return res
    },
    (err) => {
      if (err.response?.status === 403 && err.response?.headers[CSRF_HEADER_NAME]) {
        setCsrfToken(err.response.headers[CSRF_HEADER_NAME])
      }
      return Promise.reject(createFetchErrorFromAxios(err))
    },
  )

  return client
}

export default { createApiClient }
