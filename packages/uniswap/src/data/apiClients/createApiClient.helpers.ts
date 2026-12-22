import type { InternalAxiosRequestConfig } from '@laotl5342/axios'
import { getLogger } from 'utilities/src/logger/logger'

/**
 * 开发环境：把 Cloudflare Gateway 绝对 URL 转为本地代理前缀 `/api/{service}`。
 * （与 createApiClient 原实现一致，抽到此文件避免 helpers ↔ createApiClient 循环依赖）
 */
export function getGatewayDevProxyApiBasePath(gatewayAbsoluteUrl: string): string {
  const url = new URL(gatewayAbsoluteUrl)
  const host = url.hostname.toLowerCase()
  const labels = host.split('.')

  if (labels.length >= 5 && labels[1] === 'interface' && labels[2] === 'gateway') {
    return `/api/${labels[0]}`
  }

  const pathParts = url.pathname.split('/').filter(Boolean)
  const fallback = pathParts[pathParts.length - 1] || 'api'
  return `/api/${fallback}`
}

/** 开发态解析 createApiClient 的 finalBaseURL（与 createApiClient 内原分支一致） */
export function resolveDevelopmentFinalBaseUrlForClient(
  baseUrl: string,
  isDevelopment: boolean,
  flags: {
    isTradingApiUrl: boolean
    isUniswapApi: boolean
    isRelativePath: boolean
  },
): string {
  if (!isDevelopment) {
    return baseUrl
  }
  const { isTradingApiUrl, isUniswapApi, isRelativePath } = flags
  if (isTradingApiUrl) {
    return '/api/trading'
  }
  if (isUniswapApi && !isTradingApiUrl) {
    try {
      const finalBaseURL = getGatewayDevProxyApiBasePath(baseUrl)
      if (process.env.NODE_ENV === 'development' && typeof window !== 'undefined') {
        const parsed = new URL(baseUrl)
        getLogger().info(
          'createApiClient',
          'resolveDevelopmentFinalBaseUrlForClient',
          'Gateway → local /api/{service}',
          {
            originalBaseUrl: baseUrl,
            hostname: parsed.hostname,
            finalBaseURL,
          },
        )
      }
      return finalBaseURL
    } catch (error) {
      if (process.env.NODE_ENV === 'development' && typeof window !== 'undefined') {
        getLogger().warn(
          'createApiClient',
          'resolveDevelopmentFinalBaseUrlForClient',
          'Failed to parse URL for conversion',
          {
            baseUrl,
            error,
          },
        )
      }
      return baseUrl
    }
  }
  if (isRelativePath) {
    return baseUrl
  }
  return baseUrl
}

/** 开发态下将 Trading 请求 baseURL 规范为 /api/trading（与原 createApiClient 拦截器分支一致） */
export function applyDevelopmentTradingProxyBaseUrl(
  config: InternalAxiosRequestConfig,
  isDevelopment: boolean,
  isTradingApiRequest: boolean,
): void {
  if (!isDevelopment || !config.baseURL || config.baseURL === '' || !isTradingApiRequest) {
    return
  }

  if (
    config.baseURL.includes('gateway.uniswap.org') ||
    config.baseURL.includes('trading-api-labs') ||
    config.baseURL.includes('trade-api')
  ) {
    const oldBaseURL = config.baseURL
    config.baseURL = '/api/trading'
    getLogger().warn(
      'createApiClient',
      'applyDevelopmentTradingProxyBaseUrl',
      '生产环境 URL 已强制转换为本地代理',
      {
        oldBaseURL,
        newBaseURL: config.baseURL,
        originalUrl: config.url,
      },
    )
  } else if (config.baseURL === '/trading' || config.baseURL.startsWith('/trading/')) {
    const oldBaseURL = config.baseURL
    config.baseURL = config.baseURL.replace(/^\/trading/, '/api/trading')
    getLogger().warn(
      'createApiClient',
      'applyDevelopmentTradingProxyBaseUrl',
      'baseURL 缺少 /api 前缀，已自动修正',
      {
        oldBaseURL,
        newBaseURL: config.baseURL,
        originalUrl: config.url,
      },
    )
  } else if (!config.baseURL.includes('/api/trading') && !config.baseURL.startsWith('http')) {
    const oldBaseURL = config.baseURL
    config.baseURL = '/api/trading'
    getLogger().warn(
      'createApiClient',
      'applyDevelopmentTradingProxyBaseUrl',
      'baseURL 已强制修正为 /api/trading',
      {
        oldBaseURL,
        newBaseURL: config.baseURL,
        originalUrl: config.url,
      },
    )
  }

  if (config.baseURL !== '/api/trading' && !config.baseURL.startsWith('http')) {
    const oldBaseURL = config.baseURL
    config.baseURL = '/api/trading'
    getLogger().error(
      new Error('createApiClient: trading baseURL still incorrect after normalization'),
      {
        tags: { file: 'createApiClient.helpers', function: 'applyDevelopmentTradingProxyBaseUrl' },
        extra: { oldBaseURL, newBaseURL: config.baseURL, originalUrl: config.url },
      },
    )
  }
}

export function logDevelopmentCreateApiClientUrlConfig(
  baseUrl: string,
  finalBaseURL: string,
  flags: {
    isUniswapApi: boolean
    isTradingApiUrl: boolean
    isRelativePath: boolean
    isDevelopment: boolean
  },
): void {
  if (process.env.NODE_ENV !== 'development' || typeof window === 'undefined') {
    return
  }
  const logName = flags.isTradingApiUrl
    ? '[createApiClient] Trading API URL configuration'
    : flags.isUniswapApi && !flags.isTradingApiUrl
    ? '[createApiClient] Uniswap API URL configuration (unitags/scantastic/etc)'
    : '[createApiClient] API URL configuration'

  getLogger().info('createApiClient', 'logDevelopmentCreateApiClientUrlConfig', logName, {
    originalBaseUrl: baseUrl,
    isUniswapApi: flags.isUniswapApi,
    isTradingApiUrl: flags.isTradingApiUrl,
    isRelativePath: flags.isRelativePath,
    isDevelopment: flags.isDevelopment,
    finalBaseURL,
    willUse: finalBaseURL,
    envOverride: flags.isTradingApiUrl
      ? process.env.REACT_APP_TRADING_API_URL_OVERRIDE || process.env.TRADING_API_URL_OVERRIDE
      : undefined,
  })
}

export function logDebugTradingApiRequestIfNeeded(
  config: InternalAxiosRequestConfig,
  finalBaseURL: string,
): void {
  if (
    process.env.NODE_ENV !== 'development' ||
    typeof window === 'undefined' ||
    process.env.REACT_APP_DEBUG_API !== 'true'
  ) {
    return
  }
  const fullUrl = `${config.baseURL || finalBaseURL}${config.url || ''}`
  if (!config.url?.includes('/v1/quote') && !config.url?.includes('/v1/swappable_tokens')) {
    return
  }
  getLogger().debug('createApiClient', 'logDebugTradingApiRequestIfNeeded', 'Trading API 请求', {
    method: config.method?.toUpperCase(),
    url: fullUrl,
    baseURL: config.baseURL || finalBaseURL,
    originalUrl: config.url,
  })
  if (fullUrl.includes('/trading/v1/') && !fullUrl.includes('/api/trading')) {
    getLogger().error(new Error('Trading API path missing /api prefix'), {
      tags: { file: 'createApiClient.helpers', function: 'logDebugTradingApiRequestIfNeeded' },
      extra: { fullUrl, baseURL: config.baseURL || finalBaseURL, originalUrl: config.url },
    })
  }
}
