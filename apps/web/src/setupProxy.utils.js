/* eslint-env node */
const path = require('path')

/**
 * Dev-server proxy helpers (see setupProxy.js). Kept pure for unit tests.
 */

/**
 * Absolute path to `apps/web/public/web` (same tree backend serves as `express.static('/web')`).
 * This module lives in `apps/web/src`; the mirror is `../public/web`, not `src/public/web`.
 *
 * @returns {string}
 */
function resolveAppsWebPublicWebDir() {
  return path.join(__dirname, '..', 'public', 'web')
}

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
 * Origin 头与「浏览器应打开的 dev URL」一致：优先 REACT_APP_DOMAIN / DOMAIN；否则若后端解析为
 * 127.0.0.1（与 {@link resolveConnectRpcV2Target} 默认一致）则用 http://127.0.0.1:{port}，与后端 IPv4 对齐。
 * @param {number} port - CRA PORT / webpack-dev-server（默认 3000）
 * @param {string} rawBackendBase - REACT_APP_BACKEND_BASE_URL || BACKEND_BASE_URL || ''
 * @returns {string}
 */
function resolveDevBrowserOrigin(port, rawBackendBase) {
  const fromDomain = (process.env.REACT_APP_DOMAIN || process.env.DOMAIN || '').trim().replace(/\/$/, '')
  if (fromDomain) {
    return fromDomain
  }
  const backendTarget = resolveConnectRpcV2Target(rawBackendBase ?? '')
  try {
    const u = new URL(backendTarget)
    if (u.hostname === '127.0.0.1') {
      return `http://127.0.0.1:${port}`
    }
  } catch {
    // ignore invalid URL
  }
  return `http://localhost:${port}`
}

/**
 * @param {string | undefined} value - process.env.SETUP_PROXY_SKIP_SSR_META
 * @returns {boolean}
 */
function shouldSkipSsrMeta(value) {
  return value === '1' || value === 'true'
}

/**
 * 与 apps/web/functions/explore/tokens|pools/[[index]].ts 一致：仅当存在 token/pool 地址（第二段 slug）时才走后端注入 meta。
 *
 * `app.use('/explore/pools', proxy)` 下 http-proxy-middleware 的 pathFilter 收到的是 **挂载点之后** 的 `req.url`
 *（如 `/ethereum` 或 `/ethereum/0x…`），不是完整 `/explore/pools/...`。至少两段才对应 `/:chain/:address`。
 *
 * @param {string} pathname - mount 之后的 path（可含 query，会 strip）
 * @returns {boolean}
 */
function shouldProxyExploreSsrMetaSuffixPathname(pathname) {
  const p = String(pathname || '').split('?')[0]
  const segs = p.split('/').filter(Boolean)
  return segs.length >= 2
}

const DEFAULT_GRAPHQL_HTTP_PATH = '/v1/graphql'

/**
 * @param {string | undefined} raw
 * @returns {string}
 */
function normalizeGraphqlHttpMountPath(raw) {
  if (raw === undefined) {
    return DEFAULT_GRAPHQL_HTTP_PATH
  }
  let p = String(raw).trim()
  if (p === '') {
    return DEFAULT_GRAPHQL_HTTP_PATH
  }
  if (!p.startsWith('/')) {
    p = `/${p}`
  }
  p = p.replace(/\/+$/, '')
  if (p === '' || p === '/') {
    return DEFAULT_GRAPHQL_HTTP_PATH
  }
  return p
}

/**
 * 与后端 `BACKEND_GRAPHQL_PATH`、`packages/uniswap` {@link getGraphqlHttpMountPath} 一致。
 * CRA：`REACT_APP_BACKEND_GRAPHQL_PATH`；可与根目录 `BACKEND_GRAPHQL_PATH` 共用。
 * @returns {string}
 */
function resolveDevGraphqlHttpMountPath() {
  const raw = process.env.REACT_APP_BACKEND_GRAPHQL_PATH || process.env.BACKEND_GRAPHQL_PATH
  return normalizeGraphqlHttpMountPath(raw)
}

/**
 * Redact WalletConnect `auth=` / long query from dev-server logs (privacy + shorter lines).
 * @param {string | undefined} url
 * @returns {string}
 */
