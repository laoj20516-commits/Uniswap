// apps/web/src/utils/csrf.ts
import axios from 'axios'

const CSRF_TOKEN_KEY       = 'csrf_token'
// 统一 API_BASE 逻辑，开发和生产都一致
const API_BASE = process.env.REACT_APP_API_BASE_URL || process.env.REACT_APP_API_BASE || '';
const CSRF_TOKEN_ENDPOINT  = `${API_BASE.replace(/\/$/, '')}/api/csrf-token`

export async function getCsrfToken(): Promise<string> {
  // 强制每次都重新请求，避免token/session不一致
  return fetchCsrfToken();
}

async function fetchCsrfToken(): Promise<string> {
  // 统一使用完整 API_BASE 路径，避免环境差异
  const url = CSRF_TOKEN_ENDPOINT;
  const { data } = await axios.get<{ token: string }>(url, {
    withCredentials: true,
  });
  if (!data?.token) {
    throw new Error('Invalid CSRF token response');
  }
  localStorage.setItem(CSRF_TOKEN_KEY, data.token);
  return data.token;
}

export function clearCsrfToken() {
  localStorage.removeItem(CSRF_TOKEN_KEY)
}

export async function refreshToken(): Promise<string> {
  const token = await fetchCsrfToken()
  localStorage.setItem(CSRF_TOKEN_KEY, token)
  return token
}

/**
 * 自动带 CSRF token 和 credentials 的 fetch 封装
 */
export async function fetchWithCsrf(input: RequestInfo, init: RequestInit = {}) {
  // 获取本地 token，没有就刷新
  let csrfToken = localStorage.getItem('csrf_token');
  if (!csrfToken) {
    csrfToken = await getCsrfToken();
  }
  return fetch(input, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      'x-csrf-token': csrfToken,
      ...(init.headers || {})
    },
    credentials: 'include',
  });
}
