/**
 * 全局 API 实例
 * Token 由 backend 签发；此处只 bootstrap（cookie 空时 getCsrfToken）并附带。
 * Browser：axios 内置 XSRF（xsrfCookieName / xsrfHeaderName）从 cookie 写入 header。
 */

import axios, { AxiosError } from 'axios'
import type { AxiosInstance, AxiosResponse, InternalAxiosRequestConfig } from 'axios'
import { readReactAppEnvVar } from 'utilities/src/environment/reactAppRuntimeEnv'
import { getLogger } from 'utilities/src/logger/logger'
import {
  CSRF_COOKIE_NAME,
  CSRF_HEADER_NAME,
  getCsrfToken,
  readCsrfTokenFromDocumentCookie,
  refreshToken,
  urlLooksLikeCsrfTokenEndpoint,
} from 'utils/csrf'

function isCsrfBootstrapRequest(url?: string): boolean {
  if (!url) {
    return false
  }
  return urlLooksLikeCsrfTokenEndpoint(url)
}

function needsCsrfHeader(url?: string): boolean {
  return Boolean(url && !url.startsWith('http') && !isCsrfBootstrapRequest(url))
}

// 创建 axios 实例 — 对齐生产 XSRF：cookie `csrf-token` → header `x-csrf-token`
const api: AxiosInstance = axios.create({
  baseURL: '/api',
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  },
  withCredentials: true,
  xsrfCookieName: CSRF_COOKIE_NAME,
  xsrfHeaderName: CSRF_HEADER_NAME,
})

api.interceptors.request.use(
  async (config: InternalAxiosRequestConfig) => {
    config.withCredentials = true

    if (config.url?.startsWith('/api/')) {
      getLogger().debug(
        'api',
        'request',
        '[axios warning] 请求路径已包含 /api，可能会导致重复前缀:',
        config.url,
      )
      getLogger().debug('api', 'request', '[axios warning] 建议改为:', config.url.replace('/api/', '/'))
    }

    try {
      // Same-origin backend only. Cookie present → axios built-in XSRF copies to header
      // (browser). Cookie empty → bootstrap via getCsrfToken (sets cookie) then ensure header
      // (covers Jest/node where axios cookies.read is a no-op).
      if (needsCsrfHeader(config.url)) {
        if (!readCsrfTokenFromDocumentCookie()) {
          const bootstrapped = await getCsrfToken()
          if (bootstrapped) {
            config.headers.set(CSRF_HEADER_NAME, bootstrapped)
          }
        } else {
          // Explicit attach for environments where platform cookies.read is stubbed (Jest node).
          // Browser: redundant with axios XSRF; same cookie/header names → same value.
          const fromCookie = readCsrfTokenFromDocumentCookie()
          if (fromCookie) {
            config.headers.set(CSRF_HEADER_NAME, fromCookie)
          }
        }
      }

      const apiKey = readReactAppEnvVar('REACT_APP_API_KEY')
      if (apiKey) {
        config.headers.set('x-api-key', apiKey)
      }
      config.headers.set('x-request-source', 'web')
      config.headers.set('x-app-version', '1.0.0')
      return config
    } catch (error) {
      throw new Error(
        `Request interceptor error: ${error instanceof Error ? error.message : 'Unknown error'}`,
      )
    }
  },
  (error: AxiosError) => {
    throw new Error(`Request interceptor error: ${error.message}`)
  },
)

api.interceptors.response.use(
  (response: AxiosResponse) => response,
  async (error: AxiosError) => {
    if (error.response?.status === 401) {
      localStorage.removeItem('auth_token')
    }

    if (
      error.response?.status === 403 &&
      error.config?.url &&
      needsCsrfHeader(error.config.url)
    ) {
      try {
        await refreshToken()
        if (error.config) {
          return api(error.config)
        }
      } catch {
        // 忽略刷新错误
      }
    }

    throw error
  },
)

export default api
