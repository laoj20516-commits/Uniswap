/* eslint-env node */
const fs = require('fs')
const path = require('path')
const { buildE2eTraceIngestSummary } = require(
  path.join(__dirname, '../../../packages/utilities/src/e2e/buildSummary.cjs'),
)

/**
 * Dev-server proxy helpers (see setupProxy.js). Kept pure for unit tests.
 */

/**
 * Aligned with `isNodeDevelopmentEnv` in `cracoNodeEnv.cjs` / `utilities/src/environment/nodeProcessEnv.ts`.
 * setupProxy runs in Node (webpack-dev-server), not the browser bundle.
 */
const {
  isNodeDevelopmentEnv,
  isNodeProductionEnv,
} = require('../cracoNodeEnv.cjs')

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
    try {
      const u = new URL(fromDomain)
      // Single browser origin: localhost (not 127.0.0.1) for WebAuthn rpId + Playwright E2E parity.
      if (u.hostname === '127.0.0.1') {
        return `http://localhost:${u.port || port}`
      }
    } catch {
      // ignore invalid URL
    }
    return fromDomain
  }
  const backendTarget = resolveConnectRpcV2Target(rawBackendBase ?? '')
  try {
    const u = new URL(backendTarget)
    if (u.hostname === '127.0.0.1' || u.hostname === 'localhost') {
      return `http://localhost:${port}`
    }
  } catch {
    // ignore invalid URL
  }
  return `http://localhost:${port}`
}

/**
 * Origin to forward to the backend: the browser's own http(s) Origin (e.g. a Tailscale Funnel host),
 * else the dev browser origin. Non-web origins (chrome-extension://, missing, malformed) use the fallback.
 * @param {string | string[] | undefined} incomingOrigin - `req.headers.origin`
 * @param {string} fallbackOrigin - {@link resolveDevBrowserOrigin}
 * @returns {string}
 */
function resolveForwardedBrowserOrigin(incomingOrigin, fallbackOrigin) {
  if (typeof incomingOrigin !== 'string' || incomingOrigin.trim() === '') {
    return fallbackOrigin
  }
  try {
    const u = new URL(incomingOrigin.trim())
    if (u.protocol === 'http:' || u.protocol === 'https:') {
      return u.origin
    }
  } catch {
    // malformed Origin → fallback
  }
  return fallbackOrigin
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

/** GitHub raw token logos: fail fast when upstream is blocked/slow (avoid multi-minute 504). */
const GITHUB_RAW_ASSET_PROXY_TIMEOUT_MS = 30000

const WEB_STATIC_MOUNT_PREFIX = '/web'

/**
 * Top-level `apps/web/public/web` directory names without dots (HPM mount-stripped paths).
 * Host-style roots (e.g. token-icons.s3.amazonaws.com) are accepted when the first segment contains `.`.
 */
const WEB_MIRROR_DIR_ROOTS_WITHOUT_DOT = new Set(['contract-logos', 'landing-assets', 'token-logos'])

/**
 * Whether a mount-stripped pathname (no `/web/` prefix) belongs on the `/web` static mirror mount.
 *
 * @param {string} pathname
 * @returns {boolean}
 */
function isWebMirrorMountStrippedPathname(pathname) {
  const rel = pathname.startsWith('/') ? pathname.slice(1) : pathname
  if (!rel || rel.includes('..')) {
    return false
  }
  const firstSegment = rel.split('/')[0]
  if (!firstSegment) {
    return false
  }
  if (firstSegment.includes('.')) {
    return true
  }
  return WEB_MIRROR_DIR_ROOTS_WITHOUT_DOT.has(firstSegment)
}

/**
 * Normalize `/web` static request path whether or not the mount prefix is present on req.url.
 *
 * @param {string | undefined} reqUrl
 * @returns {string | null}
 */
function normalizeWebStaticRequestPathname(reqUrl) {
  const pathname = (reqUrl || '').split('?')[0]
  if (!pathname || pathname === WEB_STATIC_MOUNT_PREFIX || pathname === `${WEB_STATIC_MOUNT_PREFIX}/`) {
    return null
  }
  if (pathname.startsWith(`${WEB_STATIC_MOUNT_PREFIX}/`)) {
    const rel = pathname.slice(`${WEB_STATIC_MOUNT_PREFIX}/`.length)
    if (!rel || rel.includes('..')) {
      return null
    }
    return pathname
  }
  // http-proxy-middleware mounted at /web strips the prefix from req.url.
  if (pathname.startsWith('/') && isWebMirrorMountStrippedPathname(pathname)) {
    return `${WEB_STATIC_MOUNT_PREFIX}${pathname}`
  }
  return null
}

/**
 * Resolve an on-disk file for a `/web` mirror request.
 *
 * @param {string | undefined} reqUrl
 * @param {string} publicWebRoot
 * @returns {string | null} absolute file path
 */
function resolveWebStaticLocalAbsolutePath(reqUrl, publicWebRoot) {
  try {
    const pathname = normalizeWebStaticRequestPathname(reqUrl)
    if (!pathname) {
      return null
    }
    const rel = pathname.slice(`${WEB_STATIC_MOUNT_PREFIX}/`.length)
    const abs = path.join(publicWebRoot, rel)
    if (fs.existsSync(abs) && fs.statSync(abs).isFile()) {
      return abs
    }
  } catch {
    // ignore
  }
  return null
}

/**
 * WDS bypass pathname when a local mirror file exists under `apps/web/public/web`.
 *
 * @param {string | undefined} reqUrl
 * @param {string} publicWebRoot
 * @returns {string | false}
 */
function resolveWebStaticProxyLocalBypassPathname(reqUrl, publicWebRoot) {
  const pathname = normalizeWebStaticRequestPathname(reqUrl)
  if (!pathname) {
    return false
  }
  return resolveWebStaticLocalAbsolutePath(reqUrl, publicWebRoot) ? pathname : false
}

const GITHUB_RAW_MOUNT_PREFIX = '/web/raw.githubusercontent.com'

/**
 * Normalize logo request path whether or not the mount prefix is present on req.url.
 *
 * @param {string | undefined} reqUrl
 * @returns {string | null}
 */
function normalizeGithubRawRequestPathname(reqUrl) {
  const pathname = (reqUrl || '').split('?')[0]
  if (pathname.startsWith(`${GITHUB_RAW_MOUNT_PREFIX}/`)) {
    return pathname
  }
  // http-proxy-middleware mounted at /web/raw.githubusercontent.com strips the prefix from req.url.
  if (pathname.startsWith('/Uniswap/') || pathname.startsWith('/uniswap/')) {
    return `${GITHUB_RAW_MOUNT_PREFIX}${pathname}`
  }
  return null
}

/**
 * Resolve an on-disk logo for a GitHub raw mirror request (raw mirror tree, then token-icons mirror).
 *
 * @param {string | undefined} reqUrl
 * @param {string} publicWebRoot
 * @returns {string | null} absolute file path
 */
function resolveGithubRawLocalAbsolutePath(reqUrl, publicWebRoot) {
  try {
    const pathname = normalizeGithubRawRequestPathname(reqUrl)
    if (!pathname) {
      return null
    }
    const rel = pathname.slice(`${GITHUB_RAW_MOUNT_PREFIX}/`.length)
    if (!rel || rel.includes('..')) {
      return null
    }
    const rawAbs = path.join(publicWebRoot, 'raw.githubusercontent.com', rel)
    if (fs.existsSync(rawAbs) && fs.statSync(rawAbs).isFile()) {
      return rawAbs
    }

    const addressMatch = pathname.match(/\/assets\/(0x[a-fA-F0-9]{40})\/logo\.png$/i)
    if (addressMatch?.[1]) {
      const iconsDir = path.join(publicWebRoot, 'token-icons.s3.amazonaws.com')
      const addr = addressMatch[1].toLowerCase()
      for (const ext of ['.png', '.svg', '.jpg', '.jpeg', '.webp']) {
        const candidate = path.join(iconsDir, `${addr}${ext}`)
        if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
          return candidate
        }
      }
    }
  } catch {
    // ignore
  }
  return null
}

