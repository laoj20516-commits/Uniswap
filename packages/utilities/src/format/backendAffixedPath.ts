import { isLoopbackHttpOrigin } from 'utilities/src/format/isLoopbackHttpOrigin'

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
  if (loopbackBackend && pageHostname) {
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

/** Minimal page location used to decide whether loopback backend URLs can be served same-origin. */
export type BackendProxyPageLocation = { hostname: string; protocol?: string }

function getDocumentLocation(): BackendProxyPageLocation | undefined {
  if (typeof window === 'undefined' || !window.location?.hostname) {
    return undefined
  }
  return { hostname: window.location.hostname, protocol: window.location.protocol || undefined }
}

/**
 * When `.env` pins `http://127.0.0.1:4000/...` but the page is served elsewhere (`http://localhost:3000`,
 * Tailscale Funnel `https://*.ts.net:10000`, LAN IP, …), absolute loopback fetches are cross-origin /
 * mixed content and never reach the backend. Strip to path-only so setupProxy handles the request
 * same-origin. Non-http(s) pages (`chrome-extension://`) keep the absolute URL.
 *
 * @param location defaults to `window.location`; `undefined` (SSR / RN) keeps the URL unchanged.
 */
export function coerceLoopbackBackendUrlToSameOriginPath(
  url: string,
  location: BackendProxyPageLocation | undefined = getDocumentLocation(),
): string {
  if (!url.startsWith('http://') && !url.startsWith('https://')) {
    return url
  }
  if (!location) {
    return url
  }
  const sameOriginProxyPage =
    LOOPBACK_HOST.test(location.hostname) || location.protocol === 'http:' || location.protocol === 'https:'
  if (!sameOriginProxyPage) {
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
