/* eslint-env node */
/* eslint-disable @typescript-eslint/no-var-requires */
// setupProxy.js must stay CommonJS (not .mjs):
// - react-scripts sets paths.proxySetup = src/setupProxy.js and loads it with require() in
//   webpackDevServer.config.js onBeforeSetupMiddleware — Node cannot require() a pure ESM .mjs.
// - Using import().then() would register proxies on a microtask after setupMiddlewares returns,
//   risking requests before proxies exist. Pure helpers live in setupProxy.utils.js + tests.
// @ts-ignore - This file intentionally uses CommonJS
//
// 仅 webpack-dev-server（yarn web start）使用；与 apps/web/functions（Cloudflare Pages）无代码共用。
// 本地 Node 后端 backend/src/routes/functions 与 functions 目录路径对齐；下列 SSR meta 规则是把对应 GET
// 转到该后端以注入 og/twitter meta。不需要首屏 meta 时可用 env SETUP_PROXY_SKIP_SSR_META=1 跳过整段 SSR 代理。
const path = require('path')
const express = require('express')
const { createProxyMiddleware } = require('http-proxy-middleware')
const {
  resolveAppsWebPublicWebDir,
  resolveConnectRpcV2Target,
  resolveDevBrowserOrigin,
  resolveForwardedBrowserOrigin,
  shouldSkipSsrMeta,
  shouldProxyExploreSsrMetaSuffixPathname,
  resolveDevGraphqlHttpMountPath,
  reduceWcRelayProxyWsErrorLog,
  resolveWcRelayProxyWsErrorLogOptionsFromEnv,
  GITHUB_RAW_ASSET_PROXY_TIMEOUT_MS,
  resolveGithubRawLocalAbsolutePath,
  resolveWebStaticProxyLocalBypassPathname,
  shouldFetchGithubRawUpstreamInDev,
  resolveDevProxyRequestBodyLogFields,
  resolveDevProxyGraphqlOperationLogFields,
  resolveDevProxyLogModeFromEnv,
  formatDevProxyHttpRequestLogLine,
  formatDevProxyWsUpgradeLogLine,
  buildDevProxyStartupLogLines,
  createDevE2eReadyHandler,
  createDevE2eTraceIngestHandler,
  recordDevProxyResponseCorrelation,
  rewriteUnprocessedPublicUrlMiddleware,
  isNodeDevelopmentEnv,
} = require('./setupProxy.utils')

/** Same ms as utilities CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS (connect-rpc-long-timeout-ms.json). */
const CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS = require(path.join(
  __dirname,
  '../../../packages/utilities/src/time/connect-rpc-long-timeout-ms.json',
)).milliseconds

/**
 * webpack-dev-server setupProxy。`setupProxy.graphqlWsUpgrade` 供 craco 注册 HTTP `upgrade`，
 * 将同源 `ws://…{GRAPHQL_PATH}` 转到后端（须与下方 `graphqlProxyMiddleware` 为同一实例；路径见 `resolveDevGraphqlHttpMountPath`）。
 * `setupProxy.walletConnectRelayWsUpgrade`：同源 `ws(s)://…/wc-relay` → 官方 WalletConnect relay（与 craco 中 upgrade 监听一致）。
 * 执行顺序见 apps/web/PROXY_IMPLEMENTATION.md「GraphQL 订阅（WebSocket）与 craco / setupProxy 顺序」。
 */
