/**
 * CRA dev：页面在 localhost / 127.0.0.1 且 backend base 为 loopback 时，返回同源相对 path，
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
  const loopbackBackend = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(trimmed)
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
