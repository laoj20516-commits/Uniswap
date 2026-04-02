import axios, {
  type AxiosResponse,
  type InternalAxiosRequestConfig,
} from 'axios'
import { FetchError } from 'uniswap/src/data/apiClients/FetchError'
import { REQUEST_SOURCE, getVersionHeader } from 'uniswap/src/data/constants'
import { stripOriginHeaders } from 'uniswap/src/data/sanitizeRequestHeaders'
import { getCsrfToken, setCsrfToken } from 'uniswap/src/utils/csrf'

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

/**
 * 开发环境：把 Cloudflare Gateway 绝对 URL 转为本地代理前缀 `/api/{service}`。
 * 优先用 hostname 子域（与 backend cloudflareGatewayProxy 的 /api/metrics、/api/gating 等一致），
 * 例如 metrics.interface.gateway…/v1/amplitude-proxy → /api/metrics（而不是路径末段 amplitude-proxy）。
 * 无子域时（如 interface.gateway.uniswap.org）回退为 pathname 最后一段。
 */
export function getGatewayDevProxyApiBasePath(gatewayAbsoluteUrl: string): string {
  const url = new URL(gatewayAbsoluteUrl)
  const host = url.hostname.toLowerCase()
  const labels = host.split('.')

  // {service}.interface.gateway.uniswap.org — service 为 metrics、gating、unitags、scantastic、graphql 等
  if (labels.length >= 5 && labels[1] === 'interface' && labels[2] === 'gateway') {
    return `/api/${labels[0]}`
  }

  const pathParts = url.pathname.split('/').filter(Boolean)
  const fallback = pathParts[pathParts.length - 1] || 'api'
  return `/api/${fallback}`
}

