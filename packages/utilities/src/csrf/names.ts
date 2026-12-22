/**
 * CSRF cookie / header / path names shared by web, uniswap clients, and backend.
 * Keep these identical — token is issued by backend Set-Cookie + header only.
 */

/** Cookie name: `Set-Cookie: csrf-token=…` and axios `xsrfCookieName`. */
export const CSRF_COOKIE_NAME = 'csrf-token'

/** Header name (lowercase): request attach + response refresh. */
export const CSRF_HEADER_NAME = 'x-csrf-token'

/** Path segment / route suffix for bootstrap endpoints. */
export const CSRF_PATH_SEGMENT = 'csrf-token'

/** Route path relative to trading API mount (`/api/trading`). */
export const CSRF_ROUTE_PATH = `/${CSRF_PATH_SEGMENT}`

/**
 * Web `csrfClient` path with `baseURL: '/api'` → `/api/trading/csrf-token`.
 */
export const CSRF_TRADING_RELATIVE_PATH = `/trading/${CSRF_PATH_SEGMENT}`

/** Absolute bootstrap paths used by shared package clients. */
export const CSRF_API_LEGACY_PATH = `/api/${CSRF_PATH_SEGMENT}`
export const CSRF_TRADING_ABSOLUTE_PATH = `/api/trading/${CSRF_PATH_SEGMENT}`

/** True when URL is a CSRF bootstrap request (skip attaching CSRF header). */
export function urlLooksLikeCsrfTokenEndpoint(url: string): boolean {
  return url.includes(CSRF_ROUTE_PATH)
}
