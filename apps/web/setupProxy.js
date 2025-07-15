/* eslint-env node */
/* eslint-env node */
/* eslint-disable @typescript-eslint/no-var-requires */
const { createProxyMiddleware } = require('http-proxy-middleware')

module.exports = function (app) {
  // ----------------------------------------------------------
  //  /api/* → 本地 Node 服务 http://localhost:4000
  // 生产环境请在 Nginx / Caddy 中配置同等代理规则
  // ----------------------------------------------------------
  app.use(
    '/api',
    createProxyMiddleware({
      target: 'http://localhost:4000',
      changeOrigin: true,
      // 保留 /api 前缀，后端实际收到 /api/quickroute 等路径
      // pathRewrite: { '^/api': '' }, // 注释掉这行
    }),
  )

  // ----------------------------------------------------------
  //  SPA history‑fallback：直接访问 /swap/eth 等路由时返回 index.html
  // ----------------------------------------------------------
  app.use((req, res, next) => {
    if (req.method === 'GET' && req.accepts('html')) {
      res.sendFile('index.html', { root: `${__dirname}/build` })
    } else {
      next()
    }
  })
}
