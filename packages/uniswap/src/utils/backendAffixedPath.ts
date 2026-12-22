import { isLoopbackHttpOrigin } from 'uniswap/src/utils/isLoopbackHttpOrigin'

/** Minimal page location used to decide whether loopback backend URLs can be served same-origin. */
export type BackendProxyPageLocation = { hostname: string; protocol?: string }

const LOOPBACK_HOST = /^(localhost|127\.0\.0\.1)$/i

function isHttpPageProtocol(protocol: string | undefined): boolean {
  return protocol === 'http:' || protocol === 'https:'
}

/**
 * CRA dev：浏览器页面 + backend base 为 loopback 时，返回同源相对 path，
 * 由 setupProxy 转发，避免 connect-src CSP 与跨端口绝对 URL。
 *
 * - loopback 页面（`localhost` / `127.0.0.1`）：同源。
 * - 其它 **http(s)** 页面（Tailscale Funnel、LAN IP 等经 dev server 反代）：同源。loopback 绝对 URL
 *   在这些页面上指向访问者自己的机器，且 HTTPS 页会被 mixed-content 拦截 → 请求无响应。
 * - 非 http(s) 页面（`chrome-extension://`）：保持绝对 loopback，否则 Challenge 打到 `chrome-extension://…/api`。
 *
 * @param pageHostname `window.location.hostname`；`undefined` 表示 SSR / RN / Node（保持绝对 backend URL）。
 * @param pageProtocol `window.location.protocol`；未提供时仅按 loopback 主机判断。
 */
export function shouldPreferSameOriginBackendProxy(
  pageHostname: string | undefined,
  pageProtocol?: string,
): boolean {
  if (!pageHostname) {
    return false
  }
  if (LOOPBACK_HOST.test(pageHostname)) {
    return true
  }
  return isHttpPageProtocol(pageProtocol)
}

export function resolveBackendAffixedPath(
  path: string,
  rawBackendBase: string,
  pageHostname: string | undefined,
  pageProtocol?: string,
): string {
  if (!rawBackendBase) {
    return ''
  }
  if (rawBackendBase === '/') {
    return path
  }
  const trimmed = rawBackendBase.replace(/\/$/, '')
  const loopbackBackend = isLoopbackHttpOrigin(trimmed)
  if (loopbackBackend && shouldPreferSameOriginBackendProxy(pageHostname, pageProtocol)) {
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

export function getDocumentProtocol(): string | undefined {
  if (typeof window === 'undefined' || !window.location?.protocol) {
    return undefined
  }
  return window.location.protocol
}

function getDocumentLocation(): BackendProxyPageLocation | undefined {
  const hostname = getDocumentHostname()
  if (!hostname) {
    return undefined
  }
  return { hostname, protocol: getDocumentProtocol() }
}

/**
 * When `.env` pins `http://127.0.0.1:4000/...` but the page is served elsewhere (`http://localhost:3000`,
 * Tailscale Funnel `https://*.ts.net:10000`, …), absolute loopback fetches are cross-origin / mixed content
 * and never reach the backend. Strip to path-only so setupProxy handles the request same-origin.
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
  if (!location || !shouldPreferSameOriginBackendProxy(location.hostname, location.protocol)) {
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
