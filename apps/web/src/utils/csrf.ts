/**
 * CSRF Token 相关工具函数
 * 提供了获取和设置 CSRF Token 的方法，兼容 CSR 和 SSR 环境
 */

import axios from 'axios'
import { getLogger } from 'utilities/src/logger/logger'
import api from 'utils/api' // 导入配置好的api实例

// 存储手动设置的 CSRF Token (用于 SSR 环境)
let manualCsrfToken: string | null = null
let tokenPromise: Promise<string | null> | null = null

/**
 * 从服务器获取新的 CSRF Token
 * @returns Promise<string> CSRF Token
 */
// 拆分主流程、代理、重试和错误处理，降低复杂度
async function fetchCsrfToken(): Promise<string | null> {
  try {
    const token = await fetchMainCsrfToken()
    if (token) {
      return token
    }
    return await fetchProxyCsrfToken()
  } catch (error) {
    return await handleCsrfError(error)
  }
}

async function fetchMainCsrfToken(): Promise<string | null> {
  const response = await api.get<{ token: string }>('/csrf-token', {
    timeout: 5000,
    withCredentials: true,
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-CSRF-Token, x-api-key',
    },
  })
  const token = response.data.token
  if (typeof token === 'string' && token.length > 0) {
    setCsrfToken(token)
    return token
  }
  return null
}

async function fetchProxyCsrfToken(): Promise<string | null> {
  try {
    const proxyResponse = await api.get<{ token: string }>('/trading/csrf-token', {
      timeout: 5000,
      withCredentials: true,
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
    })
    const proxyToken = proxyResponse.data.token
    if (proxyToken) {
      setCsrfToken(proxyToken)
      return proxyToken
    }
  } catch {
    // 忽略代理错误
  }
  return null
}

async function handleCsrfError(error: unknown): Promise<string | null> {
  if (axios.isAxiosError(error)) {
    // 处理 CORS 错误
    if (error.response?.status === 0 || error.message?.includes('CORS')) {
      return await fetchProxyCsrfToken()
    }
    // 处理 401/403 错误
    if (error.response?.status === 401 || error.response?.status === 403) {
      clearCsrfToken()
      try {
        return await fetchMainCsrfToken()
      } catch {
        // 忽略重试错误
      }
    }
  }
  return null
}

/**
 * 获取 CSRF Token
 * 在浏览器环境下从 cookie 中获取，在 SSR 环境下返回手动设置的 token
 * 如果 token 不存在，会自动从服务器获取
 * @returns Promise<string | null> CSRF Token 或 null（如果不可用）
 */
export async function getCsrfToken(): Promise<string | null> {
  // 如果已经有正在进行的请求，返回该请求的 Promise
  if (tokenPromise) {
    return tokenPromise
  }

  // 浏览器环境：从 cookie 获取
  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    const cookies = document.cookie.split(';')
    const csrfCookie = cookies.find((cookie) => cookie.trim().startsWith('csrf-token='))
    const token = csrfCookie?.split('=')[1]?.trim() ?? manualCsrfToken

    if (token) {
      return token
    }

    // 如果没有 token，从服务器获取
    tokenPromise = fetchCsrfToken()
    try {
      const newToken = await tokenPromise
      return newToken
    } finally {
      tokenPromise = null
    }
  }

  // SSR 环境：使用手动设置的 token
  return manualCsrfToken
}

/**
 * 手动设置 CSRF Token
 * 主要用于 SSR 环境，例如在 getServerSideProps 中从 ctx.req.cookies 获取并设置
 * @param token CSRF Token 值
 */
export function setCsrfToken(token: string | null): void {
  manualCsrfToken = token

  // 浏览器环境：设置 cookie
  if (typeof document !== 'undefined' && token) {
    // 根据环境设置 cookie 属性
    // 开发环境（HTTP）：使用 SameSite=Lax
    // 生产环境（HTTPS）：使用 SameSite=None; Secure
    const isSecure = typeof window !== 'undefined' && window.location.protocol === 'https:'
    const sameSite = isSecure ? 'SameSite=None; Secure' : 'SameSite=Lax'
    document.cookie = `csrf-token=${token}; path=/; ${sameSite}`
  }
}

/**
 * 清空 CSRF Token
 * - 浏览器环境下清除 cookie
 * - SSR 环境下重置全局 token
 */
export function clearCsrfToken(): void {
  // 浏览器环境：清除 cookie
  if (typeof document !== 'undefined') {
    document.cookie = 'csrf-token=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;'
  }

  // SSR 环境：清空全局 token
  manualCsrfToken = null
  tokenPromise = null

  // eslint-disable-next-line no-console
  getLogger().debug('csrf', 'clearCsrfToken', 'CSRF Token 已清空')
}

/**
 * 从 cookie 字符串中解析 CSRF Token
 * 适用于 SSR 环境，可从 ctx.req.headers.cookie 解析
 * @param cookieStr 完整的 cookie 字符串
 * @returns CSRF Token 或 null
 */
export function parseCsrfTokenFromCookieString(cookieStr: string): string | null {
  if (!cookieStr) {
    return null
  }

  const cookies = cookieStr.split(';')
  const csrfCookie = cookies.find((cookie) => cookie.trim().startsWith('csrf-token='))
  return csrfCookie?.split('=')[1]?.trim() ?? null
}

export { fetchCsrfToken }

// 新增 fetchWithCsrf 导出
export async function fetchWithCsrf(url: RequestInfo, options: RequestInit = {}) {
  let token = await getCsrfToken()
  if (!token) {
    token = ''
  }
  return fetch(url, {
    ...options,
    headers: {
      ...(options.headers || {}),
      'X-CSRF-Token': token,
    },
    credentials: 'include',
  })
}

/**
 * 刷新 CSRF Token
 * 强制从服务器获取新的 CSRF Token，忽略缓存
 * @returns Promise<string | null> 新的 CSRF Token 或 null
 */
export async function refreshToken(): Promise<string | null> {
  // 清空现有 token 和缓存
  clearCsrfToken()

  // 强制获取新 token
  return await fetchCsrfToken()
}

// 注意：所有函数已通过 export function 导出，不需要再次导出
// export {
//   getCsrfToken,
//   setCsrfToken,
//   parseCsrfTokenFromCookieString,
//   clearCsrfToken,
// };