function sanitizeWcRelayProxyRequestUrl(url) {
  if (url == null || typeof url !== 'string') {
    return ''
  }
  const q = url.indexOf('?')
  if (q === -1) {
    return url
  }
  return `${url.slice(0, q)}?[redacted]`
}

/**
 * @typedef {{
 *   windowStart: number
 *   immediateLogged: number
 *   suppressed: number
 *   lastCode?: string
 *   lastMessage?: string
 *   lastUrlSafe?: string
 * }} WcRelayProxyWsErrorLogState
 */

/**
 * @typedef {{ msg: string, meta?: Record<string, unknown> }} WcRelayProxyWsErrorConsoleCall
 */

/** Default throttle window for `/wc-relay` proxy error logs (ms). */
const WC_RELAY_PROXY_WS_ERROR_LOG_WINDOW_MS_DEFAULT = 10000
/** Default max full detail lines per window. */
const WC_RELAY_PROXY_WS_ERROR_LOG_MAX_DETAIL_DEFAULT = 3
/** Env: `SETUP_PROXY_WC_RELAY_LOG_WINDOW_MS` — clamped to this min (ms). */
const WC_RELAY_PROXY_WS_ERROR_LOG_WINDOW_MS_MIN = 500
/** Env: `SETUP_PROXY_WC_RELAY_LOG_WINDOW_MS` — clamped to this max (ms). */
const WC_RELAY_PROXY_WS_ERROR_LOG_WINDOW_MS_MAX = 3600000
/** Env: `SETUP_PROXY_WC_RELAY_LOG_MAX_DETAIL` — clamped to this min (inclusive). */
const WC_RELAY_PROXY_WS_ERROR_LOG_MAX_DETAIL_MIN = 0
/** Env: `SETUP_PROXY_WC_RELAY_LOG_MAX_DETAIL` — clamped to this max (inclusive). */
const WC_RELAY_PROXY_WS_ERROR_LOG_MAX_DETAIL_MAX = 50

/**
 * Parse optional positive integer from env-like string; invalid / empty → `defaultValue`.
 * @param {string | undefined} raw
 * @param {number} defaultValue
 * @param {number} minInclusive
 * @param {number} maxInclusive
 * @returns {number}
 */
function parseBoundedPositiveIntEnv(raw, defaultValue, minInclusive, maxInclusive) {
  if (raw === undefined || raw === null) {
    return defaultValue
  }
  const trimmed = String(raw).trim()
  if (trimmed === '') {
    return defaultValue
  }
  const n = Number.parseInt(trimmed, 10)
  if (!Number.isFinite(n) || n < 0) {
    return defaultValue
  }
  return Math.min(maxInclusive, Math.max(minInclusive, n))
}

/**
 * Read dev-server env for `/wc-relay` error log throttling (see `reduceWcRelayProxyWsErrorLog`).
 * - `SETUP_PROXY_WC_RELAY_LOG_WINDOW_MS` — throttle window length in ms (default 10000).
 * - `SETUP_PROXY_WC_RELAY_LOG_MAX_DETAIL` — max full `console.error` detail lines per window (default 3).
 *
 * @param {Record<string, string | undefined>} [env]
 * @returns {{ windowMs: number, maxImmediateLogsPerWindow: number }}
 */
function resolveWcRelayProxyWsErrorLogOptionsFromEnv(env) {
  const e = env && typeof env === 'object' ? env : {}
  const windowMs = parseBoundedPositiveIntEnv(
    e.SETUP_PROXY_WC_RELAY_LOG_WINDOW_MS,
    WC_RELAY_PROXY_WS_ERROR_LOG_WINDOW_MS_DEFAULT,
    WC_RELAY_PROXY_WS_ERROR_LOG_WINDOW_MS_MIN,
    WC_RELAY_PROXY_WS_ERROR_LOG_WINDOW_MS_MAX,
  )
  const maxImmediateLogsPerWindow = parseBoundedPositiveIntEnv(
    e.SETUP_PROXY_WC_RELAY_LOG_MAX_DETAIL,
    WC_RELAY_PROXY_WS_ERROR_LOG_MAX_DETAIL_DEFAULT,
    WC_RELAY_PROXY_WS_ERROR_LOG_MAX_DETAIL_MIN,
    WC_RELAY_PROXY_WS_ERROR_LOG_MAX_DETAIL_MAX,
  )
  return { windowMs, maxImmediateLogsPerWindow }
}

