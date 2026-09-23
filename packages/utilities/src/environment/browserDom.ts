/**
 * Browser DOM availability guards for CSR vs SSR/Node.
 * Centralizes `window` / `document` checks used by web utils (e.g. CSRF cookies).
 */

/** CRA / webpack-dev-server default listen port (`apps/web` `yarn start` / `PORT` unset). */
export const DEFAULT_WEB_DEV_SERVER_PORT = 3000

/** True when both `window` and `document` exist (in-browser CSR). */
export function isBrowserDomAvailable(): boolean {
  return typeof window !== 'undefined' && typeof document !== 'undefined'
}

/** `window.location.protocol === 'https:'` when `window` exists; otherwise `false`. */
export function isSecureBrowserPage(): boolean {
  return typeof window !== 'undefined' && window.location.protocol === 'https:'
}

/** True for loopback hostnames used by local web (`localhost` / IPv4 / IPv6). */
export function isLoopbackBrowserHostname(hostname: string): boolean {
  const h = hostname.trim().toLowerCase()
  return h === 'localhost' || h === '127.0.0.1' || h === '::1' || h === '[::1]'
}

type BrowserLocationPortHost = Pick<Location, 'hostname' | 'port'>

/**
 * True when the page is served from the default local web interface origin
 * (loopback + {@link DEFAULT_WEB_DEV_SERVER_PORT}), e.g. `http://localhost:3000`.
 */
export function isLocalWebDevServerPage(
  location: BrowserLocationPortHost = typeof window !== 'undefined' ? window.location : { hostname: '', port: '' },
): boolean {
  if (!isBrowserDomAvailable()) {
    return false
  }
  return (
    isLoopbackBrowserHostname(location.hostname) &&
    location.port === String(DEFAULT_WEB_DEV_SERVER_PORT)
  )
}

/** `requestIdleCallback` in browser CSR when supported; otherwise `setTimeout(0)`. */
export function scheduleIdleCallback(callback: () => void, timeoutMs = 2000): void {
  if (isBrowserDomAvailable() && 'requestIdleCallback' in window) {
    window.requestIdleCallback(callback, { timeout: timeoutMs })
    return
  }
  setTimeout(callback, 0)
}
