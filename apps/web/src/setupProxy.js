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
const { createProxyMiddleware } = require('http-proxy-middleware')
const { resolveConnectRpcV2Target, shouldSkipSsrMeta } = require('./setupProxy.utils')

/** Same ms as utilities CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS (connect-rpc-long-timeout-ms.json). */
const CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS = require(path.join(
  __dirname,
  '../../../packages/utilities/src/time/connect-rpc-long-timeout-ms.json',
)).milliseconds

module.exports = function (app) {
  // 添加日志，确认 setupProxy.js 被加载
  console.log('[setupProxy] ==========================================')
  console.log('[setupProxy] setupProxy.js loaded successfully')
  console.log('[setupProxy] Proxy configuration:')
  console.log('[setupProxy]   - /v1/amplitude-proxy → http://127.0.0.1:4000 (Amplitude 本地 noop)')
  console.log('[setupProxy]   - /v1/statsig-proxy → http://127.0.0.1:4000 (Statsig 本地后端代理)')
  console.log('[setupProxy]   - /v1/graphql → http://127.0.0.1:4000')
  console.log('[setupProxy]   - /v2/* (ConnectRPC) → backend（整段转发，与后端「本地 + 未命中转生产」一致）')
  console.log('[setupProxy]   - SETUP_PROXY_VERBOSE=1 时打印每条 /v2 代理日志')
  console.log('[setupProxy]   - /api → http://127.0.0.1:4000')
  console.log(
    '[setupProxy]   - SSR meta（可 SETUP_PROXY_SKIP_SSR_META=1 关闭）: /explore/tokens|pools, /tokens, /positions → backend',
  )
  console.log('[setupProxy] ==========================================')

  // ----------------------------------------------------------
  //  ConnectRPC：/v2 整段代理到本地后端（与 backend registerConnectRpcEndpoints 行为一致：
  //  已实现 RPC 由后端处理；未注册路径由 createConnectRpcProxyMiddleware 转发生产）
  //  必须在 /api 之前注册，避免被 /api 路由匹配
  // ----------------------------------------------------------
  const rawBackendBase = process.env.REACT_APP_BACKEND_BASE_URL || process.env.BACKEND_BASE_URL || ''
  const connectRpcV2Target = resolveConnectRpcV2Target(rawBackendBase)
  const setupProxyVerbose = process.env.SETUP_PROXY_VERBOSE === '1'
  console.log('[setupProxy] ConnectRPC /v2 proxy target:', connectRpcV2Target)
  console.log(
    '[setupProxy] Tip: 请统一用 http://localhost:3000 打开前端（勿与 127.0.0.1 混用）；SSR meta 与 /v2 同 target，需先起 backend 或设 REACT_APP_BACKEND_BASE_URL',
  )

  app.use(
    '/v2',
    createProxyMiddleware({
      target: connectRpcV2Target,
      changeOrigin: true,
      logLevel: 'warn',
      // ExploreStats 等 ConnectRPC 冷路径可能 >2min；不设时 dev-server 代理易 504 Gateway Timeout
      timeout: CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS,
      proxyTimeout: CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS,
      // Express 挂载在 /v2 时 req.url 会去掉前缀；补回 /v2，后端才能收到完整路径
      pathRewrite: (path) => '/v2' + path,
      secure: false,
      onProxyReq: (proxyReq, req) => {
        proxyReq.setHeader('Origin', 'http://localhost:3000')
        if (req.headers['content-type']) {
          proxyReq.setHeader('Content-Type', req.headers['content-type'])
        }
        if (setupProxyVerbose) {
          const pathname = (req.originalUrl || req.url || '').split('?')[0]
          console.log('[setupProxy] /v2 → backend', { method: req.method, pathname })
        }
      },
      onProxyRes: (proxyRes) => {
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
    console.log('[setupProxy] SETUP_PROXY_SKIP_SSR_META: skipping /explore/tokens|pools, /tokens, /positions SSR meta proxy')
  } else {
    const exploreMetaPaths = ['/explore/pools', '/explore/tokens']
    exploreMetaPaths.forEach((basePath) => {
      app.use(
        basePath,
        createProxyMiddleware({
          target: connectRpcV2Target,
          changeOrigin: true,
          logLevel: 'warn',
          pathRewrite: (path) => basePath + (path || ''),
          onProxyReq: (proxyReq) => {
            proxyReq.setHeader('Origin', 'http://localhost:3000')
          },
          onError: (err, req, res) => {
            console.error('[setupProxy] explore meta proxy failed', {
              basePath,
              target: connectRpcV2Target,
              url: req.url,
              code: err.code,
              message: err.message,
            })
            if (!res.headersSent) {
              res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' })
              res.end(
                [
                  '502 Bad Gateway — cannot reach backend for SSR meta HTML.',
                  `Target: ${connectRpcV2Target}`,
                  'Fix: start the API server (e.g. cd backend && yarn dev) or set REACT_APP_BACKEND_BASE_URL.',
                  `Detail: ${err.code || ''} ${err.message}`.trim(),
                ].join('\n'),
              )
            }
          },
        }),
      )
    })

    app.use(
      '/tokens',
      createProxyMiddleware({
        target: connectRpcV2Target,
        changeOrigin: true,
        logLevel: 'warn',
        pathRewrite: (path) => '/tokens' + (path || ''),
        onProxyReq: (proxyReq) => {
          proxyReq.setHeader('Origin', 'http://localhost:3000')
        },
        onError: (err, req, res) => {
          console.error('[setupProxy] /tokens proxy failed', { target: connectRpcV2Target, message: err.message })
          if (!res.headersSent) {
            res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' })
            res.end(`502 Bad Gateway — ${connectRpcV2Target} unreachable (${err.message})`)
          }
        },
      }),
    )

    app.use(
      '/positions',
      createProxyMiddleware({
        target: connectRpcV2Target,
        changeOrigin: true,
        logLevel: 'warn',
        pathRewrite: (path) => '/positions' + (path || ''),
        onProxyReq: (proxyReq) => {
          proxyReq.setHeader('Origin', 'http://localhost:3000')
        },
        onError: (err, req, res) => {
          console.error('[setupProxy] /positions proxy failed', { target: connectRpcV2Target, message: err.message })
          if (!res.headersSent) {
            res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' })
            res.end(`502 Bad Gateway — ${connectRpcV2Target} unreachable (${err.message})`)
          }
        },
      }),
    )
  }

  // ----------------------------------------------------------
  //  /v1/amplitude-proxy → 后端 Amplitude 本地代理 http://localhost:4000
  // ----------------------------------------------------------
  app.use(
    '/v1/amplitude-proxy',
    createProxyMiddleware({
      target: connectRpcV2Target,
      changeOrigin: true,
      logLevel: 'warn',
      pathRewrite: (path) => '/v1/amplitude-proxy' + (path || ''),
      onProxyReq: (proxyReq, req) => {
        proxyReq.setHeader('Origin', 'http://localhost:3000')
        if (req.headers['content-type']) {
          proxyReq.setHeader('Content-Type', req.headers['content-type'])
        }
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
      target: connectRpcV2Target,
      changeOrigin: true,
      logLevel: 'warn',
      timeout: 15_000,
      proxyTimeout: 15_000,
      secure: false,
      // 确保路径正确转发：/v1/statsig-proxy → backend /v1/statsig-proxy
      pathRewrite(path) {
        const newPath = '/v1/statsig-proxy' + (path || '')
        return newPath
      },
      onProxyReq(proxyReq, req) {
        proxyReq.setHeader('Origin', 'http://localhost:3000')
        if (req.headers['content-type']) {
          proxyReq.setHeader('Content-Type', req.headers['content-type'])
        }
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
  //  /v1/graphql → 后端 GraphQL API http://localhost:4000
  // 必须在 /api 之前注册，避免被 /api 路由匹配
  // ----------------------------------------------------------
  app.use(
    '/v1/graphql',
    createProxyMiddleware({
      target: connectRpcV2Target,
      changeOrigin: true,
      logLevel: 'warn', // 减少日志输出：从 'debug' 改为 'warn'
      // 确保路径正确转发：/v1/graphql → http://localhost:4000/v1/graphql
      pathRewrite() {
        return '/v1/graphql'
      },
      onProxyReq: (proxyReq, req) => {
        proxyReq.setHeader('Origin', 'http://localhost:3000')
        // 确保 Content-Type 正确设置
        if (req.headers['content-type']) {
          proxyReq.setHeader('Content-Type', req.headers['content-type'])
        }

        // http-proxy-middleware 会自动处理请求体转发
        // 但需要确保请求体没有被提前消费
        if (process.env.NODE_ENV === 'development') {
          console.log('[setupProxy] ✅ Proxying /v1/graphql request:', {
            method: req.method,
            url: req.url,
            path: req.path,
            originalUrl: req.originalUrl,
            target: `${connectRpcV2Target}/v1/graphql`,
            contentType: req.headers['content-type'],
            contentLength: req.headers['content-length'],
            hasBody: !!req.body,
            bodyType: typeof req.body,
          })
        }
      },
      onError: (err, req, res) => {
        console.error('[setupProxy] ❌ GraphQL proxy error:', {
          error: err.message,
          code: err.code,
          method: req.method,
          url: req.url,
          path: req.path,
          originalUrl: req.originalUrl,
        })
        if (!res.headersSent) {
          res.status(502).json({
            errors: [{
              message: 'Proxy error: Failed to connect to GraphQL server',
              extensions: { code: 'PROXY_ERROR' }
            }]
          })
        }
      },
      onProxyRes: (proxyRes, req) => {
        // Set CORS headers
        proxyRes.setHeader('access-control-allow-origin', '*')
        proxyRes.setHeader('access-control-allow-methods', 'GET, POST, OPTIONS')
        proxyRes.setHeader('access-control-allow-headers', 'Content-Type, Authorization, X-API-Key, _dd-custom-header-graph-ql-operation-name, _dd-custom-header-graph-ql-operation-type')
        proxyRes.setHeader('access-control-allow-credentials', 'true')

        // Log error responses for debugging
        if (process.env.NODE_ENV === 'development' && proxyRes.statusCode >= 400) {
          console.warn('[setupProxy] ⚠️ GraphQL proxy response with error status:', {
            statusCode: proxyRes.statusCode,
            statusMessage: proxyRes.statusMessage,
            method: req.method,
            url: req.url,
            path: req.path,
            originalUrl: req.originalUrl,
          })
        }
      },
    }),
  )

  // ----------------------------------------------------------
  //  /api/trading/* → 本地 Node 服务 http://localhost:4000
  // 简化配置：直接转发，保持 /api/trading 前缀
  // ----------------------------------------------------------
  app.use(
    '/api/trading',
    createProxyMiddleware({
      target: connectRpcV2Target,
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
    }),
  )

  // ----------------------------------------------------------
  //  /api/* → 本地 Node 服务 http://localhost:4000
  // 其他 /api 路径（如 /api/image-proxy）保持 /api 前缀
  // ----------------------------------------------------------
  app.use(
    '/api',
    createProxyMiddleware({
      target: connectRpcV2Target,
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
      // ws: false - 默认值，不需要显式设置
      //
      // WebSocket 连接说明：
      // 1. 开发环境：WebSocket 连接（如 GraphQL subscriptions）直接连接到后端 Apollo Server
      //    (例如 ws://localhost:4000/v1/graphql)，不通过 /api 路径，也不通过 setupProxy.js
      //    (因为 setupProxy.js 只在 webpack-dev-server 中运行，而 WebSocket 是浏览器直接发起的)
      // 2. 生产环境：WebSocket 连接通过 Nginx 代理到后端或直接连接到子图
      //    (取决于前端配置的 GraphQL URL)
      // 3. 因此，/api 路径的代理不需要处理 WebSocket 连接
      onProxyReq: (proxyReq, req) => {
        // 对于图片请求，设置适当的请求头
        if (req.url.includes('image-proxy')) {
          // console.log('[setupProxy] Image proxy request detected:', req.url)
          proxyReq.setHeader('Accept', 'image/png,image/jpeg,image/jpg,image/gif,image/webp,image/*,*/*;q=0.8')
        }
      },
      onProxyRes: (proxyRes, req) => {
        // 对于图片请求，确保 CORS 头正确设置
        if (req.url.includes('image-proxy')) {
          console.log('[setupProxy] Image proxy response received:', {
            status: proxyRes.statusCode,
            contentType: proxyRes.headers['content-type'],
            contentLength: proxyRes.headers['content-length'],
            url: req.url,
          })
          proxyRes.headers['access-control-allow-origin'] = '*'
          proxyRes.headers['access-control-allow-methods'] = 'GET, OPTIONS'
          proxyRes.headers['access-control-allow-headers'] = 'Content-Type'

          // 处理 304 Not Modified 响应：确保浏览器可以正确使用缓存
          // 如果返回 304，浏览器应该使用本地缓存，但我们需要确保响应头正确
          if (proxyRes.statusCode === 304) {
            console.log('[setupProxy] Image proxy 304 response - browser should use cache')
            // 304 响应通常不包含 body，浏览器应该使用缓存
            // 但我们需要确保 CORS 头正确设置
          }

          // 确保 Content-Type 正确传递
          if (proxyRes.headers['content-type'] && proxyRes.headers['content-type'].startsWith('image/')) {
            console.log('[setupProxy] Image proxy response (image type):', {
              status: proxyRes.statusCode,
              contentType: proxyRes.headers['content-type'],
              contentLength: proxyRes.headers['content-length'],
            })
          } else {
            // 如果不是图片类型，可能是错误响应
            console.warn('[setupProxy] Image proxy response (non-image type):', {
              status: proxyRes.statusCode,
              contentType: proxyRes.headers['content-type'],
              url: req.url,
            })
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
}

