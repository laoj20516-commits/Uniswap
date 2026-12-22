/**
 * Playwright webServer probes use `getProxyForUrl` (see playwright-core network.js).
 * Repo `.env.local` often sets HTTP_PROXY for Clash; without NO_PROXY, GET
 * http://127.0.0.1:4000/health goes through the proxy, may return 400, and
 * `isURLAvailable` treats 2xx–3xx as "already used" when reuseExistingServer=false.
 */
const LOOPBACK_NO_PROXY_HOSTS = ['127.0.0.1', 'localhost', '::1', '0.0.0.0']

/** @returns {void} */
export function ensurePlaywrightLoopbackBypassesProxy() {
  const existing = (process.env.NO_PROXY || process.env.no_proxy || '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)
  const merged = [...existing, ...LOOPBACK_NO_PROXY_HOSTS]
  const unique = [...new Set(merged)]
  const value = unique.join(',')
  process.env.NO_PROXY = value
  process.env.no_proxy = value
}
