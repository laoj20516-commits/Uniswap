/**
 * CSRF Token 相关工具函数
 * 提供了获取和设置 CSRF Token 的方法，兼容 CSR 和 SSR 环境
 */

import axios from 'axios'
import {
  CSRF_COOKIE_NAME,
  CSRF_HEADER_NAME,
  CSRF_TRADING_RELATIVE_PATH,
} from 'utilities/src/csrf/names'
import { isBrowserDomAvailable, isSecureBrowserPage } from 'utilities/src/environment'
import { readReactAppEnvVar } from 'utilities/src/environment/reactAppRuntimeEnv'
import { getLogger } from 'utilities/src/logger/logger'

export {
  CSRF_COOKIE_NAME,
  CSRF_HEADER_NAME,
  CSRF_PATH_SEGMENT,
  CSRF_ROUTE_PATH,
  CSRF_TRADING_RELATIVE_PATH,
  urlLooksLikeCsrfTokenEndpoint,
} from 'utilities/src/csrf/names'

// 存储手动设置的 CSRF Token (用于 SSR 环境)
let manualCsrfToken: string | null = null
let tokenPromise: Promise<string | null> | null = null

/**
 * Sync read of document cookie (browser). Used by api bootstrap check and getCsrfToken.
 * Prefer this over inlined cookie parsing at call sites.
 */
export function readCsrfTokenFromDocumentCookie(): string | null {
  if (!isBrowserDomAvailable()) {
    return null
  }
  const cookies = document.cookie.split(';')
  const csrfCookie = cookies.find((cookie) => cookie.trim().startsWith(`${CSRF_COOKIE_NAME}=`))
  return csrfCookie?.split('=')[1]?.trim() ?? null
}

/**
 * Axios timeout for CSRF GET. Must outlast typical wallet-connect fan-out
 * (`check_delegation` ~5s) that saturates CRA→backend HTTP/1.1 sockets.
 */
const csrfTimeoutMsRaw = readReactAppEnvVar('REACT_APP_CSRF_FETCH_TIMEOUT_MS')
const CSRF_FETCH_TIMEOUT_MS =
  Number(csrfTimeoutMsRaw || '') > 0 ? Number(csrfTimeoutMsRaw) : 15_000

const csrfClient = axios.create({
  baseURL: '/api',
  timeout: CSRF_FETCH_TIMEOUT_MS,
  withCredentials: true,
  headers: {
    Accept: 'application/json',
    'Content-Type': 'application/json',
  },
})

/**
 * 从服务器获取新的 CSRF Token
 */
async function fetchCsrfToken(): Promise<string | null> {
  try {
    return await fetchMainCsrfToken()
  } catch (error) {
    return await handleCsrfError(error)
  }
}

async function fetchMainCsrfToken(): Promise<string | null> {
  // Backend route: `/api` + CSRF_TRADING_RELATIVE_PATH.
  // Raw axios client avoids api.ts interceptor recursion when token is missing.
  const response = await csrfClient.get<{ token: string }>(CSRF_TRADING_RELATIVE_PATH)
  const token = response.data.token
  if (typeof token === 'string' && token.length > 0) {
    setCsrfToken(token)
    return token
  }
  return null
}

function isRetriableCsrfAxiosError(error: unknown): boolean {
  if (!axios.isAxiosError(error)) {
    return false
  }
  if (error.code === 'ECONNABORTED' || error.code === 'ERR_NETWORK') {
    return true
  }
  const status = error.response?.status
  return (
    status === 0 ||
    status === 408 ||
    status === 429 ||
    (typeof status === 'number' && status >= 500)
  )
}

async function handleCsrfError(error: unknown): Promise<string | null> {
  if (!axios.isAxiosError(error)) {
    return null
  }

  // CORS / opaque failure — one more attempt
  if (error.response?.status === 0 || error.message?.includes('CORS')) {
    try {
      return await fetchMainCsrfToken()
    } catch {
      return null
    }
  }

  // 401/403 — clear stale cookie then retry once
  if (error.response?.status === 401 || error.response?.status === 403) {
    clearCsrfToken()
    try {
      return await fetchMainCsrfToken()
    } catch {
      return null
    }
  }

  // Timeout / transient: one retry (connect often saturates proxy behind check_delegation).
  if (isRetriableCsrfAxiosError(error)) {
    getLogger().debug('csrf', 'handleCsrfError', 'CSRF fetch retriable failure; retrying once', {
      code: error.code,
      status: error.response?.status,
      message: error.message,
    })
    try {
      return await fetchMainCsrfToken()
    } catch {
      return null
    }
  }

  return null
}

/**
 * 获取 CSRF Token
 * 在浏览器环境下从 cookie 中获取，在 SSR 环境下返回手动设置的 token
 * 如果 token 不存在，会自动从服务器获取（并发调用共享同一 in-flight Promise）
 */
export async function getCsrfToken(): Promise<string | null> {
  if (tokenPromise) {
    return tokenPromise
  }

  if (isBrowserDomAvailable()) {
    const token = readCsrfTokenFromDocumentCookie() ?? manualCsrfToken

    if (token) {
      return token
    }

    tokenPromise = fetchCsrfToken()
    try {
      return await tokenPromise
    } finally {
      tokenPromise = null
    }
  }

  return manualCsrfToken
}

/**
 * 手动设置 CSRF Token
 */
export function setCsrfToken(token: string | null): void {
  manualCsrfToken = token

  if (isBrowserDomAvailable() && token) {
    const sameSite = isSecureBrowserPage() ? 'SameSite=None; Secure' : 'SameSite=Lax'
    document.cookie = `${CSRF_COOKIE_NAME}=${token}; path=/; ${sameSite}`
  }
}

/**
 * 清空 CSRF Token（cookie + 内存）。
 * Does **not** null `tokenPromise` — that would orphan an in-flight GET and race a second
 * fetch behind `check_delegation`. Use {@link refreshToken} to force a new network fetch.
 */
export function clearCsrfToken(): void {
  if (isBrowserDomAvailable()) {
    document.cookie = `${CSRF_COOKIE_NAME}=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;`
  }

  manualCsrfToken = null

  getLogger().debug('csrf', 'clearCsrfToken', 'CSRF Token 已清空')
}

/**
 * 从 cookie 字符串中解析 CSRF Token（SSR）
 */
export function parseCsrfTokenFromCookieString(cookieStr: string): string | null {
  if (!cookieStr) {
    return null
  }

  const cookies = cookieStr.split(';')
  const csrfCookie = cookies.find((cookie) => cookie.trim().startsWith(`${CSRF_COOKIE_NAME}=`))
  return csrfCookie?.split('=')[1]?.trim() ?? null
}

export { fetchCsrfToken }

export async function fetchWithCsrf(url: RequestInfo, options: RequestInit = {}) {
  let token = await getCsrfToken()
  if (!token) {
    token = ''
  }
  return fetch(url, {
    ...options,
    headers: {
      ...(options.headers || {}),
      [CSRF_HEADER_NAME]: token,
    },
    credentials: 'include',
  })
}

/**
 * 强制刷新 CSRF Token。
 * Joins any in-flight fetch first so concurrent Permit2 / mount callers do not
 * orphan a pending request and race a second GET.
 */
export async function refreshToken(): Promise<string | null> {
  if (tokenPromise) {
    try {
      await tokenPromise
    } catch {
      /* continue to force refresh */
    }
  }

  clearCsrfToken()
  tokenPromise = null

  tokenPromise = fetchCsrfToken()
  try {
    return await tokenPromise
  } finally {
    tokenPromise = null
  }
}
