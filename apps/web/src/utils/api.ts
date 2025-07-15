/**
 * 全局 API 实例
 * 提供预配置的 axios 实例，处理 CSRF 令牌、错误重试等通用逻辑
 */

import axios, { AxiosError, AxiosInstance, AxiosResponse, InternalAxiosRequestConfig } from 'axios'
import { logger } from 'utilities/src/logger/logger'
import { getCsrfToken } from 'utils/csrf'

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
      logger.debug(
        'api',
        'request',
        '[axios warning] 请求路径已包含 /api，可能会导致重复前缀:',
        config.url,
      )
      logger.debug('api', 'request', '[axios warning] 建议改为:', config.url.replace('/api/', '/'))
    }

    try {
      // 修复：因为baseURL已经是/api，所以检查逻辑需要调整
      // 只对我们自己的后端添加 CSRF Token（排除外部API）
      if (config.url && !config.url.startsWith('http')) {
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
      const apiKey = process.env.REACT_APP_API_KEY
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
      !error.config.url.startsWith('http')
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

/**
 * 通过后端代理获取 CoinGecko Token List，支持多链，生产/开发一致。
 * @param chain 链名，如 'avalanche'、'ethereum'、'polygon' 等
 * @returns {Promise<{ success: boolean, chain: string, tokens: any[] }>} 标准化结构
 */
export async function fetchCoingeckoTokenList(chain: string = 'avalanche') {
  try {
    const res = await api.get(`/api/proxy/coingecko-tokenlist`, { params: { chain } })
    if (!res.data?.success) {
      throw new Error(res.data?.error || 'Unknown error')
    }
    return res.data as { success: boolean; chain: string; tokens: unknown[] }
  } catch (err: unknown) {
    // 生产标准：详细日志
    // eslint-disable-next-line no-console
    logger.debug('api', 'fetchCoingeckoTokenList', '[fetchCoingeckoTokenList] error:', {
      message: err instanceof Error ? err.message : 'Unknown error',
      response: (err as { response?: { data?: unknown } })?.response?.data,
    })
    throw err
  }
}

/**
 * 支持的主流链列表，可用于下拉选择或自动切换
 */
export const COINGECKO_SUPPORTED_CHAINS = [
  'avalanche',
  'ethereum',
  'polygon',
  'arbitrum',
  'optimism',
  'base',
  'bsc',
  'fantom',
  'celo',
  'gnosis',
  'harmony',
  'moonriver',
  'moonbeam',
  'cronos',
  'fuse',
  'okexchain',
  'heco',
  'xdai',
  'aurora',
  'klaytn',
  'solana',
  'tron',
  'dogechain',
  'kava',
  'metis',
  'canto',
  'zksync',
  'linea',
  'scroll',
  'mantle',
  'sepolia',
]

export default api