/**
 * Throttle `/wc-relay` WebSocket proxy error logs: first N per window stay verbose; further
 * errors increment a counter. On window rollover, emit one summary + reconnect/backoff hint if
 * anything was suppressed. Does not change proxy behavior — logging only.
 *
 * @param {WcRelayProxyWsErrorLogState | null} state
 * @param {{ code?: string, message?: string }} err
 * @param {string | undefined} reqUrl
 * @param {number} nowMs
 * @param {{ windowMs?: number, maxImmediateLogsPerWindow?: number }} [options]
 * @returns {{ nextState: WcRelayProxyWsErrorLogState, consoleCalls: WcRelayProxyWsErrorConsoleCall[] }}
 */
function reduceWcRelayProxyWsErrorLog(state, err, reqUrl, nowMs, options = {}) {
  const windowMs = options.windowMs ?? WC_RELAY_PROXY_WS_ERROR_LOG_WINDOW_MS_DEFAULT
  const maxImmediate = options.maxImmediateLogsPerWindow ?? WC_RELAY_PROXY_WS_ERROR_LOG_MAX_DETAIL_DEFAULT
  const urlSafe = sanitizeWcRelayProxyRequestUrl(reqUrl)
  const code = err?.code
  const message = err?.message

  /** @type {WcRelayProxyWsErrorConsoleCall[]} */
  const consoleCalls = []

  let s = state
  if (!s) {
    s = {
      windowStart: nowMs,
      immediateLogged: 0,
      suppressed: 0,
      lastCode: code,
      lastMessage: message,
      lastUrlSafe: urlSafe,
    }
  } else if (nowMs - s.windowStart >= windowMs) {
    if (s.suppressed > 0) {
      consoleCalls.push({
        msg: '[setupProxy] /wc-relay ws proxy error (throttled summary)',
        meta: {
          suppressedInWindow: s.suppressed,
          windowMs,
          lastCode: s.lastCode,
          lastMessage: s.lastMessage,
          url: s.lastUrlSafe,
        },
      })
      consoleCalls.push({
        msg:
          '[setupProxy] /wc-relay: many failures — let the WalletConnect client backoff (exponential) before reconnecting; check wss://relay.walletconnect.org (firewall/VPN); close extra tabs to ease WebSocket pressure (avoids DevTools "Insufficient resources").',
      })
    }
    s = {
      windowStart: nowMs,
      immediateLogged: 0,
      suppressed: 0,
      lastCode: code,
      lastMessage: message,
      lastUrlSafe: urlSafe,
    }
  }

  if (s.immediateLogged < maxImmediate) {
    const next = {
      ...s,
      immediateLogged: s.immediateLogged + 1,
      lastCode: code,
      lastMessage: message,
      lastUrlSafe: urlSafe,
    }
    consoleCalls.push({
      msg: '[setupProxy] /wc-relay ws proxy error:',
      meta: { code, message, url: urlSafe },
    })
    return { nextState: next, consoleCalls }
  }

  const next = {
    ...s,
    suppressed: s.suppressed + 1,
    lastCode: code ?? s.lastCode,
    lastMessage: message ?? s.lastMessage,
    lastUrlSafe: urlSafe || s.lastUrlSafe,
  }
  return { nextState: next, consoleCalls }
}

module.exports = {
  resolveAppsWebPublicWebDir,
  resolveConnectRpcV2Target,
  resolveDevBrowserOrigin,
  shouldSkipSsrMeta,
  shouldProxyExploreSsrMetaSuffixPathname,
  normalizeGraphqlHttpMountPath,
  resolveDevGraphqlHttpMountPath,
  sanitizeWcRelayProxyRequestUrl,
  reduceWcRelayProxyWsErrorLog,
  resolveWcRelayProxyWsErrorLogOptionsFromEnv,
}
