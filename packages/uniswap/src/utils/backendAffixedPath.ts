import { isLoopbackHttpOrigin } from 'uniswap/src/utils/isLoopbackHttpOrigin'

/**
 * CRA dev：浏览器页面 + backend base 为 loopback 时，返回同源相对 path，
 * 由 setupProxy 转发，避免 connect-src CSP 与跨端口绝对 URL。
 *
 * @param pageHostname `window.location.hostname`；`undefined` 表示 SSR / RN / Node（保持绝对 backend URL）。
 */

export function shouldPreferSameOriginBackendProxy(pageHostname: string | undefined): boolean {
  if (!pageHostname) {
    return false
  }
  return pageHostname === 'localhost' || pageHostname === '127.0.0.1'
}

export function resolveBackendAffixedPath(
  path: string,
  rawBackendBase: string,
  pageHostname: string | undefined,
): string {
  if (!rawBackendBase) {
    return ''
  }
  if (rawBackendBase === '/') {
    return path
  }
  const trimmed = rawBackendBase.replace(/\/$/, '')
  const loopbackBackend = isLoopbackHttpOrigin(trimmed)
  // Only strip to relative path on localhost pages (CRA setupProxy). Extension /
  // other hosts must keep absolute loopback URLs or Challenge hits chrome-extension://…/api.
  if (loopbackBackend && shouldPreferSameOriginBackendProxy(pageHostname)) {
    return path
  }
  return `${trimmed}${path}`
}

export function getDocumentHostname(): string | undefined {
  if (typeof window === 'undefined' || !window.location?.hostname) {
    return undefined
  }
  return window.location.hostname
}

const LOOPBACK_HOST = /^(localhost|127\.0\.0\.1)$/i

/**
 * When `.env` pins `http://127.0.0.1:4000/...` but the app runs on `http://localhost:3000`, fetches are
 * cross-origin and strict CSP (`default-src 'self'`) blocks them. Strip to path-only so setupProxy
 * handles the request same-origin.
 */
export function coerceLoopbackBackendUrlToSameOriginPath(url: string): string {
  if (!url.startsWith('http://') && !url.startsWith('https://')) {
    return url
  }
  if (typeof window === 'undefined' || !window.location?.hostname) {
    return url
  }
  if (!LOOPBACK_HOST.test(window.location.hostname)) {
    return url
  }
  try {
    const u = new URL(url)
    if (!LOOPBACK_HOST.test(u.hostname)) {
      return url
    }
    const path = `${u.pathname}${u.search}${u.hash}`
    return path.length > 0 ? path : '/'
  } catch {
    return url
  }
}
