/**
 * CSRF Token 相关工具函数
 * 提供了获取和设置 CSRF Token 的方法，兼容 CSR 和 SSR 环境
 */

import axios from 'axios';

const CSRF_TOKEN_KEY = 'csrf_token';
const CSRF_TOKEN_ENDPOINT = '/api/csrf-token';

let csrfTokenPromise: Promise<string> | null = null;

/**
 * 获取 CSRF Token
 * 优先从内存中获取，如果不存在则从服务器获取
 */
export async function getCsrfToken(): Promise<string> {
  // 如果已经有正在进行的请求，直接返回该请求的结果
  if (csrfTokenPromise) {
    return csrfTokenPromise;
  }

  // 从内存中获取
  const token = localStorage.getItem(CSRF_TOKEN_KEY);
  if (token) {
    return token;
  }

  // 从服务器获取新的 token
  csrfTokenPromise = fetchCsrfToken();
  try {
    const newToken = await csrfTokenPromise;
    return newToken;
  } finally {
    csrfTokenPromise = null;
  }
}

/**
 * 从服务器获取新的 CSRF Token
 */
async function fetchCsrfToken(): Promise<string> {
  try {
    const response = await axios.get(CSRF_TOKEN_ENDPOINT, {
      withCredentials: true
    });

    const token = response.data.token;
    if (!token) {
      throw new Error('Invalid CSRF token response');
    }

    // 保存到本地存储
    localStorage.setItem(CSRF_TOKEN_KEY, token);
    return token;
  } catch (error) {
    throw new Error(`Failed to fetch CSRF token: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/**
 * 清除 CSRF Token
 */
export function clearCsrfToken(): void {
  localStorage.removeItem(CSRF_TOKEN_KEY);
  csrfTokenPromise = null;
}

/**
 * 从 cookie 字符串中解析 CSRF Token
 * 适用于 SSR 环境，可从 ctx.req.headers.cookie 解析
 * @param cookieStr 完整的 cookie 字符串
 * @returns CSRF Token 或 null
 */
export function parseCsrfTokenFromCookieString(cookieStr: string): string | null {
  if (!cookieStr) return null;

  const cookies = cookieStr.split(';');
  const csrfCookie = cookies.find(cookie => cookie.trim().startsWith('csrf-token='));
  return csrfCookie?.split('=')[1]?.trim() ?? null;
}

// 注意：所有函数已通过 export function 导出，不需要再次导出
// export {
//   getCsrfToken,
//   setCsrfToken,
//   parseCsrfTokenFromCookieString,
//   clearCsrfToken,
// };
