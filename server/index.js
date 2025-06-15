/* server/index.js */
const { createProxyMiddleware } = require('http-proxy-middleware');

/** --------------- 工具：本地 mock CSRF --------------- */
async function getCsrfToken() {
  // 实际项目里可改成真正的 “拿 CSRF” 逻辑
  return 'mock-csrf-token';
}

/** --------------- 核心：挂载全部中间件 --------------- */
function setupMiddlewares(app) {
  /**-----------------------------------------------------
   * /api/uniswap → Uniswap 官方网关
   *----------------------------------------------------*/
  app.use(
    '/api/uniswap',
    createProxyMiddleware({
      target:
        process.env.REACT_APP_UNISWAP_API_URL ||
        'https://interface.gateway.uniswap.org',
      changeOrigin: true,
      secure: false,
      pathRewrite: { '^/api/uniswap': '/v1' },
      onProxyReq: async (proxyReq) => {
        proxyReq.setHeader('X-CSRF-Token', await getCsrfToken());
        proxyReq.setHeader('Origin', 'https://app.uniswap.org');
        proxyReq.setHeader('x-request-source', 'web');
        proxyReq.setHeader('x-app-version', '1.0.0');
      },
      onProxyRes: (proxyRes) => {
        proxyRes.headers['Access-Control-Allow-Origin'] = '*';
        proxyRes.headers['Access-Control-Allow-Methods'] =
          'GET, POST, PUT, DELETE, OPTIONS';
        proxyRes.headers['Access-Control-Allow-Headers'] =
          'Content-Type, Authorization, X-CSRF-Token';
      },
    })
  );

  /** Unitags 代理 */
  app.use(
    '/api/unitags',
    createProxyMiddleware({
      target: 'https://unitags.interface.gateway.uniswap.org',
      changeOrigin: true,
      secure: false,
      pathRewrite: { '^/api/unitags': '/v2/unitags' },
      onProxyReq: async (proxyReq) => {
        proxyReq.setHeader('X-CSRF-Token', await getCsrfToken());
        proxyReq.setHeader('Origin', 'https://app.uniswap.org');
      },
      onProxyRes: (proxyRes) => {
        proxyRes.headers['Access-Control-Allow-Origin'] = '*';
        proxyRes.headers['Access-Control-Allow-Methods'] =
          'GET, POST, PUT, DELETE, OPTIONS';
        proxyRes.headers['Access-Control-Allow-Headers'] =
          'Content-Type, Authorization, X-CSRF-Token';
      },
    })
  );

  /** Trading API 代理 */
  app.use(
    '/api/trading',
    createProxyMiddleware({
      target:
        'https://trading-api-labs.interface.gateway.uniswap.org',
      changeOrigin: true,
      secure: false,
      pathRewrite: { '^/api/trading': '/v1' },
      onProxyReq: async (proxyReq) => {
        proxyReq.setHeader('X-CSRF-Token', await getCsrfToken());
        proxyReq.setHeader('Origin', 'https://app.uniswap.org');
        proxyReq.setHeader('x-request-source', 'web');
        proxyReq.setHeader('x-app-version', '1.0.0');
      },
      onProxyRes: (proxyRes) => {
        proxyRes.headers['Access-Control-Allow-Origin'] = '*';
        proxyRes.headers['Access-Control-Allow-Methods'] =
          'GET, POST, PUT, DELETE, OPTIONS';
        proxyRes.headers['Access-Control-Allow-Headers'] =
          'Content-Type, Authorization, X-CSRF-Token';
      },
    })
  );

  /**-----------------------------------------------------
   * /api/local → 反向代理到本地后端（你的 TypeORM 服务，默认 4000）
   * 前端 CRA 的 setupProxy.js 里也写的是 4000 ⇒ 保持一致
   *----------------------------------------------------*/
  app.use(
    '/api/local',
    createProxyMiddleware({
      target: process.env.REACT_APP_LOCAL_API_URL || 'http://localhost:4000',
      changeOrigin: true,
      pathRewrite: { '^/api/local': '' },
      onProxyRes: (proxyRes) => {
        proxyRes.headers['Access-Control-Allow-Origin'] = '*';
        proxyRes.headers['Access-Control-Allow-Methods'] =
          'GET, POST, PUT, DELETE, OPTIONS';
        proxyRes.headers['Access-Control-Allow-Headers'] =
          'Content-Type, Authorization, X-CSRF-Token';
      },
    })
  );

  /** ------------------- 以下是各种 mock ------------------- */
  app.all('/api/proxy/v1/quote', (req, res) => {
    res.json({
      amount: '1000000000000000000',
      fromToken: {
        address: '0x0000000000000000000000000000000000000000',
        symbol: 'ETH',
        decimals: 18,
      },
      toToken: {
        address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
        symbol: 'USDC',
        decimals: 6,
      },
      estimatedGas: 21000,
      quote: {
        amountIn: '1000000000000000000',
        amountOut: '3000000',
        path: [
          '0x0000000000000000000000000000000000000000',
          '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
        ],
        router: 'CLASSIC',
      },
      success: true,
      message: 'Mock quote data',
      params: req.method === 'GET' ? req.query : req.body,
    });
  });

  app.all('/api/proxy/v1/swappable_tokens', (req, res) => {
    res.json({
      tokens: [
        {
          symbol: 'ETH',
          address: '0x0000000000000000000000000000000000000000',
          decimals: 18,
        },
        {
          symbol: 'USDC',
          address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
          decimals: 6,
        },
      ],
      params: req.method === 'GET' ? req.query : req.body,
    });
  });

  app.all('/api/proxy/address', (req, res) => {
    const address =
      req.method === 'GET' ? req.query.address : req.body.address;
    res.json({
      address: address || '0x0000000000000000000000000000000000000000',
      username: 'mockuser',
      params: req.method === 'GET' ? req.query : req.body,
    });
  });

  app.all('/api/proxy/v1/screen', (req, res) => {
    res.json({
      screen: 'mock',
      status: 'ok',
      params: req.method === 'GET' ? req.query : req.body,
    });
  });

  /** 兜底 mock */
  app.all('/api/proxy/*', (req, res) => {
    res.json({
      mock: true,
      path: req.path,
      method: req.method,
      params: req.method === 'GET' ? req.query : req.body,
      message: 'Fallback mock response.',
    });
  });
}

/** 对外暴露 */
module.exports = setupMiddlewares;