/**
 * WDS bypass pathname when a local mirror file exists (see resolveGithubRawLocalAbsolutePath).
 *
 * @param {string | undefined} reqUrl
 * @param {string} publicWebRoot
 * @returns {string | false}
 */
function resolveGithubRawProxyLocalBypassPathname(reqUrl, publicWebRoot) {
  const pathname = normalizeGithubRawRequestPathname(reqUrl)
  if (!pathname) {
    return false
  }
  return resolveGithubRawLocalAbsolutePath(reqUrl, publicWebRoot) ? pathname : false
}

/** Opt-in live GitHub fetch in dev (`REACT_APP_FETCH_GITHUB_RAW=1`); default is local/404 only. */
function shouldFetchGithubRawUpstreamInDev(env = process.env) {
  return env.REACT_APP_FETCH_GITHUB_RAW === '1'
}

/**
 * Dev proxy log fields for HTTP request bodies.
 * `http-proxy-middleware` streams the raw body to the upstream; it does not populate `req.body`
 * unless an earlier Express body parser ran (we intentionally do not parse GraphQL/ConnectRPC bodies).
 *
 * @param {import('http').IncomingMessage & { method?: string, headers?: Record<string, string | string[] | undefined> }} req
 * @returns {{ bodyForwarding: 'stream', requestBodyBytes: number | null, hasRequestBody: boolean | null }}
 */
