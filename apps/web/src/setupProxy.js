/* eslint-env node */
/* eslint-disable @typescript-eslint/no-var-requires */
// setupProxy.js must use CommonJS format for craco/webpack-dev-server compatibility
// @ts-ignore - This file intentionally uses CommonJS
const { createProxyMiddleware } = require('http-proxy-middleware')

module.exports = function (app) {
  // 添加日志，确认 setupProxy.js 被加载
  console.log('[setupProxy] ==========================================')
  console.log('[setupProxy] setupProxy.js loaded successfully')
  console.log('[setupProxy] Proxy configuration:')
  console.log('[setupProxy]   - /v1/amplitude-proxy → http://localhost:4000 (Amplitude 本地 noop)')
  console.log('[setupProxy]   - /v1/statsig-proxy → http://localhost:4000 (Statsig 本地后端代理)')
  console.log('[setupProxy]   - /v1/graphql → http://localhost:4000')
  console.log('[setupProxy]   - ConnectRPC v2 endpoints (10 endpoints) → http://localhost:4000')
  console.log('[setupProxy]   - /api → http://localhost:4000')
  console.log('[setupProxy]   - /explore/pools, /explore/tokens → http://localhost:4000 (SSR meta)')
  console.log('[setupProxy]   - /tokens → http://localhost:4000 (SSR meta, 对应 functions/tokens)')
  console.log('[setupProxy]   - /positions → http://localhost:4000 (SSR meta, v2/v3/v4 对应 functions/positions)')
  console.log('[setupProxy] ==========================================')

  // ----------------------------------------------------------
  //  ConnectRPC v2 端点精准代理 → 后端 http://localhost:4000
  //  只代理前端实际使用的特定端点，不影响其他 /v2 路径
  //  必须在 /api 之前注册，避免被 /api 路由匹配
  // ----------------------------------------------------------
  const proxiedEndpoints = [
    // ExploreStatsService
    '/v2/uniswap.explore.v1.ExploreStatsService/ExploreStats',
    '/v2/uniswap.explore.v1.ExploreStatsService/TokenRankings',
    '/v2/uniswap.explore.v1.ExploreStatsService/ProtocolStats',
    // PoolsService
    '/v2/pools.v1.PoolsService/ListPositions',
    '/v2/pools.v1.PoolsService/GetPosition',
    '/v2/pools.v1.PoolsService/GetPair',
    '/v2/pools.v1.PoolsService/ListPools',
    '/v2/pools.v1.PoolsService/GetRewards',
    // SearchService
    '/v2/search.v1.SearchService/SearchTokens',
    // ConversionProxyService
    '/v2/conversionproxy.v1.ConversionProxyService/Proxy',
  ]

  // 为每个端点创建精确的代理规则
  console.log(`[setupProxy] Registering ${proxiedEndpoints.length} ConnectRPC v2 endpoints for proxying`)

  // 用于跟踪未匹配的请求（避免重复日志）
  const unmatchedRequests = new Set()

  proxiedEndpoints.forEach((endpoint, index) => {
    console.log(`[setupProxy]   ${index + 1}. ${endpoint}`)

    // 创建代理中间件
    const proxyMiddleware = createProxyMiddleware({
      target: 'http://localhost:4000',
      changeOrigin: true,
      logLevel: 'warn',
      // 保持完整路径，直接转发到后端
      pathRewrite: function (path, req) {
        // path 参数已经是匹配的路径部分，直接返回
        // 查询参数会自动附加
        if (process.env.NODE_ENV === 'development') {
          console.log(`[setupProxy] ConnectRPC ${endpoint} pathRewrite:`, {
            originalPath: path,
            originalUrl: req.originalUrl,
            url: req.url,
            query: req.query,
          })
        }
        return path
      },
      secure: false,
      onProxyReq: (proxyReq, req, res) => {
        proxyReq.setHeader('Origin', 'http://localhost:3000')
        // 确保 Content-Type 正确设置
        if (req.headers['content-type']) {
          proxyReq.setHeader('Content-Type', req.headers['content-type'])
        }

        if (process.env.NODE_ENV === 'development') {
          console.log(`[setupProxy] 🔄 Proxying ${endpoint} request to backend:`, {
            method: req.method,
            originalUrl: req.originalUrl,
            url: req.url,
            path: req.path,
            targetPath: proxyReq.path,
            targetUrl: `http://localhost:4000${proxyReq.path}`,
            query: req.query,
            contentType: req.headers['content-type'],
          })
        }
      },
      onProxyRes: (proxyRes, req, res) => {
        // 设置 CORS 头
        proxyRes.headers['access-control-allow-origin'] = '*'
        proxyRes.headers['access-control-allow-methods'] = 'GET, POST, OPTIONS'
        proxyRes.headers['access-control-allow-headers'] =
          'Content-Type, Authorization, X-API-Key, Connect-Protocol-Version, Connect-Timeout, Connect-Content-Encoding'
        proxyRes.headers['access-control-allow-credentials'] = 'true'
      },
      onError: (err, req, res) => {
        console.error(`[setupProxy] Proxy error for ${endpoint}:`, err.message)
        if (!res.headersSent) {
          res.status(500).json({ error: 'Proxy error', message: err.message })
        }
      },
    })

    // 使用函数形式的路径匹配，确保能匹配带查询参数的请求
    app.use((req, res, next) => {
      // 检查请求路径是否匹配端点（不包括查询参数）
      // 使用 req.originalUrl 或 req.url 来获取完整路径
      const fullUrl = req.originalUrl || req.url || ''
      const requestPath = fullUrl.split('?')[0] // 移除查询参数

      // 检查是否匹配
      const isMatch = requestPath === endpoint

      if (isMatch) {
        // 匹配成功，清除未匹配标记（如果存在）
        unmatchedRequests.delete(requestPath)

        // 开发环境：记录匹配日志
        if (process.env.NODE_ENV === 'development') {
          console.log(`[setupProxy] ✅ Matched ${endpoint} request, proxying to backend`, {
            method: req.method,
            originalUrl: req.originalUrl,
            url: req.url,
            path: req.path,
            requestPath,
            endpoint,
          })
        }

        // 使用代理中间件
        return proxyMiddleware(req, res, next)
      }

      // 不匹配，检查是否是最后一个端点
      const isLastEndpoint = index === proxiedEndpoints.length - 1

      // 如果是最后一个端点且仍未匹配，记录警告（只记录一次）
      if (isLastEndpoint && requestPath.startsWith('/v2/') && !unmatchedRequests.has(requestPath)) {
        unmatchedRequests.add(requestPath)

        // 检查是否是有效的 ConnectRPC 路径格式（包含点号）
        if (!requestPath.includes('.')) {
          console.warn(`[setupProxy] ⚠️ Unmatched /v2 request (invalid format):`, {
            requestPath,
            originalUrl: req.originalUrl,
            url: req.url,
            method: req.method,
            note: 'Expected format: /v2/service.v1.ServiceName/MethodName',
          })
        } else {
          // 格式正确但不在代理列表中
          console.warn(`[setupProxy] ⚠️ Unmatched /v2 request (not in proxy list):`, {
            requestPath,
            originalUrl: req.originalUrl,
            url: req.url,
            method: req.method,
            note: 'This endpoint is not configured for proxying. Add it to proxiedEndpoints if needed.',
          })
        }
      }

      // 继续下一个中间件
      next()
    })
  })

  // ----------------------------------------------------------
  //  /explore/pools, /explore/tokens → 后端 SSR meta 页面 http://localhost:4000
  //  后端返回带 og/twitter meta 的 index.html
  //  仅代理 pools/tokens；/explore/transactions 等由前端 SPA 处理
  // ----------------------------------------------------------
  const exploreMetaPaths = ['/explore/pools', '/explore/tokens']
  exploreMetaPaths.forEach((basePath) => {
    app.use(
      basePath,
      createProxyMiddleware({
        target: 'http://localhost:4000',
        changeOrigin: true,
        logLevel: 'warn',
        pathRewrite: (path) => basePath + (path || ''),
        onProxyReq: (proxyReq, req) => {
          proxyReq.setHeader('Origin', 'http://localhost:3000')
        },
      }),
    )
  })

  // ----------------------------------------------------------
  //  /tokens → 后端 SSR meta 页面 http://localhost:4000
  //  对应 server/routes/functions/tokens.ts (apps/web/functions/tokens/[[index]])
  //  与 explore/tokens 相同 TokenWeb 逻辑，独立代理以保持路径一一对应
  // ----------------------------------------------------------
  app.use(
    '/tokens',
    createProxyMiddleware({
      target: 'http://localhost:4000',
      changeOrigin: true,
      logLevel: 'warn',
      pathRewrite: (path) => '/tokens' + (path || ''),
      onProxyReq: (proxyReq, req) => {
        proxyReq.setHeader('Origin', 'http://localhost:3000')
      },
    }),
  )

  // ----------------------------------------------------------
  //  /positions → 后端 SSR meta 页面 http://localhost:4000
  //  对应 server/routes/functions/positions (v2/v3/v4)
  //  v2 使用 queryPoolWeb 动态 meta，v3/v4 使用默认 meta
  // ----------------------------------------------------------
  app.use(
    '/positions',
    createProxyMiddleware({
      target: 'http://localhost:4000',
      changeOrigin: true,
      logLevel: 'warn',
      pathRewrite: (path) => '/positions' + (path || ''),
      onProxyReq: (proxyReq, req) => {
        proxyReq.setHeader('Origin', 'http://localhost:3000')
      },
    }),
  )

  // ----------------------------------------------------------
  //  /v1/amplitude-proxy → 后端 Amplitude 本地代理 http://localhost:4000
  // ----------------------------------------------------------
  app.use(
    '/v1/amplitude-proxy',
    createProxyMiddleware({
      target: 'http://localhost:4000',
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
      target: 'http://localhost:4000',
      changeOrigin: true,
      logLevel: 'warn',
      // 确保路径正确转发：/v1/statsig-proxy → http://localhost:4000/v1/statsig-proxy
      pathRewrite: function (path, req) {
        // path 是剩余部分，匹配到 /v1/statsig-proxy 后，需要保持完整路径
        const newPath = '/v1/statsig-proxy' + (path || '')
        return newPath
      },
      onProxyReq: (proxyReq, req, res) => {
        proxyReq.setHeader('Origin', 'http://localhost:3000')
        if (req.headers['content-type']) {
          proxyReq.setHeader('Content-Type', req.headers['content-type'])
        }
      },
      onProxyRes: (proxyRes, _req, _res) => {
        proxyRes.setHeader('access-control-allow-origin', '*')
        proxyRes.setHeader('access-control-allow-methods', 'GET, POST, PUT, DELETE, OPTIONS')
        proxyRes.setHeader('access-control-allow-headers', 'Content-Type, Authorization, statsig-api-key, X-API-Key')
        proxyRes.setHeader('access-control-allow-credentials', 'true')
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
      target: 'http://localhost:4000',
      changeOrigin: true,
      logLevel: 'warn', // 减少日志输出：从 'debug' 改为 'warn'
      // 确保路径正确转发：/v1/graphql → http://localhost:4000/v1/graphql
      pathRewrite: function (path, req) {
        // path 是剩余部分，匹配到 /v1/graphql 后，path 应该是空字符串或 /
        // 需要确保转发到 /v1/graphql
        const newPath = '/v1/graphql'
        // 移除详细日志，减少控制台输出
        // console.log('[setupProxy] GraphQL pathRewrite:', {
        //   originalPath: path,
        //   newPath: newPath,
        //   originalUrl: req.originalUrl,
        // })
        return newPath
      },
      onProxyReq: (proxyReq, req, res) => {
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
            target: 'http://localhost:4000/v1/graphql',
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
      onProxyRes: (proxyRes, req, res) => {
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
      target: 'http://localhost:4000',
      changeOrigin: true,
      logLevel: 'debug',
      // 保持 /api/trading 前缀，直接转发到后端
      // 注意：http-proxy-middleware 在匹配到 /api/trading 后，req.url 是剩余部分（如 /v1/quote）
      // 所以需要在剩余部分前面加上 /api/trading
      pathRewrite: function (path, req) {
        // path 是剩余部分，例如 /v1/quote
        // 需要在前面加上 /api/trading，变成 /api/trading/v1/quote
        const newPath = '/api/trading' + path
        // 移除详细日志，减少控制台输出
        // console.log('[setupProxy] Trading API pathRewrite:', {
        //   originalPath: path,
        //   newPath: newPath,
        //   originalUrl: req.originalUrl,
        // })
        return newPath
      },
      secure: false,
      onProxyReq: (proxyReq, req, res) => {
        // 移除详细日志，减少控制台输出
        // console.log('[setupProxy] Proxying /api/trading request:', {
        //   method: req.method,
        //   originalUrl: req.originalUrl,
        //   url: req.url,
        //   targetPath: proxyReq.path,
        // })
      },
    }),
  )

  // ----------------------------------------------------------
  //  /api/* → 本地 Node 服务 http://localhost:4000
  // 其他 /api 路径（如 /api/image-proxy）保持 /api 前缀
  // ----------------------------------------------------------
  app.use(
    '/api',
    createProxyMiddleware({
      target: 'http://localhost:4000',
      changeOrigin: true,
      logLevel: 'debug',
      // 保持 /api 前缀：其他请求都保持原样转发
      // 注意：http-proxy-middleware 在匹配到 /api 后，req.url 是剩余部分（如 /image-proxy）
      // 所以需要在剩余部分前面加上 /api
      pathRewrite: function (path, req) {
        // path 是剩余部分，例如 /image-proxy
        // 需要在前面加上 /api，变成 /api/image-proxy
        const newPath = '/api' + path
        // 移除详细日志，减少控制台输出
        // if (path.includes('image-proxy')) {
        //   console.log('[setupProxy] pathRewrite for image-proxy:', {
        //     originalPath: path,
        //     newPath: newPath,
        //     originalUrl: req.originalUrl,
        //   })
        // }
        return newPath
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
      onProxyReq: (proxyReq, req, res) => {
        // 移除详细日志，减少控制台输出
        // console.log('[setupProxy] Proxying /api request:', {
        //   method: req.method,
        //   originalUrl: req.originalUrl,
        //   url: req.url,
        //   path: req.path,
        //   targetPath: proxyReq.path,
        // })
        // 对于图片请求，设置适当的请求头
        if (req.url.includes('image-proxy')) {
          // console.log('[setupProxy] Image proxy request detected:', req.url)
          proxyReq.setHeader('Accept', 'image/png,image/jpeg,image/jpg,image/gif,image/webp,image/*,*/*;q=0.8')
        }
      },
      onProxyRes: (proxyRes, req, res) => {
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
        console.error('[setupProxy] Proxy error for /api:', err.message)
        if (!res.headersSent) {
          res.status(500).json({ error: 'Proxy error', message: err.message })
        }
      },
    }),
  )
}

