/**
 * 全局 API 实例
 * 提供预配置的 axios 实例，处理 CSRF 令牌、错误重试等通用逻辑
 */

import axios, { AxiosError, AxiosInstance, AxiosResponse, InternalAxiosRequestConfig } from 'axios'
import { readReactAppEnvVar } from 'utilities/src/environment/reactAppRuntimeEnv'
import { getLogger } from 'utilities/src/logger/logger'
import { getCsrfToken } from 'utils/csrf'

function isCsrfBootstrapRequest(url?: string): boolean {
  if (!url) {
    return false
  }
  return url.includes('/csrf-token')
}

// 创建 axios 实例
const api: AxiosInstance = axios.create({
  baseURL: '/api',
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  },
  withCredentials: true, // 确保所有请求都带cookie
})

// 添加请求拦截器
api.interceptors.request.use(
  async (config: InternalAxiosRequestConfig) => {
    config.withCredentials = true // 强制每次请求都带cookie

    // 保护性检查：防止重复/api前缀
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
      // baseURL 是 '/api'，所以 config.url 应该是相对路径（如 '/proxy/xxx'）
      // 最终请求路径会是 '/api' + '/proxy/xxx' = '/api/proxy/xxx'
      // 只对我们自己的后端添加 CSRF Token（排除外部API）
      if (config.url && !config.url.startsWith('http') && !isCsrfBootstrapRequest(config.url)) {
        // 优先从 cookie 读取 CSRF Token
        let csrfToken = null
        if (typeof document !== 'undefined') {
          const cookies = document.cookie.split(';')
          const csrfCookie = cookies.find((cookie) => cookie.trim().startsWith('csrf-token='))
          csrfToken = csrfCookie?.split('=')[1]?.trim()
        }
        // 如果 cookie 没有，再通过 getCsrfToken 获取
        if (!csrfToken) {
          csrfToken = await getCsrfToken()
        }
        if (csrfToken) {
          config.headers['x-csrf-token'] = csrfToken
        }
      }
      // 设置 API Key
      const apiKey = readReactAppEnvVar('REACT_APP_API_KEY')
      if (apiKey) {
        config.headers['x-api-key'] = apiKey
      }
      // 设置其他必要的头部
      config.headers['x-request-source'] = 'web'
      config.headers['x-app-version'] = '1.0.0'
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

// 添加响应拦截器
api.interceptors.response.use(
  (response: AxiosResponse) => response,
  async (error: AxiosError) => {
    // 处理认证错误
    if (error.response?.status === 401) {
      localStorage.removeItem('auth_token')
    }

    // 处理 CSRF Token 错误
    if (
      error.response?.status === 403 &&
      error.config?.url &&
      !error.config.url.startsWith('http') &&
      !isCsrfBootstrapRequest(error.config.url)
    ) {
      try {
        await getCsrfToken()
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