function resolveDevProxyRequestBodyLogFields(req) {
  const headers = req?.headers && typeof req.headers === 'object' ? req.headers : {}
  const rawLen = headers['content-length']
  let requestBodyBytes = null
  if (rawLen != null && String(rawLen).trim() !== '') {
    const parsed = Number.parseInt(String(rawLen), 10)
    if (Number.isFinite(parsed) && parsed >= 0) {
      requestBodyBytes = parsed
    }
  }

  const transferEncoding = headers['transfer-encoding']
  const hasChunkedBody =
    typeof transferEncoding === 'string' && transferEncoding.toLowerCase().includes('chunked')
  const method = String(req?.method || 'GET').toUpperCase()

  let hasRequestBody = false
  if (requestBodyBytes != null) {
    hasRequestBody = requestBodyBytes > 0
  } else if (hasChunkedBody) {
    hasRequestBody = true
  } else if (method === 'POST' || method === 'PUT' || method === 'PATCH') {
    hasRequestBody = null
  }

  return {
    bodyForwarding: 'stream',
    requestBodyBytes,
    hasRequestBody,
  }
}

/**
 * Optional GraphQL operation metadata from client headers (Datadog / Apollo transport).
 *
 * @param {import('http').IncomingMessage & { headers?: Record<string, string | string[] | undefined> }} req
 * @returns {{ graphqlOperation?: string, graphqlOperationType?: string }}
 */
function resolveDevProxyGraphqlOperationLogFields(req) {
  const headers = req?.headers && typeof req.headers === 'object' ? req.headers : {}
  const operation = headers['_dd-custom-header-graph-ql-operation-name']
  const operationType = headers['_dd-custom-header-graph-ql-operation-type']
  /** @type {{ graphqlOperation?: string, graphqlOperationType?: string }} */
  const fields = {}
  if (typeof operation === 'string' && operation.trim() !== '') {
    fields.graphqlOperation = operation
  }
  if (typeof operationType === 'string' && operationType.trim() !== '') {
    fields.graphqlOperationType = operationType
  }
  return fields
}

/** @typedef {'off' | 'compact' | 'verbose'} DevProxyLogMode */

/**
 * Dev proxy request-log verbosity.
 * - `off` — no per-request logs
 * - `compact` — one scan-friendly line per request (default for Playwright E2E)
 * - `verbose` — multi-field object dump (default for local `yarn start`)
 *
 * @param {NodeJS.ProcessEnv} [env]
 * @returns {DevProxyLogMode}
 */
function resolveDevProxyLogModeFromEnv(env = process.env) {
  const e = env && typeof env === 'object' ? env : {}
  const raw = String(e.SETUP_PROXY_LOG ?? '').trim().toLowerCase()
  if (raw === '0' || raw === 'off' || raw === 'false' || raw === 'none') {
    return 'off'
  }
  if (raw === 'verbose' || raw === 'debug' || raw === 'full') {
    return 'verbose'
  }
  if (raw === 'compact' || raw === '1' || raw === 'true' || raw === 'on') {
    return 'compact'
  }
  const isPlaywrightE2e =
    String(e.PLAYWRIGHT_E2E ?? '').trim() === '1' ||
    String(e.REACT_APP_PLAYWRIGHT_E2E ?? '').trim() === '1'
  return isPlaywrightE2e ? 'compact' : 'verbose'
}

/**
 * ConnectRPC RPC method from `/v2/{service}/{Method}` (mount-stripped or full path).
 *
 * @param {string | undefined} pathOrUrl
 * @returns {string | null}
 */
