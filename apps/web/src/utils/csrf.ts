// apps/web/src/utils/csrf.ts
import axios from 'axios'

const CSRF_TOKEN_KEY       = 'csrf_token'
const CSRF_TOKEN_ENDPOINT  = '/api/csrf-token'

export async function getCsrfToken(): Promise<string> {
  // 强制每次都重新请求，避免token/session不一致
  return fetchCsrfToken();
}

async function fetchCsrfToken(): Promise<string> {
  const { data } = await axios.get<{ token: string }>(CSRF_TOKEN_ENDPOINT, {
    withCredentials: true,
  })
  if (!data?.token) {
    throw new Error('Invalid CSRF token response')
  }
  localStorage.setItem(CSRF_TOKEN_KEY, data.token)
  return data.token
}

export function clearCsrfToken() {
  localStorage.removeItem(CSRF_TOKEN_KEY)
}

export async function refreshToken(): Promise<string> {
  const token = await fetchCsrfToken()
  localStorage.setItem(CSRF_TOKEN_KEY, token)
  return token
}
