/* eslint-disable @typescript-eslint/no-var-requires */
const { createProxyMiddleware } = require('http-proxy-middleware');

module.exports = function (app) {
  // ----------------------------------------------------------
  //  /api/* → 本地 Node 服务 http://localhost:4000
  // ----------------------------------------------------------
  app.use(
    '/api',
    createProxyMiddleware({
      target: 'http://localhost:4000',
      changeOrigin: true,
      onProxyRes(proxyRes) {
        proxyRes.headers['Access-Control-Allow-Origin']  = '*';
        proxyRes.headers['Access-Control-Allow-Methods'] = 'GET, POST, PUT, DELETE, OPTIONS';
        proxyRes.headers['Access-Control-Allow-Headers'] =
          'Content-Type, Authorization, X-CSRF-Token, x-api-key';
      },
    }),
  );

  // history-fallback：刷新路由时返回 index.html
  app.use((req, res, next) => {
    if (req.method === 'GET' && req.accepts('html')) {
      res.sendFile('index.html', { root: `${__dirname}/build` });
    } else {
      next();
    }
  });
};