function resolveDevProxyConnectRpcRpcLabel(pathOrUrl) {
  const pathOnly = String(pathOrUrl || '').split('?')[0]
  const match = pathOnly.match(/\/v2\/[^/]+\/([^/?#]+)/i)
  return match?.[1] ?? null
}

/**
 * @param {{ bodyForwarding: 'stream', requestBodyBytes: number | null, hasRequestBody: boolean | null }} bodyFields
 * @returns {string}
 */
function formatDevProxyRequestBodySuffix(bodyFields) {
  const { requestBodyBytes, hasRequestBody, bodyForwarding } = bodyFields
  if (hasRequestBody === true) {
    if (requestBodyBytes != null) {
      return `body=${requestBodyBytes}B ${bodyForwarding}`
    }
    return `body=chunked ${bodyForwarding}`
  }
  if (hasRequestBody === null) {
    return `body=unknown ${bodyForwarding}`
  }
  return 'no body'
}

/**
 * Single-line dev proxy access log (compact mode).
 *
 * @param {{
 *   routeLabel: string
 *   req: import('http').IncomingMessage & { method?: string, url?: string, path?: string, originalUrl?: string, headers?: Record<string, string | string[] | undefined> }
 *   targetUrl: string
 *   graphqlHttpPath?: string
 *   extraFields?: Record<string, unknown>
 * }} input
 * @returns {string}
 */
function formatDevProxyHttpRequestLogLine(input) {
  const { routeLabel, req, targetUrl, graphqlHttpPath = '/v1/graphql', extraFields = {} } = input
  const method = String(req?.method || 'GET').toUpperCase()
  const pathOnly = String(req?.originalUrl || req?.url || req?.path || '').split('?')[0] || '/'
  const bodySuffix = formatDevProxyRequestBodySuffix(resolveDevProxyRequestBodyLogFields(req))

  if (routeLabel === graphqlHttpPath || pathOnly === graphqlHttpPath) {
    const gql = {
      ...resolveDevProxyGraphqlOperationLogFields(req),
      ...extraFields,
    }
    const op =
      typeof gql.graphqlOperation === 'string' && gql.graphqlOperation.trim() !== ''
        ? ` | ${gql.graphqlOperation}${
            typeof gql.graphqlOperationType === 'string' && gql.graphqlOperationType.trim() !== ''
              ? ` ${gql.graphqlOperationType}`
              : ''
          }`
        : ''
    return `[setupProxy] GraphQL ${method} ${graphqlHttpPath} → ${targetUrl} | ${bodySuffix}${op}`
  }

  if (routeLabel === '/v2' || pathOnly.startsWith('/v2/')) {
    const rpc = resolveDevProxyConnectRpcRpcLabel(pathOnly || targetUrl)
    const detail = rpc || pathOnly
    return `[setupProxy] ConnectRPC ${method} ${detail} → ${targetUrl} | ${bodySuffix}`
  }

  if (routeLabel === '/v1/statsig-proxy' || pathOnly.startsWith('/v1/statsig-proxy')) {
    return `[setupProxy] Statsig ${method} /v1/statsig-proxy → ${targetUrl} | ${bodySuffix}`
  }

  if (routeLabel === '/api' || routeLabel === '/api/rpc' || pathOnly.startsWith('/api/')) {
    const apiPath = pathOnly.startsWith('/api')
      ? pathOnly
      : `/api${pathOnly.startsWith('/') ? pathOnly : `/${pathOnly}`}`
    return `[setupProxy] API ${method} ${apiPath} → ${targetUrl} | ${bodySuffix}`
  }

  if (routeLabel.includes('SSR meta')) {
    return `[setupProxy] SSR ${method} ${pathOnly} → ${targetUrl} | ${bodySuffix}`
  }

  return `[setupProxy] ${routeLabel} ${method} ${pathOnly} → ${targetUrl} | ${bodySuffix}`
}

/**
 * @param {{ routeLabel: string, req: import('http').IncomingMessage & { method?: string, url?: string, path?: string, originalUrl?: string, headers?: Record<string, string | string[] | undefined> }, targetWsUrl: string }} input
 * @returns {string}
 */
function formatDevProxyWsUpgradeLogLine(input) {
  const { routeLabel, req, targetWsUrl } = input
  const pathOnly = String(req?.originalUrl || req?.url || req?.path || routeLabel).split('?')[0]
  const protocol = req?.headers?.['sec-websocket-protocol']
  const protocolSuffix =
    typeof protocol === 'string' && protocol.trim() !== '' ? ` | protocol=${protocol}` : ''
  return `[setupProxy] WS ${pathOnly} → ${targetWsUrl}${protocolSuffix}`
}

/**
 * @param {{
 *   mode: DevProxyLogMode
 *   backendOrigin: string
 *   graphqlHttpPath: string
 *   devBrowserOrigin: string
 *   devRpcStubUrl?: string
 * }} input
 * @returns {string[]}
 */
/**
 * @param {NodeJS.ProcessEnv} [env]
 * @returns {boolean}
 */
function isPlaywrightE2eEnv(env = process.env) {
  const e = env && typeof env === 'object' ? env : {}
  return (
    String(e.PLAYWRIGHT_E2E ?? '').trim() === '1' ||
    String(e.REACT_APP_PLAYWRIGHT_E2E ?? '').trim() === '1'
  )
}

/**
 * Paths like `/explore/tokens/ethereum/%PUBLIC_URL%/legacy-path-redirect.js` occur when the browser
 * loads unprocessed `public/index.html` (webpack still compiling). Rewrite to the public asset path.
 * Also accept browser-encoded `%25PUBLIC_URL%25` (same relative resolution).
 *
 * @param {string | undefined} urlPath
 * @returns {string | null}
 */
function resolveUnprocessedPublicUrlAssetPath(urlPath) {
  const pathOnly = String(urlPath || '').split('?')[0]
  // Prefer encoded form first so we do not partially match inside `%25PUBLIC_URL%25`.
  const markers = ['%25PUBLIC_URL%25', '%PUBLIC_URL%']
  for (const marker of markers) {
    const idx = pathOnly.indexOf(marker)
    if (idx === -1) {
      continue
    }
    const suffix = pathOnly.slice(idx + marker.length)
    if (!suffix || suffix === '/') {
      return '/'
    }
    return suffix.startsWith('/') ? suffix : `/${suffix}`
  }
  return null
}

/**
 * @returns {import('express').RequestHandler}
 */
function rewriteUnprocessedPublicUrlMiddleware() {
  return (req, _res, next) => {
    const raw = req.originalUrl || req.url || ''
    if (!raw.includes('PUBLIC_URL')) {
      next()
      return
    }
    const query = raw.includes('?') ? raw.slice(raw.indexOf('?')) : ''
    const rewritten = resolveUnprocessedPublicUrlAssetPath(raw)
    if (!rewritten) {
      next()
      return
    }
    // Express caches parseurl(req) on `_parsedUrl` — clear so Layer.match uses the rewrite
    // (otherwise `/explore/.../%PUBLIC_URL%/…` still hits `:param` decode → URIError).
    req.url = `${rewritten}${query}`
    req.originalUrl = `${rewritten}${query}`
    delete req._parsedUrl
    delete req._parsedOriginalUrl
    next()
  }
}

/**
 * Per-upstream timeout for `/__dev/e2e-ready` (health + explore + webpack `/` + deep TDP).
 * Handler worst case ≈ 4× this; Playwright `probeHttpOk` attempt budget must exceed that.
 */
const DEV_E2E_READY_UPSTREAM_FETCH_TIMEOUT_MS = 3000

/**
 * Sample deep TDP path Playwright uses (UNI mainnet). Matches setupProxy SSR meta proxy + browser `page.goto`.
 * @type {string}
 */
const DEV_E2E_DEEP_TDP_PROBE_PATH =
  '/explore/tokens/ethereum/0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984'

/**
 * Webpack-processed SPA shell — not CRA `public/index.html` (literal `%PUBLIC_URL%`).
 *
 * @param {string} html
 * @returns {boolean}
 */
function isProcessedSpaIndexHtml(html) {
  if (!html || typeof html !== 'string' || html.length <= 100) {
    return false
  }
  if (html.includes('%PUBLIC_URL%')) {
    return false
  }
  return html.includes('id="root"') || html.includes("id='root'")
}

/**
 * @param {(url: string, init?: RequestInit) => Promise<Response>} fetchImpl
 * @param {string} healthUrl
 * @param {number} [timeoutMs]
 */
async function fetchWithOptionalTimeout(
  fetchImpl,
  healthUrl,
  timeoutMs = DEV_E2E_READY_UPSTREAM_FETCH_TIMEOUT_MS,
) {
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    return fetchImpl(healthUrl, { signal: AbortSignal.timeout(timeoutMs) })
  }
  if (typeof AbortController !== 'undefined') {
    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs)
    try {
      return await fetchImpl(healthUrl, { signal: controller.signal })
    } finally {
      clearTimeout(timeoutId)
    }
  }
  return fetchImpl(healthUrl)
}

/**
 * CRA must serve webpack-processed `/` (no literal `%PUBLIC_URL%`). Raw `public/index.html` breaks SPA + SSR routes.
 *
 * @param {string} devBrowserOrigin
 * @param {(url: string, init?: RequestInit) => Promise<Response>} fetchImpl
 * @param {string} probePath
 * @returns {Promise<boolean>}
 */
async function isWebpackDevSpaHtmlReadyAtPath(devBrowserOrigin, fetchImpl, probePath) {
  const origin = String(devBrowserOrigin || '').replace(/\/$/, '')
  const pathOnly = String(probePath || '/').startsWith('/') ? probePath : `/${probePath}`
  if (!origin) {
    return false
  }
  try {
    const response = await fetchWithOptionalTimeout(fetchImpl, `${origin}${pathOnly}`)
    if (!response.ok) {
      return false
    }
    const html = await response.text()
    return isProcessedSpaIndexHtml(html)
  } catch {
    return false
  }
}

/**
 * @param {string} devBrowserOrigin
 * @param {(url: string, init?: RequestInit) => Promise<Response>} fetchImpl
 * @returns {Promise<boolean>}
 */
async function isWebpackDevEntryHtmlReady(devBrowserOrigin, fetchImpl) {
  return isWebpackDevSpaHtmlReadyAtPath(devBrowserOrigin, fetchImpl, '/')
}

/**
 * Deep TDP routes hit setupProxy SSR meta → backend `fetchIndexHtml()` (not webpack historyApiFallback alone).
 * Probe the same path Playwright uses so `%PUBLIC_URL%` regressions fail readiness before tests run.
 *
 * @param {string} devBrowserOrigin
 * @param {(url: string, init?: RequestInit) => Promise<Response>} fetchImpl
 * @returns {Promise<boolean>}
 */
async function isWebpackDevDeepTdpRouteHtmlReady(devBrowserOrigin, fetchImpl) {
  return isWebpackDevSpaHtmlReadyAtPath(devBrowserOrigin, fetchImpl, DEV_E2E_DEEP_TDP_PROBE_PATH)
}

/**
 * Playwright webServer readiness: backend `/health` 200 AND webpack entry HTML (no `%PUBLIC_URL%`)
 * AND deep TDP HTML (SSR meta path) AND Anvil `/ready` (mainnet prepare + fork-state conformance when enabled).
 *
 * @param {{ backendOrigin: string, devBrowserOrigin: string, anvilReadyUrl?: string }} input
 * @param {(url: string, init?: RequestInit) => Promise<Response>} [fetchImpl]
 * @returns {(req: import('express').Request, res: import('express').Response) => Promise<void>}
 */
function createDevE2eReadyHandler(input, fetchImpl = global.fetch) {
  const backendOrigin = String(input?.backendOrigin || '').replace(/\/$/, '')
  const devBrowserOrigin = String(input?.devBrowserOrigin || '').replace(/\/$/, '')
  const healthUrl = `${backendOrigin}/health`
  const exploreHealthUrl = `${backendOrigin}/health/explore`
  const anvilReadyUrl = String(input?.anvilReadyUrl || resolveAnvilE2eReadyUrlFromEnv()).replace(/\/$/, '')

  return async (req, res) => {
    if (String(req.method || 'GET').toUpperCase() !== 'GET') {
      res.status(405).json({ error: 'Method Not Allowed', allow: ['GET'] })
      return
    }
    if (!isPlaywrightE2eEnv(process.env)) {
      res.status(503).json({ ok: false, status: 'not_playwright_e2e' })
      return
    }
    /** @type {Record<string, unknown>} */
    const stages = {
      backend: 'pending',
      explore: 'pending',
      frontend: 'pending',
      anvil: 'pending',
    }
    try {
      const healthResponse = await fetchWithOptionalTimeout(fetchImpl, healthUrl)
      if (!healthResponse.ok) {
        stages.backend = 'not_ready'
        res.status(503).json({
          ok: false,
          status: 'backend_not_ready',
          backend: backendOrigin,
          healthStatus: healthResponse.status,
          stages,
        })
        return
      }
      stages.backend = 'ready'

      const exploreHealthResponse = await fetchWithOptionalTimeout(fetchImpl, exploreHealthUrl)
      if (!exploreHealthResponse.ok) {
        stages.explore = 'warmup_pending'
        res.status(503).json({
          ok: false,
          status: 'explore_warmup_pending',
          backend: backendOrigin,
          exploreHealthStatus: exploreHealthResponse.status,
          stages,
        })
        return
      }
      stages.explore = 'ready'

      if (!(await isWebpackDevEntryHtmlReady(devBrowserOrigin, fetchImpl))) {
        stages.frontend = 'webpack_not_ready'
        res.status(503).json({
          ok: false,
          status: 'webpack_not_ready',
          backend: backendOrigin,
          devBrowserOrigin,
          stages,
        })
        return
      }

      if (!(await isWebpackDevDeepTdpRouteHtmlReady(devBrowserOrigin, fetchImpl))) {
        stages.frontend = 'webpack_deep_route_not_ready'
        res.status(503).json({
          ok: false,
          status: 'webpack_deep_route_not_ready',
          backend: backendOrigin,
          devBrowserOrigin,
          deepRouteProbe: DEV_E2E_DEEP_TDP_PROBE_PATH,
          stages,
        })
        return
      }
      stages.frontend = 'ready'

      const anvilProbe = await probeAnvilE2eReady(anvilReadyUrl, fetchImpl)
      if (!anvilProbe.ok) {
        stages.anvil = anvilProbe.status
        res.status(503).json({
          ok: false,
          status: anvilProbe.status,
          backend: backendOrigin,
          devBrowserOrigin,
          anvilReadyUrl,
          anvil: anvilProbe,
          stages,
        })
        return
      }
      stages.anvil = 'ready'

      res.status(200).json({
        ok: true,
        backend: backendOrigin,
        devBrowserOrigin,
        anvilReadyUrl,
        anvil: anvilProbe,
        stages,
      })
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      res.status(503).json({
        ok: false,
        status: 'backend_unreachable',
        backend: backendOrigin,
        message,
        stages,
      })
    }
  }
}

/** @returns {string} */
function resolveAnvilE2eReadyUrlFromEnv() {
  const raw = process.env.ANVIL_E2E_READY_PORT?.trim()
  const port = Number.parseInt(raw || '18545', 10)
  const readyPort = Number.isFinite(port) && port > 0 && port <= 65535 ? port : 18545
  return `http://127.0.0.1:${readyPort}/ready`
}

/**
 * @param {string} anvilReadyUrl
 * @param {(url: string, init?: RequestInit) => Promise<Response>} fetchImpl
 * @returns {Promise<{ ok: boolean; status: string; httpStatus?: number; body?: unknown; message?: string }>}
 */
async function probeAnvilE2eReady(anvilReadyUrl, fetchImpl) {
  try {
    const response = await fetchWithOptionalTimeout(fetchImpl, anvilReadyUrl)
    const text = await response.text()
    let body = text
    try {
      body = JSON.parse(text)
    } catch {
      /* plaintext "ok" from base / legacy ready server */
    }
    if (!response.ok) {
      const reason =
        body && typeof body === 'object' && body.forkStateConformance && !body.forkStateConformance.ok
          ? 'anvil_fork_state_not_ready'
          : 'anvil_not_ready'
      return { ok: false, status: reason, httpStatus: response.status, body }
    }
    if (body && typeof body === 'object' && body.ok === false) {
      return { ok: false, status: 'anvil_not_ready', httpStatus: response.status, body }
    }
    return { ok: true, status: 'ready', httpStatus: response.status, body }
  } catch (err) {
    return {
      ok: false,
      status: 'anvil_unreachable',
      message: err instanceof Error ? err.message : String(err),
    }
  }
}

const PROXY_CORRELATION_LIMIT = 200
/** @type {Array<Record<string, unknown>>} */
const devProxyCorrelations = []

function readProxyResponseHeader(headers, name) {
  if (!headers || typeof headers !== 'object') {
    return undefined
  }
  const raw = headers[name] ?? headers[String(name).toLowerCase()]
  if (Array.isArray(raw)) {
    return raw[0]?.trim() || undefined
  }
  return typeof raw === 'string' && raw.trim() !== '' ? raw.trim() : undefined
}

/**
 * Record backend x-request-id / x-correlation-id for Playwright E2E issue correlation.
 * @param {{ routeLabel: string; req: import('http').IncomingMessage & { method?: string; url?: string; originalUrl?: string }; proxyRes: import('http').IncomingMessage & { statusCode?: number; headers?: Record<string, string | string[] | undefined> } }} input
 */
function recordDevProxyResponseCorrelation({ routeLabel, req, proxyRes }) {
  if (!isPlaywrightE2eEnv(process.env)) {
    return
  }
  const requestId = readProxyResponseHeader(proxyRes.headers, 'x-request-id')
  const correlationId = readProxyResponseHeader(proxyRes.headers, 'x-correlation-id')
  if (!requestId && !correlationId) {
    return
  }
  devProxyCorrelations.push({
    routeLabel,
    method: String(req.method || 'GET').toUpperCase(),
    url: String(req.originalUrl || req.url || ''),
    statusCode: proxyRes.statusCode ?? 0,
    requestId,
    correlationId,
    recordedAt: Date.now(),
  })
  while (devProxyCorrelations.length > PROXY_CORRELATION_LIMIT) {
    devProxyCorrelations.shift()
  }
}

function getDevProxyCorrelations() {
  return [...devProxyCorrelations]
}

function clearDevProxyCorrelations() {
  devProxyCorrelations.length = 0
}

/**
 * Playwright E2E trace/issue ingest (mirrors in-app `tracing/e2eTraceCollector` + User Timing).
 *
 * GET  — aggregated ring buffer (Playwright `request.get` / diagnose scripts)
 * POST — `{ type: 'span'|'issue'|'batch', span?, issue?, spans?, issues? }`
 * DELETE — clear buffers between serial specs
 *
 * @param {{ limit?: number }} [options]
 */
function createDevE2eTraceIngestHandler(options = {}) {
  const limitRaw = Number.parseInt(String(options.limit ?? process.env.SETUP_PROXY_E2E_TRACE_HISTORY_LIMIT ?? '500'), 10)
  const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? limitRaw : 500
  /** @type {Record<string, unknown>[]} */
  const spans = []
  /** @type {Record<string, unknown>[]} */
  const issues = []

  const pushRing = (arr, item) => {
    arr.push(item)
    while (arr.length > limit) {
      arr.shift()
    }
  }

  return (req, res) => {
    const method = String(req.method || 'GET').toUpperCase()
    if (method === 'GET') {
      if (!isPlaywrightE2eEnv(process.env)) {
        res.status(503).json({ ok: false, status: 'not_playwright_e2e' })
        return
      }
      const summary = buildE2eTraceIngestSummary(spans, issues)
      res.status(200).json({
        ok: true,
        count: { spans: spans.length, issues: issues.length },
        limit,
        spans,
        issues,
        summary,
        proxyCorrelations: getDevProxyCorrelations(),
      })
      return
    }
    if (method === 'DELETE') {
      spans.length = 0
      issues.length = 0
      clearDevProxyCorrelations()
      if (typeof res.status === 'function') {
        res.status(204).end()
      } else if (typeof res.writeHead === 'function') {
        res.writeHead(204)
        res.end()
      }
      return
    }
    if (method !== 'POST') {
      res.status(405).json({ error: 'Method Not Allowed', allow: ['GET', 'POST', 'DELETE'] })
      return
    }
    const body = req && typeof req.body === 'object' && req.body ? req.body : {}
    if (body.type === 'span' && body.span && typeof body.span === 'object') {
      pushRing(spans, { ...body.span, receivedAt: new Date().toISOString() })
    } else if (body.type === 'issue' && body.issue && typeof body.issue === 'object') {
      pushRing(issues, { ...body.issue, receivedAt: new Date().toISOString() })
    } else if (body.type === 'batch') {
      for (const span of Array.isArray(body.spans) ? body.spans : []) {
        if (span && typeof span === 'object') {
          pushRing(spans, { ...span, receivedAt: new Date().toISOString() })
        }
      }
      for (const issue of Array.isArray(body.issues) ? body.issues : []) {
        if (issue && typeof issue === 'object') {
          pushRing(issues, { ...issue, receivedAt: new Date().toISOString() })
        }
      }
    }
    if (typeof res.status === 'function') {
      res.status(204).end()
    } else if (typeof res.writeHead === 'function') {
      res.writeHead(204)
      res.end()
    }
  }
}

function buildDevProxyStartupLogLines(input) {
  const { mode, backendOrigin, graphqlHttpPath, devBrowserOrigin, devRpcStubUrl = '' } = input
  if (mode === 'off') {
    return [
      '[setupProxy] loaded | mode=off (per-request logs disabled; SETUP_PROXY_LOG=compact|verbose to enable)',
      '[setupProxy] Playwright polls GET /__dev/e2e-ready (backend /health + /health/explore + webpack entry must be ready before tests start)',
    ]
  }
  if (mode === 'compact') {
    const rpcNote = devRpcStubUrl
      ? ` | /api/rpc→${devRpcStubUrl}`
      : ''
    return [
      `[setupProxy] loaded | mode=compact | backend=${backendOrigin} | graphql=${graphqlHttpPath} | origin=${devBrowserOrigin}${rpcNote}`,
      '[setupProxy] request logs: one line per proxy (body streamed, not req.body) | SETUP_PROXY_LOG=verbose for objects | SETUP_PROXY_LOG=off to silence',
    ]
  }
  return [
    '[setupProxy] ==========================================',
    '[setupProxy] setupProxy.js loaded successfully | mode=verbose',
    '[setupProxy] Proxy configuration:',
    '[setupProxy]   - /web/raw.githubusercontent.com/* → local mirror first; live GitHub only when REACT_APP_FETCH_GITHUB_RAW=1',
    '[setupProxy]   - /web/* → backend static apps/web/public/web; local public/web bypass when file exists',
    '[setupProxy]   - /v1/amplitude-proxy → backend (Amplitude local noop)',
    '[setupProxy]   - /v1/statsig-proxy → backend (Statsig local proxy)',
    `[setupProxy]   - ${graphqlHttpPath} → backend (HTTP + graphql-ws upgrade)`,
    '[setupProxy]   - /wc-relay → wss://relay.walletconnect.org (WebSocket relay)',
    '[setupProxy]   - /v2/* (ConnectRPC) → backend (local + upstream fallback)',
    '[setupProxy]   - /api/* → backend (incl. image-proxy, unitags, trading)',
    '[setupProxy]   - SSR meta: /explore/tokens|pools/:chain/:address (SETUP_PROXY_SKIP_SSR_META=1 to skip)',
    `[setupProxy] backend=${backendOrigin} | browser origin=${devBrowserOrigin}`,
    devRpcStubUrl
      ? `[setupProxy] /api/rpc → ${devRpcStubUrl} (rpc-stub; GraphQL/Trading still use backend)`
      : `[setupProxy] /api/rpc → ${backendOrigin} (same as backend when REACT_APP_DEV_RPC_STUB_URL unset)`,
    '[setupProxy] Tip: use http (not https) on dev port; keep localhost vs 127.0.0.1 consistent with Origin',
    '[setupProxy] SETUP_PROXY_LOG=compact for one-line logs (default in Playwright E2E)',
    '[setupProxy] ==========================================',
  ]
}

module.exports = {
  isNodeDevelopmentEnv,
  isNodeProductionEnv,
  resolveAppsWebPublicWebDir,
  resolveConnectRpcV2Target,
  resolveDevBrowserOrigin,
  resolveForwardedBrowserOrigin,
  shouldSkipSsrMeta,
  shouldProxyExploreSsrMetaSuffixPathname,
  normalizeGraphqlHttpMountPath,
  resolveDevGraphqlHttpMountPath,
  sanitizeWcRelayProxyRequestUrl,
  reduceWcRelayProxyWsErrorLog,
  resolveWcRelayProxyWsErrorLogOptionsFromEnv,
  GITHUB_RAW_ASSET_PROXY_TIMEOUT_MS,
  GITHUB_RAW_MOUNT_PREFIX,
  WEB_STATIC_MOUNT_PREFIX,
  normalizeWebStaticRequestPathname,
  resolveWebStaticLocalAbsolutePath,
  resolveWebStaticProxyLocalBypassPathname,
  normalizeGithubRawRequestPathname,
  resolveGithubRawLocalAbsolutePath,
  resolveGithubRawProxyLocalBypassPathname,
  shouldFetchGithubRawUpstreamInDev,
  resolveDevProxyRequestBodyLogFields,
  resolveDevProxyGraphqlOperationLogFields,
  resolveDevProxyLogModeFromEnv,
  resolveDevProxyConnectRpcRpcLabel,
  formatDevProxyRequestBodySuffix,
  formatDevProxyHttpRequestLogLine,
  formatDevProxyWsUpgradeLogLine,
  buildDevProxyStartupLogLines,
  isPlaywrightE2eEnv,
  DEV_E2E_READY_UPSTREAM_FETCH_TIMEOUT_MS,
  DEV_E2E_DEEP_TDP_PROBE_PATH,
  createDevE2eReadyHandler,
  createDevE2eTraceIngestHandler,
  buildE2eTraceIngestSummary,
  recordDevProxyResponseCorrelation,
  getDevProxyCorrelations,
  clearDevProxyCorrelations,
  resolveUnprocessedPublicUrlAssetPath,
  rewriteUnprocessedPublicUrlMiddleware,
  isProcessedSpaIndexHtml,
  isWebpackDevEntryHtmlReady,
  isWebpackDevDeepTdpRouteHtmlReady,
}