export function createAxiosApiClient(): ReturnType<typeof axios.create> {
  const instance = axios.create({
    baseURL: '/api/uniswap',
    headers: BASE_UNISWAP_HEADERS,
    withCredentials: true,
    timeout: 10_000,
  })

  instance.interceptors.request.use(
    async (config: InternalAxiosRequestConfig) => {
      const csrf = await getCsrfToken()
      if (csrf) {
        config.headers['X-CSRF-Token'] = csrf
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

      if (config.url?.startsWith('/api/')) {
        console.warn('[createAxiosApiClient] 请求路径已包含 /api，可能会导致重复前缀:', config.url);
        console.warn('[createAxiosApiClient] 建议改为:', config.url.replace('/api/', '/'));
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
 * Axios 客户端：默认不设置 `Origin`，并对 `cfg.headers` 中的 Origin/origin 做剥离，保证请求使用各环境真实的 Origin 行为。
 */
export function createApiClient(baseUrl: string, cfg?: {
  headers?: Record<string, string>
  isBackendApi?: boolean
}): ReturnType<typeof axios.create> {
  if (typeof baseUrl !== 'string') {
    throw new Error(`createApiClient: baseUrl must be a string, got ${typeof baseUrl}`)
  }

  // 在开发环境，如果 baseUrl 是 Uniswap API URL 或相对路径，使用本地代理路径
  // 生产环境使用原始 baseUrl（Cloudflare Gateway）
  const isUniswapApi = baseUrl.includes('interface.gateway.uniswap.org') ||
                       baseUrl.includes('gateway.uniswap.org') ||
                       baseUrl.includes('trading-api-labs.interface.gateway.uniswap.org') ||
                       baseUrl.includes('trade-api.gateway.uniswap.org')
  const isDevelopment = process.env.NODE_ENV === 'development' ||
                        (typeof window !== 'undefined' &&
                         (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'))

  // 检查是否是相对路径（以 / 开头，但不是完整的 URL）
  const isRelativePath = baseUrl.startsWith('/') && !baseUrl.startsWith('http')

  // 检查是否是 Trading API 相关的 URL
  // 注意：排除 unitags API，因为它有自己的处理逻辑
  const isTradingApiUrl = (isUniswapApi && !baseUrl.includes('unitags')) ||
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
  let finalBaseURL = baseUrl
  if (isDevelopment) {
    // 开发环境：强制规范化 Trading API 路径
    if (isTradingApiUrl) {
      // 所有 Trading API 相关的 URL，在开发环境统一使用本地代理
      finalBaseURL = '/api/trading'
    } else if (isUniswapApi && !isTradingApiUrl) {
      // 其他 Uniswap API：开发环境转为 /api/{service}（hostname 子域优先，见 getGatewayDevProxyApiBasePath）
      try {
        finalBaseURL = getGatewayDevProxyApiBasePath(baseUrl)

        if (process.env.NODE_ENV === 'development' && typeof window !== 'undefined') {
          const parsed = new URL(baseUrl)
          console.log('[createApiClient] Gateway → local /api/{service} conversion:', {
            originalBaseUrl: baseUrl,
            hostname: parsed.hostname,
            finalBaseURL,
          })
        }
      } catch (error) {
        // 如果 URL 解析失败，保持原样
        finalBaseURL = baseUrl
        if (process.env.NODE_ENV === 'development' && typeof window !== 'undefined') {
          console.warn('[createApiClient] Failed to parse URL for conversion:', baseUrl, error)
        }
      }
    } else if (isRelativePath) {
      // 其他相对路径保持不变
      finalBaseURL = baseUrl
    }

    // 开发环境调试日志
    if (process.env.NODE_ENV === 'development' && typeof window !== 'undefined') {
      // 根据 API 类型选择日志名称
      const logName = isTradingApiUrl
        ? '[createApiClient] Trading API URL configuration'
        : isUniswapApi && !isTradingApiUrl
          ? '[createApiClient] Uniswap API URL configuration (unitags/scantastic/etc)'
          : '[createApiClient] API URL configuration'

      console.log(logName, {
        originalBaseUrl: baseUrl,
        isUniswapApi,
        isTradingApiUrl,
        isRelativePath,
        isDevelopment,
        finalBaseURL,
        willUse: finalBaseURL,
        envOverride: isTradingApiUrl
          ? process.env.REACT_APP_TRADING_API_URL_OVERRIDE || process.env.TRADING_API_URL_OVERRIDE
          : undefined,
      })
    }
  }

  // 与 createAxiosApiClient 一致：Content-Type + BASE_UNISWAP_HEADERS（x-app-version 由 getVersionHeader 统一处理）
  const defaultApiHeaders: Record<string, string> = {
    'Content-Type': 'application/json',
    ...BASE_UNISWAP_HEADERS,
  }

  const client = axios.create({
    baseURL: finalBaseURL,
    headers: mergeApiClientHeaders(defaultApiHeaders, cfg?.headers),
    withCredentials: false,
  })

  client.interceptors.request.use(
    async (config: InternalAxiosRequestConfig & { isBackendApi?: boolean }) => {
      // MOB-3883：单次请求上也不允许 Origin 覆盖（拦截器里再剥一层）
      if (config.headers) {
        delete (config.headers as Record<string, unknown>).Origin
        delete (config.headers as Record<string, unknown>).origin
      }

      // 开发环境：强制修正 baseURL，确保所有 Trading API 请求都使用 /api/trading
      // 注意：如果 baseURL 是空字符串，说明这是通过 __request 函数调用的，已经包含完整路径，不需要修改
      if (isDevelopment && config.baseURL && config.baseURL !== '') {
        // 检查是否是 Trading API 请求（通过 URL 路径或 baseURL）
        const isTradingApiRequest = config.url?.includes('/v1/quote') ||
                                   config.url?.includes('/v1/swappable_tokens') ||
                                   config.url?.includes('/v1/swap') ||
                                   config.url?.includes('/v1/') ||
                                   config.url?.includes('/quote') ||
                                   config.url?.includes('/swappable_tokens') ||
                                   config.baseURL.includes('trading') ||
                                   config.baseURL.includes('trade-api') ||
                                   config.baseURL === '/trading' ||
                                   config.baseURL.startsWith('/trading/') ||
                                   config.baseURL === '/api/trading' ||
                                   config.baseURL.startsWith('/api/trading/')

        if (isTradingApiRequest) {
          // 开发环境：强制所有 Trading API 请求使用 /api/trading
          // 优先级：生产环境 URL > /trading 路径 > 其他相对路径

          // 1. 如果 baseURL 是生产环境的 Cloudflare Gateway URL，强制转换为 /api/trading
          if (config.baseURL.includes('gateway.uniswap.org') ||
              config.baseURL.includes('trading-api-labs') ||
              config.baseURL.includes('trade-api')) {
            const oldBaseURL = config.baseURL
            config.baseURL = '/api/trading'
            console.warn('[createApiClient] ⚠️ 检测到生产环境 URL，已强制转换为本地代理:', {
              oldBaseURL,
              newBaseURL: config.baseURL,
              originalUrl: config.url,
            })
          }
          // 2. 如果 baseURL 是 /trading 或 /trading/...，修正为 /api/trading
          else if (config.baseURL === '/trading' || config.baseURL.startsWith('/trading/')) {
            const oldBaseURL = config.baseURL
            config.baseURL = config.baseURL.replace(/^\/trading/, '/api/trading')
            console.warn('[createApiClient] ⚠️ 检测到错误的 baseURL（缺少 /api 前缀），已自动修正:', {
              oldBaseURL,
              newBaseURL: config.baseURL,
              originalUrl: config.url,
            })
          }
          // 3. 如果 baseURL 不是 /api/trading 且不是完整的 HTTP URL，强制设置为 /api/trading
          else if (!config.baseURL.includes('/api/trading') && !config.baseURL.startsWith('http')) {
            const oldBaseURL = config.baseURL
            config.baseURL = '/api/trading'
            console.warn('[createApiClient] ⚠️ 检测到错误的 baseURL，已强制修正为 /api/trading:', {
              oldBaseURL,
              newBaseURL: config.baseURL,
              originalUrl: config.url,
            })
          }

          // 4. 额外检查：如果最终 baseURL 仍然不是 /api/trading，强制修正
          if (config.baseURL !== '/api/trading' && !config.baseURL.startsWith('http')) {
            const oldBaseURL = config.baseURL
            config.baseURL = '/api/trading'
            console.error('[createApiClient] ❌ 最终检查：baseURL 仍然不正确，强制修正:', {
              oldBaseURL,
              newBaseURL: config.baseURL,
              originalUrl: config.url,
            })
          }
        }
      }

      // 调试日志：记录实际发出的请求路径（仅在需要详细调试时启用）
      if (
        process.env.NODE_ENV === 'development' &&
        typeof window !== 'undefined' &&
        process.env.REACT_APP_DEBUG_API === 'true'
      ) {
        const fullUrl = `${config.baseURL || finalBaseURL}${config.url || ''}`
        if (config.url?.includes('/v1/quote') || config.url?.includes('/v1/swappable_tokens')) {
          console.log('[createApiClient] Trading API 请求:', {
            method: config.method?.toUpperCase(),
            url: fullUrl,
            baseURL: config.baseURL || finalBaseURL,
            originalUrl: config.url,
          })
          if (fullUrl.includes('/trading/v1/') && !fullUrl.includes('/api/trading')) {
            console.error('[createApiClient] ❌ 检测到错误的请求路径: Trading API 请求缺少 /api 前缀!', {
              fullUrl,
              baseURL: config.baseURL || finalBaseURL,
              originalUrl: config.url,
            })
          }
        }
      }

      if (isUniswapApi) {
        config.headers['X-Original-URL'] = baseUrl + config.url
      }
      if (config.isBackendApi) {
        const csrf = await getCsrfToken()
        if (csrf) {
          config.headers['X-CSRF-Token'] = csrf
        }
      }
      return config
    },
    (err) => Promise.reject(err),
  )

  client.interceptors.response.use(
    (res) => {
      const newToken = res.headers['x-csrf-token']
      if (newToken) {
        setCsrfToken(newToken)
      }
      return res
    },
    (err) => {
      if (err.response?.status === 403 && err.response?.headers['x-csrf-token']) {
        setCsrfToken(err.response.headers['x-csrf-token'])
      }
      return Promise.reject(new FetchError(err.message))
    },
  )

  return client
}

export default { createApiClient }