function setupProxy(app) {
  // Client cancelled mid-response (HMR / e2e-ready poll / Apollo abort) — Express otherwise
  // logs `Error: Request aborted` from response.js onaborted as an unhandled ERROR.
  app.use((_req, res, next) => {
    res.on('error', (err) => {
      if (
        err &&
        (err.message === 'Request aborted' ||
          err.code === 'ECONNRESET' ||
          err.code === 'EPIPE' ||
          err.code === 'ERR_STREAM_DESTROYED')
      ) {
        return
      }
      console.error('[setupProxy] response error', err)
    })
    next()
  })

  // ----------------------------------------------------------
  //  后端 base 与浏览器 dev origin（须同源策略：优先 REACT_APP_DOMAIN；否则与 resolveConnectRpcV2Target 对齐）
  // ----------------------------------------------------------
  const rawBackendBase = process.env.REACT_APP_BACKEND_BASE_URL || process.env.BACKEND_BASE_URL || ''
  /**
   * 完整后端 base URL（origin）：GraphQL、/api/*、/v2 ConnectRPC、/api/trading、/web 等代理共用。
   * 与路径前缀「/v2」无独占关系；`resolveConnectRpcV2Target` 名称来自历史用法。
   */
  const backendOrigin = resolveConnectRpcV2Target(rawBackendBase)
  const portParsed = Number.parseInt(String(process.env.PORT || '3000'), 10)
  const devServerPort = Number.isFinite(portParsed) && portParsed > 0 ? portParsed : 3000
  /** 浏览器访问前端的 origin（与 CRA PORT / REACT_APP_DOMAIN 一致；见 resolveDevBrowserOrigin） */
  const devBrowserOrigin = resolveDevBrowserOrigin(devServerPort, rawBackendBase)
  /** 与后端 `BACKEND_GRAPHQL_PATH`、`uniswapUrls` / `getGraphqlHttpMountPath` 一致（默认 `/v1/graphql`） */
  const graphqlHttpPath = resolveDevGraphqlHttpMountPath()
  /** `/wc-relay` 代理错误日志节流（SETUP_PROXY_WC_RELAY_LOG_*）；进程启动时解析一次。 */
  const wcRelayWsErrorLogThrottleOpts = resolveWcRelayProxyWsErrorLogOptionsFromEnv(process.env)
  const wcRelayTelemetrySummaryMsRaw = Number.parseInt(
    String(process.env.SETUP_PROXY_WC_RELAY_TELEMETRY_SUMMARY_MS || '60000'),
    10,
  )
  const wcRelayTelemetrySummaryMs =
    Number.isFinite(wcRelayTelemetrySummaryMsRaw) && wcRelayTelemetrySummaryMsRaw >= 5000
      ? wcRelayTelemetrySummaryMsRaw
      : 60_000
  const webVitalsHistoryLimitRaw = Number.parseInt(String(process.env.SETUP_PROXY_WEB_VITALS_HISTORY_LIMIT || '100'), 10)
  const webVitalsHistoryLimit =
    Number.isFinite(webVitalsHistoryLimitRaw) && webVitalsHistoryLimitRaw > 0 ? webVitalsHistoryLimitRaw : 100
  /** @type {Array<Record<string, unknown>>} */
  const webVitalsSamples = []

  /** @type {import('./setupProxy.utils').DevProxyLogMode} */
  const devProxyLogMode = resolveDevProxyLogModeFromEnv(process.env)
  /** 仅链上 JSON-RPC：设后 /api/rpc 走 rpc-stub（如 :4001），其余 /api 仍走 backendOrigin（完整后端 :4000）。 */
  const devRpcStubUrl = (process.env.REACT_APP_DEV_RPC_STUB_URL || '').trim().replace(/\/$/, '')

  /**
   * Dev-only proxy access log. Compact = one line; verbose = object dump; off = silent.
   * @param {string} routeLabel
   * @param {import('http').IncomingMessage & { path?: string, originalUrl?: string }} req
   * @param {string} targetUrl
   * @param {Record<string, unknown>} [extraFields]
   */
  function logDevProxyHttpRequestLikeGraphql(routeLabel, req, targetUrl, extraFields = {}) {
    if (!isNodeDevelopmentEnv() || devProxyLogMode === 'off') {
      return
    }
    if (devProxyLogMode === 'verbose') {
      console.log(`[setupProxy] ✅ Proxying ${routeLabel} request:`, {
        method: req.method,
        url: req.url,
        path: req.path,
        originalUrl: req.originalUrl,
        target: targetUrl,
        contentType: req.headers['content-type'],
        ...resolveDevProxyRequestBodyLogFields(req),
        ...extraFields,
      })
      return
    }
    console.log(
      formatDevProxyHttpRequestLogLine({
        routeLabel,
        req,
        targetUrl,
        graphqlHttpPath,
        extraFields,
      }),
    )
  }

  /**
   * Dev-only WebSocket upgrade log.
   * @param {string} routeLabel
   * @param {import('http').IncomingMessage & { path?: string, originalUrl?: string }} req
   * @param {string} targetWsUrl
   */
  function logDevProxyWsUpgradeLikeGraphql(routeLabel, req, targetWsUrl) {
    if (!isNodeDevelopmentEnv() || devProxyLogMode === 'off') {
      return
    }
    if (devProxyLogMode === 'verbose') {
      console.log(`[setupProxy] ✅ Proxying ${routeLabel} request:`, {
        method: req.method || 'GET',
        url: req.url,
        path: req.path,
        originalUrl: req.originalUrl,
        target: targetWsUrl,
        upgrade: req.headers.upgrade,
        secWebSocketProtocol: req.headers['sec-websocket-protocol'],
      })
      return
    }
    console.log(formatDevProxyWsUpgradeLogLine({ routeLabel, req, targetWsUrl }))
  }

  /** @param {string} message */
  function logDevProxyGraphqlAbort(message, meta) {
    if (!isNodeDevelopmentEnv()) {
      return
    }
    if (devProxyLogMode === 'verbose') {
      console.warn(`[setupProxy] GraphQL proxy client aborted (slow or cancelled request):`, meta)
      return
    }
    console.warn(`[setupProxy] GraphQL aborted | ${message}`)
  }

  /** @param {Record<string, unknown>} meta */
  function logDevProxyGraphqlError(meta) {
    if (devProxyLogMode === 'verbose') {
      console.error('[setupProxy] ❌ GraphQL proxy error:', meta)
      return
    }
    console.error(
      `[setupProxy] GraphQL ERROR | ${meta.code || 'ERR'} ${meta.error || meta.message || 'proxy failed'} | ${meta.method || 'POST'} ${meta.url || graphqlHttpPath}`,
    )
  }

  /** @param {Record<string, unknown>} meta */
  function logDevProxyGraphqlErrorStatus(meta) {
    if (devProxyLogMode === 'verbose') {
      console.warn('[setupProxy] ⚠️ GraphQL proxy response with error status:', meta)
      return
    }
    console.warn(
      `[setupProxy] GraphQL HTTP ${meta.statusCode} | ${meta.method || 'POST'} ${meta.url || graphqlHttpPath}`,
    )
  }

  /**
   * Strict nearest-rank percentile on sorted ascending values (p in [0, 1]).
   * rank = ceil(p * n), clamped to [1, n], value is sorted[rank - 1].
   * @param {number[]} sortedAsc
   * @param {number} p
   */
  function percentileNearestRank(sortedAsc, p) {
    const n = sortedAsc.length
    if (n === 0) {
      return null
    }
    const clamped = Math.min(1, Math.max(0, p))
    const rank = Math.max(1, Math.min(n, Math.ceil(clamped * n)))
    return sortedAsc[rank - 1]
  }

  /**
   * @param {Array<Record<string, unknown>>} samples
   */
  function buildWebVitalsSummary(samples) {
    /** @type {Map<string, number[]>} */
    const byMetric = new Map()
    for (const raw of samples) {
      const row = raw && typeof raw === 'object' ? raw : {}
      const metric = String(row.metric || 'unknown')
      const deltaRaw = row.delta
      const valueRaw = row.value
      let n = Number.NaN
      if (typeof deltaRaw === 'number' && Number.isFinite(deltaRaw)) {
        n = deltaRaw
      } else if (typeof valueRaw === 'number' && Number.isFinite(valueRaw)) {
        n = valueRaw
      } else if (typeof deltaRaw === 'string' && deltaRaw.trim() !== '') {
        const parsed = Number(deltaRaw)
        if (Number.isFinite(parsed)) {
          n = parsed
        }
      } else if (typeof valueRaw === 'string' && valueRaw.trim() !== '') {
        const parsed = Number(valueRaw)
        if (Number.isFinite(parsed)) {
          n = parsed
        }
      }
      if (!Number.isFinite(n)) {
        continue
      }
      const arr = byMetric.get(metric) || []
      arr.push(n)
      byMetric.set(metric, arr)
    }
    const metrics = {}
    for (const [metric, values] of byMetric.entries()) {
      const sorted = [...values].sort((a, b) => a - b)
      const max = sorted[sorted.length - 1]
      metrics[metric] = {
        count: sorted.length,
        p50: percentileNearestRank(sorted, 0.5),
        p75: percentileNearestRank(sorted, 0.75),
        max,
      }
    }
    return { byMetric: metrics }
  }

  // Startup summary (compact in Playwright E2E; verbose banner for local yarn start)
  for (const line of buildDevProxyStartupLogLines({
    mode: devProxyLogMode,
    backendOrigin,
    graphqlHttpPath,
    devBrowserOrigin,
    devRpcStubUrl,
  })) {
    console.log(line)
  }

  // Parse JSON bodies for dev-only ingest routes (sendBeacon uses Blob + application/json).
  app.use('/__dev', express.json({ limit: '256kb' }))
  // Unprocessed index.html resolves %PUBLIC_URL% relative to deep routes → URIError on explore SSR paths.
  app.use(rewriteUnprocessedPublicUrlMiddleware())
  // Playwright webServer polls this (not `/`) until backend /health and webpack entry are both ready.
  app.use('/__dev/e2e-ready', createDevE2eReadyHandler({ backendOrigin, devBrowserOrigin }))
  app.use('/__dev/e2e-traces', createDevE2eTraceIngestHandler())

  const publicWebRoot = resolveAppsWebPublicWebDir()

  // ----------------------------------------------------------
  //  /web/raw.githubusercontent.com → local mirror first; default skip live GitHub in dev (504 when blocked)
  //  Opt-in upstream: REACT_APP_FETCH_GITHUB_RAW=1
  // ----------------------------------------------------------
  const githubRawUpstreamProxy = createProxyMiddleware({
    target: 'https://raw.githubusercontent.com',
    changeOrigin: true,
    secure: true,
    logLevel: 'warn',
    timeout: GITHUB_RAW_ASSET_PROXY_TIMEOUT_MS,
    proxyTimeout: GITHUB_RAW_ASSET_PROXY_TIMEOUT_MS,
    pathRewrite: (pathname) => pathname.replace(/^\/web\/raw\.githubusercontent\.com/i, '') || '/',
    onProxyReq: (proxyReq, req) => {
      void proxyReq
      const rawPath = (req.originalUrl || req.url || '').split('?')[0]
      const rewritten = String(rawPath).replace(/^\/web\/raw\.githubusercontent\.com/i, '') || '/'
      const upstreamPath = rewritten.startsWith('/') ? rewritten : `/${rewritten}`
      logDevProxyHttpRequestLikeGraphql(
        '/web/raw.githubusercontent.com',
        req,
        `https://raw.githubusercontent.com${upstreamPath}`,
      )
    },
    onError: (err, req, res) => {
      void req
      if (isNodeDevelopmentEnv()) {
        console.warn('[setupProxy] /web/raw.githubusercontent.com upstream failed:', err.message)
      }
      if (!res.headersSent) {
        res.status(404).type('text/plain; charset=utf-8').send('Not found')
      }
    },
  })

  app.use('/web/raw.githubusercontent.com', (req, res, next) => {
    const localAbs = resolveGithubRawLocalAbsolutePath(req.originalUrl || req.url, publicWebRoot)
    if (localAbs) {
      res.sendFile(localAbs, (err) => {
        if (err) {
          next(err)
        }
      })
      return
    }
    if (!shouldFetchGithubRawUpstreamInDev()) {
      res.status(404).type('text/plain; charset=utf-8').send('Not found')
      return
    }
    githubRawUpstreamProxy(req, res, next)
  })

  // ----------------------------------------------------------
  //  /web → 后端 Express `app.use('/web', express.static(apps/web/public/web))`（与 index.ts 一致）
  //  bypass：apps/web/public/web 已有文件时由 WDS 直出，减少与后端静态不一致时的 404
  // ----------------------------------------------------------
  app.use(
    '/web',
    createProxyMiddleware({
      target: backendOrigin,
      changeOrigin: true,
      logLevel: 'warn',
      pathRewrite: (p) => '/web' + (p || ''),
      secure: false,
      bypass: (req) => resolveWebStaticProxyLocalBypassPathname(req.url, publicWebRoot),
      onProxyReq: (proxyReq, req) => {
        proxyReq.setHeader('Origin', devBrowserOrigin)
        const rest = (req.url || '').split('?')[0]
        const backendPath = '/web' + (rest || '')
        logDevProxyHttpRequestLikeGraphql('/web', req, `${backendOrigin}${backendPath}`)
      },
      onProxyRes: (proxyRes) => {
        proxyRes.headers['access-control-allow-origin'] = '*'
      },
      onError: (err, req, res) => {
        void req
        console.error('[setupProxy] /web proxy error:', err.message)
        if (!res.headersSent) {
          res.status(502).type('text/plain; charset=utf-8').send(
            [
              '502 Bad Gateway — /web static proxy: backend unreachable.',
              `Target: ${backendOrigin}/web`,
              'Fix: start backend (e.g. port 4000) or set REACT_APP_BACKEND_BASE_URL.',
              '若页面用 https:// 打开本地 :3000，会出现 ERR_SSL_PROTOCOL_ERROR：请改用 http://（CRA 开发服务器默认无 HTTPS）。',
              err.message,
            ].join('\n'),
          )
        }
      },
    }),
  )

  // ----------------------------------------------------------
  //  ConnectRPC：/v2 整段代理到本地后端（与 backend registerConnectRpcEndpoints 行为一致：
  //  已实现 RPC 由后端处理；未注册路径由 createConnectRpcProxyMiddleware 转发生产）
  //  必须在 /api 之前注册，避免被 /api 路由匹配
  // ----------------------------------------------------------
  app.use(
    '/v2',
    createProxyMiddleware({
      target: backendOrigin,
      changeOrigin: true,
      logLevel: 'warn',
      // ExploreStats 等 ConnectRPC 冷路径可能 >2min；不设时 dev-server 代理易 504 Gateway Timeout
      timeout: CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS,
      proxyTimeout: CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS,
      // Express 挂载在 /v2 时 req.url 会去掉前缀；补回 /v2，后端才能收到完整路径
      pathRewrite: (path) => '/v2' + path,
      secure: false,
      onProxyReq: (proxyReq, req) => {
        // EmbeddedWallet passkey stub derives the WebAuthn rpId from Origin, so a public page
        // (Tailscale Funnel) must reach the backend with its real origin, as the production gateway sees it.
        proxyReq.setHeader('Origin', resolveForwardedBrowserOrigin(req.headers.origin, devBrowserOrigin))
        if (req.headers['content-type']) {
          proxyReq.setHeader('Content-Type', req.headers['content-type'])
        }
        const fullPath = (req.originalUrl || `/v2${req.url || ''}`).split('?')[0]
        logDevProxyHttpRequestLikeGraphql('/v2', req, `${backendOrigin}${fullPath}`)
      },
      onProxyRes: (proxyRes, req) => {
        recordDevProxyResponseCorrelation({ routeLabel: '/v2', req, proxyRes })
        proxyRes.headers['access-control-allow-origin'] = '*'
        proxyRes.headers['access-control-allow-methods'] = 'GET, POST, OPTIONS'
        proxyRes.headers['access-control-allow-headers'] =
          'Content-Type, Authorization, X-API-Key, Connect-Protocol-Version, Connect-Timeout, Connect-Timeout-Ms, Connect-Content-Encoding'
        proxyRes.headers['access-control-allow-credentials'] = 'true'
      },
      onError: (err, req, res) => {
        void req
        console.error('[setupProxy] /v2 proxy error:', err.message)
        if (!res.headersSent) {
          res.status(500).json({ error: 'Proxy error', message: err.message })
        }
      },
    }),
  )

  const skipSsrMeta = shouldSkipSsrMeta(process.env.SETUP_PROXY_SKIP_SSR_META)
  if (skipSsrMeta) {
    console.log('[setupProxy] SETUP_PROXY_SKIP_SSR_META: skipping /explore/tokens|pools SSR meta proxy')
  } else {
    const exploreMetaPaths = ['/explore/pools', '/explore/tokens']
    exploreMetaPaths.forEach((basePath) => {
      app.use(
        basePath,
        createProxyMiddleware({
          target: backendOrigin,
          changeOrigin: true,
          logLevel: 'warn',
          pathFilter: (pathname) => shouldProxyExploreSsrMetaSuffixPathname(pathname),
          pathRewrite: (path) => basePath + (path || ''),
          onProxyReq: (proxyReq, req) => {
            proxyReq.setHeader('Origin', devBrowserOrigin)
            const blockedPaths = (process.env.BLOCKED_PATHS || '').trim()
            if (blockedPaths) {
              proxyReq.setHeader('x-blocked-paths', blockedPaths)
            }
            proxyReq.setHeader('x-internal', 'true')

            const fullPath = (req.originalUrl || `${basePath}${req.url || ''}`).split('?')[0]
            logDevProxyHttpRequestLikeGraphql(`${basePath} (SSR meta)`, req, `${backendOrigin}${fullPath}`)
          },
          onError: (err, req, res) => {
            console.error('[setupProxy] explore meta proxy failed', {
              basePath,
              target: backendOrigin,
              url: req.url,
              code: err.code,
              message: err.message,
            })
            if (!res.headersSent) {
              res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' })
              res.end(
                [
                  '502 Bad Gateway — cannot reach backend for SSR meta HTML.',
                  `Target: ${backendOrigin}`,
                  'Fix: start the API server (e.g. cd backend && yarn dev) or set REACT_APP_BACKEND_BASE_URL.',
                  `Detail: ${err.code || ''} ${err.message}`.trim(),
                ].join('\n'),
              )
            }
          },
        }),
      )
    })

  }

  // ----------------------------------------------------------
  //  /v1/amplitude-proxy → 后端 Amplitude 本地代理 http://localhost:4000
  // ----------------------------------------------------------
  app.use(
    '/v1/amplitude-proxy',
    createProxyMiddleware({
      target: backendOrigin,
      changeOrigin: true,
      logLevel: 'warn',
      pathRewrite: (path) => '/v1/amplitude-proxy' + (path || ''),
      onProxyReq: (proxyReq, req) => {
        proxyReq.setHeader('Origin', devBrowserOrigin)
        if (req.headers['content-type']) {
          proxyReq.setHeader('Content-Type', req.headers['content-type'])
        }
        const rest = (req.url || '').split('?')[0]
        logDevProxyHttpRequestLikeGraphql(
          '/v1/amplitude-proxy',
          req,
          `${backendOrigin}/v1/amplitude-proxy${rest}`,
        )
      },
      onProxyRes: (proxyRes) => {
        proxyRes.headers['access-control-allow-origin'] = '*'
        proxyRes.headers['access-control-allow-methods'] = 'GET, POST, PUT, DELETE, OPTIONS'
        proxyRes.headers['access-control-allow-headers'] = 'Content-Type, Authorization, X-API-Key'
        proxyRes.headers['access-control-allow-credentials'] = 'true'
      },
    }),
  )

  // ----------------------------------------------------------
  //  /v1/statsig-proxy → 后端 Statsig Proxy API http://localhost:4000
  // 必须在 /api 之前注册，避免被 /api 路由匹配
  // ----------------------------------------------------------
  app.use(
    '/v1/statsig-proxy',
    createProxyMiddleware({
      target: backendOrigin,
      changeOrigin: true,
      logLevel: 'warn',
      timeout: 15000,
      proxyTimeout: 15000,
      secure: false,
      // 确保路径正确转发：/v1/statsig-proxy → backend /v1/statsig-proxy
      pathRewrite(path) {
        const newPath = '/v1/statsig-proxy' + (path || '')
        return newPath
      },
      onProxyReq(proxyReq, req) {
        proxyReq.setHeader('Origin', devBrowserOrigin)
        if (req.headers['content-type']) {
          proxyReq.setHeader('Content-Type', req.headers['content-type'])
        }
        const rest = (req.url || '').split('?')[0]
        logDevProxyHttpRequestLikeGraphql(
          '/v1/statsig-proxy',
          req,
          `${backendOrigin}/v1/statsig-proxy${rest}`,
        )
      },
      onProxyRes(proxyRes) {
        proxyRes.setHeader('access-control-allow-origin', '*')
        proxyRes.setHeader('access-control-allow-methods', 'GET, POST, PUT, DELETE, OPTIONS')
        proxyRes.setHeader('access-control-allow-headers', 'Content-Type, Authorization, statsig-api-key, X-API-Key')
        proxyRes.setHeader('access-control-allow-credentials', 'true')
      },
      onError(err, req, res) {
        void req
        console.error('[setupProxy] /v1/statsig-proxy → backend failed:', err.message)
        if (!res.headersSent) {
          res.status(502).json({
            error: 'Statsig proxy: backend unreachable',
            message: err.message,
            hint: 'Start the API on port 4000 (e.g. backend) or set REACT_APP_BACKEND_BASE_URL',
          })
        }
      },
    }),
  )

  // ----------------------------------------------------------
  //  GraphQL path → 后端（HTTP POST + graphql-ws WebSocket）
  //  pathFilter 必设：http-proxy-middleware@3 默认 pathFilter 为 '/' 时会把 /ws（HMR）也误判为可代理。
  // ws: true + craco 注册 upgrade：在首次 GraphQL HTTP 之前订阅也能连上 WS。
  // 必须在 /api 之前注册，避免被 /api 路由匹配
  // ----------------------------------------------------------
  const graphqlProxyMiddleware = createProxyMiddleware({
    target: backendOrigin,
    changeOrigin: true,
    ws: true,
    logLevel: 'warn',
    // tokenProjects + nested feeData/protectionInfo can exceed 30s on cold cache; align with /api + /v2
    timeout: CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS,
    proxyTimeout: CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS,
    // upgrade 上 req.url 多为完整 graphql 路径；Express 挂载后内部 HTTP 的 req.url 常为 `''` 或 `/`
    pathFilter: (pathname) => {
      const p = String(pathname || '').split('?')[0]
      return p === graphqlHttpPath || p === '/' || p === ''
    },
    pathRewrite() {
      return graphqlHttpPath
    },
    on: {
      proxyReq: (proxyReq, req) => {
        proxyReq.setHeader('Origin', devBrowserOrigin)
        if (req.headers['content-type']) {
          proxyReq.setHeader('Content-Type', req.headers['content-type'])
        }

        logDevProxyHttpRequestLikeGraphql(graphqlHttpPath, req, `${backendOrigin}${graphqlHttpPath}`, {
          ...resolveDevProxyGraphqlOperationLogFields(req),
        })
      },
      proxyReqWs: (proxyReq) => {
        proxyReq.setHeader('Origin', devBrowserOrigin)
      },
      error: (err, req, res) => {
        // Browser/Apollo aborted before a slow backend response finished piping (common on first load).
        // GET + Upgrade is graphql-ws handshake; client close during HMR/StrictMode remount is expected.
        if (err.code === 'ECONNABORTED' || err.code === 'ECONNRESET') {
          const isWsUpgrade = String(req.headers?.upgrade || '').toLowerCase() === 'websocket'
          if (isWsUpgrade && devProxyLogMode !== 'verbose') {
            return
          }
          logDevProxyGraphqlAbort(`${err.code} ${req.method || 'POST'} ${req.url || graphqlHttpPath}`, {
            code: err.code,
            method: req.method,
            url: req.url,
            upgrade: req.headers?.upgrade,
          })
          return
        }
        logDevProxyGraphqlError({
          error: err.message,
          code: err.code,
          method: req.method,
          url: req.url,
          path: req.path,
          originalUrl: req.originalUrl,
        })
        if (!res || res.headersSent) {
          return
        }
        const payload = {
          errors: [
            {
              message: 'Proxy error: Failed to connect to GraphQL server',
              extensions: { code: 'PROXY_ERROR' },
            },
          ],
        }
        if (typeof res.status === 'function' && typeof res.json === 'function') {
          res.status(502).json(payload)
        } else if (typeof res.writeHead === 'function') {
          res.writeHead(502, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify(payload))
        }
      },
      proxyRes: (proxyRes, req) => {
        recordDevProxyResponseCorrelation({ routeLabel: graphqlHttpPath, req, proxyRes })
        proxyRes.headers['access-control-allow-origin'] = '*'
        proxyRes.headers['access-control-allow-methods'] = 'GET, POST, OPTIONS'
        proxyRes.headers['access-control-allow-headers'] =
          'Content-Type, Authorization, X-API-Key, _dd-custom-header-graph-ql-operation-name, _dd-custom-header-graph-ql-operation-type'
        proxyRes.headers['access-control-allow-credentials'] = 'true'

        if (isNodeDevelopmentEnv() && proxyRes.statusCode >= 400) {
          logDevProxyGraphqlErrorStatus({
            statusCode: proxyRes.statusCode,
            statusMessage: proxyRes.statusMessage,
            method: req.method,
            url: req.url,
            path: req.path,
            originalUrl: req.originalUrl,
          })
        }
      },
    },
  })

  setupProxy.graphqlWsUpgrade = graphqlProxyMiddleware.upgrade
  app.use(graphqlHttpPath, graphqlProxyMiddleware)

  // ----------------------------------------------------------
  //  WalletConnect relay（dev）：浏览器连 ws(s)://{dev host}/wc-relay，Node 代连官方 relay。
  //  pathFilter 必设，避免误匹配其它路径。craco 须注册 walletConnectRelayWsUpgrade（与 GraphQL 同理）。
  //  错误日志节流：见 reduceWcRelayProxyWsErrorLog（setupProxy.utils.js + 单测）；不改变代理转发语义。
  // ----------------------------------------------------------
  /** @type {null | { windowStart: number, immediateLogged: number, suppressed: number, lastCode?: string, lastMessage?: string, lastUrlSafe?: string }} */
  let wcRelayWsErrorLogState = null
  const walletConnectRelayPath = '/wc-relay'
  const walletConnectRelayTargets = ['wss://relay.walletconnect.org', 'wss://relay.walletconnect.com']
  let walletConnectRelayTargetIndex = 0
  const walletConnectRelaySwitchCooldownMs = 30_000
  let walletConnectRelayLastSwitchAt = 0
  let wcRelayTelemetry = {
    windowStartMs: Date.now(),
    attempts: 0,
    opens: 0,
    closes: 0,
    errors: 0,
    activeConnections: 0,
    handshakeLatencySumMs: 0,
    handshakeLatencyCount: 0,
    pendingAttemptTimesMs: [],
    errorByCode: {},
    lastErrorMessage: undefined,
  }
  function buildWcRelayTelemetrySnapshot(nowMs = Date.now()) {
    const attempts = wcRelayTelemetry.attempts
    const opens = wcRelayTelemetry.opens
    const successRatePct = attempts > 0 ? Number(((opens / attempts) * 100).toFixed(2)) : 0
    const avgHandshakeMs =
      wcRelayTelemetry.handshakeLatencyCount > 0
        ? Number((wcRelayTelemetry.handshakeLatencySumMs / wcRelayTelemetry.handshakeLatencyCount).toFixed(1))
        : null
    return {
      windowStartMs: wcRelayTelemetry.windowStartMs,
      windowElapsedMs: Math.max(0, nowMs - wcRelayTelemetry.windowStartMs),
      summaryWindowMs: wcRelayTelemetrySummaryMs,
      attempts,
      opens,
      closes: wcRelayTelemetry.closes,
      errors: wcRelayTelemetry.errors,
      activeConnections: wcRelayTelemetry.activeConnections,
      successRatePct,
      avgHandshakeMs,
      errorByCode: wcRelayTelemetry.errorByCode,
      lastErrorMessage: wcRelayTelemetry.lastErrorMessage,
      pendingAttempts: wcRelayTelemetry.pendingAttemptTimesMs.length,
    }
  }
  function emitWcRelayTelemetrySummary(nowMs, force = false) {
    if (!force && nowMs - wcRelayTelemetry.windowStartMs < wcRelayTelemetrySummaryMs) {
      return
    }
    const attempts = wcRelayTelemetry.attempts
    const opens = wcRelayTelemetry.opens
    const errors = wcRelayTelemetry.errors
    const closes = wcRelayTelemetry.closes
    const successRate = attempts > 0 ? Number(((opens / attempts) * 100).toFixed(2)) : 0
    const avgHandshakeMs =
      wcRelayTelemetry.handshakeLatencyCount > 0
        ? Number((wcRelayTelemetry.handshakeLatencySumMs / wcRelayTelemetry.handshakeLatencyCount).toFixed(1))
        : undefined
    console.log('[setupProxy] /wc-relay telemetry summary', {
      windowMs: nowMs - wcRelayTelemetry.windowStartMs,
      attempts,
      opens,
      closes,
      errors,
      activeConnections: wcRelayTelemetry.activeConnections,
      successRatePct: successRate,
      avgHandshakeMs,
      errorByCode: wcRelayTelemetry.errorByCode,
      lastErrorMessage: wcRelayTelemetry.lastErrorMessage,
    })
    wcRelayTelemetry = {
      ...wcRelayTelemetry,
      windowStartMs: nowMs,
      attempts: 0,
      opens: 0,
      closes: 0,
      errors: 0,
      handshakeLatencySumMs: 0,
      handshakeLatencyCount: 0,
      pendingAttemptTimesMs: [],
      errorByCode: {},
      lastErrorMessage: undefined,
    }
  }
  app.use('/__dev/wc-relay-telemetry', (req, res) => {
    if (String(req.method || 'GET').toUpperCase() !== 'GET') {
      if (typeof res.status === 'function' && typeof res.json === 'function') {
        res.status(405).json({ error: 'Method Not Allowed', allow: ['GET'] })
      } else if (typeof res.writeHead === 'function') {
        res.writeHead(405, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ error: 'Method Not Allowed', allow: ['GET'] }))
      }
      return
    }
    const payload = buildWcRelayTelemetrySnapshot(Date.now())
    if (typeof res.status === 'function' && typeof res.json === 'function') {
      res.status(200).json(payload)
    } else if (typeof res.writeHead === 'function') {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(payload))
    }
  })
  app.use('/__dev/web-vitals', (req, res) => {
    const method = String(req.method || 'GET').toUpperCase()
    if (method === 'GET') {
      const payload = {
        count: webVitalsSamples.length,
        limit: webVitalsHistoryLimit,
        summary: buildWebVitalsSummary(webVitalsSamples),
        samples: webVitalsSamples,
      }
      if (typeof res.status === 'function' && typeof res.json === 'function') {
        res.status(200).json(payload)
      } else if (typeof res.writeHead === 'function') {
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify(payload))
      }
      return
    }
    if (method !== 'POST') {
      if (typeof res.status === 'function' && typeof res.json === 'function') {
        res.status(405).json({ error: 'Method Not Allowed', allow: ['GET', 'POST'] })
      } else if (typeof res.writeHead === 'function') {
        res.writeHead(405, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ error: 'Method Not Allowed', allow: ['GET', 'POST'] }))
      }
      return
    }
    const sample = req && typeof req.body === 'object' && req.body ? req.body : {}
    webVitalsSamples.push({
      ...sample,
      receivedAt: new Date().toISOString(),
    })
    while (webVitalsSamples.length > webVitalsHistoryLimit) {
      webVitalsSamples.shift()
    }
    if (typeof res.status === 'function' && typeof res.json === 'function') {
      res.status(204).json({})
    } else if (typeof res.writeHead === 'function') {
      res.writeHead(204, { 'Content-Type': 'application/json' })
      res.end('{}')
    }
  })
  const walletConnectRelayProxy = createProxyMiddleware({
    // Use explicit WSS target to avoid protocol inference issues in some dev setups.
    // Keep `target` for static defaults; `router` provides runtime failover.
    target: walletConnectRelayTargets[0],
    router: () => walletConnectRelayTargets[walletConnectRelayTargetIndex],
    changeOrigin: true,
    secure: true,
    ws: true,
    logLevel: 'warn',
    pathFilter: (pathname) => {
      const p = String(pathname || '').split('?')[0]
      return p === walletConnectRelayPath || p.startsWith(`${walletConnectRelayPath}/`)
    },
    pathRewrite(path) {
      const q = path.includes('?') ? path.slice(path.indexOf('?')) : ''
      const p = path.split('?')[0]
      let base = p
      if (base === walletConnectRelayPath || base.startsWith(`${walletConnectRelayPath}/`)) {
        base = base.slice(walletConnectRelayPath.length) || '/'
      }
      return base + q
    },
    on: {
      proxyReqWs: (proxyReq, req) => {
        void proxyReq
        logDevProxyWsUpgradeLikeGraphql(
          '/wc-relay',
          req,
          walletConnectRelayTargets[walletConnectRelayTargetIndex],
        )
        // Keep default WebSocket upgrade headers; forcing Origin can trigger relay-side rejection.
        const nowMs = Date.now()
        wcRelayTelemetry.attempts += 1
        wcRelayTelemetry.pendingAttemptTimesMs.push(nowMs)
        emitWcRelayTelemetrySummary(nowMs)
      },
      open: () => {
        const nowMs = Date.now()
        wcRelayTelemetry.opens += 1
        wcRelayTelemetry.activeConnections += 1
        const startMs = wcRelayTelemetry.pendingAttemptTimesMs.shift()
        if (typeof startMs === 'number' && nowMs >= startMs) {
          wcRelayTelemetry.handshakeLatencySumMs += nowMs - startMs
          wcRelayTelemetry.handshakeLatencyCount += 1
        }
        emitWcRelayTelemetrySummary(nowMs)
      },
      close: () => {
        const nowMs = Date.now()
        wcRelayTelemetry.closes += 1
        wcRelayTelemetry.activeConnections = Math.max(0, wcRelayTelemetry.activeConnections - 1)
        emitWcRelayTelemetrySummary(nowMs)
      },
      error: (err, req) => {
        const nowMs = Date.now()
        wcRelayTelemetry.errors += 1
        const errorCode = String(err?.code || 'UNKNOWN')
        wcRelayTelemetry.errorByCode[errorCode] = (wcRelayTelemetry.errorByCode[errorCode] || 0) + 1
        wcRelayTelemetry.lastErrorMessage = String(err?.message || '')
        const currentRelayTarget = walletConnectRelayTargets[walletConnectRelayTargetIndex]
        const canSwitch =
          (err?.code === 'ECONNRESET' || err?.code === 'ETIMEDOUT' || err?.code === 'ECONNREFUSED') &&
          Date.now() - walletConnectRelayLastSwitchAt >= walletConnectRelaySwitchCooldownMs
        if (canSwitch) {
          walletConnectRelayTargetIndex = (walletConnectRelayTargetIndex + 1) % walletConnectRelayTargets.length
          walletConnectRelayLastSwitchAt = Date.now()
          console.warn('[setupProxy] /wc-relay failover: switching relay target', {
            from: currentRelayTarget,
            to: walletConnectRelayTargets[walletConnectRelayTargetIndex],
            code: err?.code,
          })
        }
        const { nextState, consoleCalls } = reduceWcRelayProxyWsErrorLog(
          wcRelayWsErrorLogState,
          { code: err?.code, message: err?.message },
          req?.url,
          nowMs,
          wcRelayWsErrorLogThrottleOpts,
        )
        wcRelayWsErrorLogState = nextState
        for (const c of consoleCalls) {
          if (c.meta) {
            console.error(c.msg, { ...c.meta, relayTarget: currentRelayTarget })
          } else {
            console.error(c.msg)
          }
        }
        emitWcRelayTelemetrySummary(nowMs)
      },
    },
  })
  setupProxy.walletConnectRelayWsUpgrade = walletConnectRelayProxy.upgrade
  app.use(walletConnectRelayProxy)

  // ----------------------------------------------------------
  //  /api/trading/* → 本地 Node 服务 http://localhost:4000
  // 简化配置：直接转发，保持 /api/trading 前缀
  // ----------------------------------------------------------
  app.use(
    '/api/trading',
    createProxyMiddleware({
      target: backendOrigin,
      changeOrigin: true,
      logLevel: 'debug',
      // 保持 /api/trading 前缀，直接转发到后端
      // 注意：http-proxy-middleware 在匹配到 /api/trading 后，req.url 是剩余部分（如 /v1/quote）
      // 所以需要在剩余部分前面加上 /api/trading
      pathRewrite(path) {
        // path 是剩余部分，例如 /v1/quote
        // 需要在前面加上 /api/trading，变成 /api/trading/v1/quote
        const newPath = '/api/trading' + path
        return newPath
      },
      secure: false,
      onProxyReq: (proxyReq, req) => {
        void proxyReq
        const rest = (req.url || '').split('?')[0]
        logDevProxyHttpRequestLikeGraphql('/api/trading', req, `${backendOrigin}/api/trading${rest}`)
      },
      onProxyRes: (proxyRes, req) => {
        recordDevProxyResponseCorrelation({ routeLabel: '/api/trading', req, proxyRes })
      },
    }),
  )

  // ----------------------------------------------------------
  //  /api/rpc → 可选 rpc-stub（仅当 REACT_APP_DEV_RPC_STUB_URL 非空；否则走下方 /api → backendOrigin）
  // 须在通用 /api 之前注册，否则 /api 会先匹配 /api/rpc。
  // ----------------------------------------------------------
  if (devRpcStubUrl) {
    app.use(
      '/api/rpc',
      createProxyMiddleware({
        target: devRpcStubUrl,
        changeOrigin: true,
        logLevel: 'debug',
        timeout: CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS,
        proxyTimeout: CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS,
        pathRewrite(path) {
          const suffix = path === '/' || path === '' ? '' : path
          return '/api/rpc' + suffix
        },
        secure: false,
        onProxyReq: (proxyReq, req) => {
          void proxyReq
          const rest = (req.url || '').split('?')[0]
          const suffix = rest === '/' || rest === '' ? '' : rest
          logDevProxyHttpRequestLikeGraphql('/api/rpc', req, `${devRpcStubUrl}/api/rpc${suffix}`)
        },
        onError: (err, req, res) => {
          void req
          console.error('[setupProxy] /api/rpc (rpc-stub) proxy error:', err.message)
          if (!res.headersSent) {
            res.status(500).json({ error: 'Proxy error', message: err.message })
          }
        },
      }),
    )
  }

  // ----------------------------------------------------------
  //  /api/* → 本地 Node 服务 http://localhost:4000
  // 其他 /api 路径（如 /api/image-proxy）保持 /api 前缀
  // ----------------------------------------------------------
  app.use(
    '/api',
    createProxyMiddleware({
      target: backendOrigin,
      changeOrigin: true,
      // /api/rpc、/api/v2（ConnectRPC）等慢路径；开发环境放宽，避免 504 Gateway Timeout
      timeout: CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS,
      proxyTimeout: CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS,
      logLevel: 'debug',
      // 保持 /api 前缀：其他请求都保持原样转发
      // 注意：http-proxy-middleware 在匹配到 /api 后，req.url 是剩余部分（如 /image-proxy）
      // 所以需要在剩余部分前面加上 /api
      pathRewrite(path) {
        // path 是剩余部分，例如 /image-proxy
        // 需要在前面加上 /api，变成 /api/image-proxy
        return '/api' + path
      },
      secure: false,
      // ws: false（默认）。GraphQL 订阅走 graphqlHttpPath 专用代理（含 WS upgrade + craco），不经 /api。
      onProxyReq: (proxyReq, req) => {
        const rest = (req.url || '').split('?')[0]
        logDevProxyHttpRequestLikeGraphql('/api', req, `${backendOrigin}/api${rest}`)
        // 对于图片请求，设置适当的请求头
        if (req.url.includes('image-proxy')) {
          // console.log('[setupProxy] Image proxy request detected:', req.url)
          proxyReq.setHeader('Accept', 'image/png,image/jpeg,image/jpg,image/gif,image/webp,image/*,*/*;q=0.8')
        }
      },
      onProxyRes: (proxyRes, req) => {
        recordDevProxyResponseCorrelation({ routeLabel: '/api', req, proxyRes })
        // 对于图片请求，确保 CORS 头正确设置
        if (req.url.includes('image-proxy')) {
          proxyRes.headers['access-control-allow-origin'] = '*'
          proxyRes.headers['access-control-allow-methods'] = 'GET, OPTIONS'
          proxyRes.headers['access-control-allow-headers'] = 'Content-Type'

          if (devProxyLogMode === 'verbose') {
            console.log('[setupProxy] Image proxy response:', {
              status: proxyRes.statusCode,
              contentType: proxyRes.headers['content-type'],
              contentLength: proxyRes.headers['content-length'],
              url: req.url,
            })
          } else if (
            devProxyLogMode === 'compact' &&
            proxyRes.statusCode != null &&
            proxyRes.statusCode >= 400
          ) {
            console.warn(
              `[setupProxy] Image proxy HTTP ${proxyRes.statusCode} | ${req.url || '/api/image-proxy'} | type=${proxyRes.headers['content-type'] || 'unknown'}`,
            )
          } else if (
            devProxyLogMode === 'compact' &&
            proxyRes.headers['content-type'] &&
            !String(proxyRes.headers['content-type']).startsWith('image/')
          ) {
            console.warn(
              `[setupProxy] Image proxy unexpected type | ${req.url || '/api/image-proxy'} | type=${proxyRes.headers['content-type']}`,
            )
          }
        }
      },
      onError: (err, req, res) => {
        void req
        console.error('[setupProxy] Proxy error for /api:', err.message)
        if (!res.headersSent) {
          res.status(500).json({ error: 'Proxy error', message: err.message })
        }
      },
    }),
  )

  // Last-mile: swallow Express "Request aborted" so webpack-dev-server does not print ERROR stacks.
  app.use((err, _req, res, next) => {
    if (
      err &&
      (err.message === 'Request aborted' ||
        err.code === 'ECONNRESET' ||
        err.code === 'EPIPE' ||
        err.code === 'ERR_STREAM_DESTROYED')
    ) {
      if (!res.headersSent) {
        res.status(499).end()
      }
      return
    }
    next(err)
  })
}

/** @type {((req: import('http').IncomingMessage, socket: import('stream').Duplex, head: Buffer) => void) | null} */
setupProxy.graphqlWsUpgrade = null

module.exports = setupProxy
