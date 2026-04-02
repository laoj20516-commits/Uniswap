/* eslint-env node */
/**
 * Dev-server proxy helpers (see setupProxy.js). Kept pure for unit tests.
 */

/**
 * @param {string | undefined} rawBackendBase - REACT_APP_BACKEND_BASE_URL || BACKEND_BASE_URL || ''
 * @returns {string}
 */
function resolveConnectRpcV2Target(rawBackendBase) {
  const raw = rawBackendBase ?? ''
  if (!/^https?:\/\//i.test(raw)) {
    return 'http://127.0.0.1:4000'
  }
  const trimmed = raw.replace(/\/$/, '')
  // Prefer IPv4 loopback for the dev proxy: on Windows, `localhost` can resolve to ::1 while the
  // backend listens on IPv4 only, so connects hang until clients (e.g. Statsig) hit their timeout.
  return trimmed.replace(/^(https?:\/\/)localhost(?=:|\/|$)/i, '$1127.0.0.1')
}

/**
 * @param {string | undefined} value - process.env.SETUP_PROXY_SKIP_SSR_META
 * @returns {boolean}
 */
function shouldSkipSsrMeta(value) {
  return value === '1' || value === 'true'
}

module.exports = {
  resolveConnectRpcV2Target,
  shouldSkipSsrMeta,
}
