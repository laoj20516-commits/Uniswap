const { createProxyMiddleware } = require('http-proxy-middleware');
// 本地 mock getCsrfToken，避免 require TS 源码
function getCsrfToken() {
  // 这里直接生成一个随机 token 或返回固定值
  return Promise.resolve('mock-csrf-token');
}

module.exports = function(app) {
  // 处理 CSRF Token 请求
  app.use('/api/csrf', async (req, res) => {
    try {
      const token = await getCsrfToken();
      res.json({ token });
    } catch (error) {
      console.error('CSRF Token error:', error);
      res.status(500).json({ error: 'Failed to get CSRF token' });
    }
  });

  // 代理 Uniswap API 请求
  app.use(
    '/api/uniswap',
    createProxyMiddleware({
      target: process.env.REACT_APP_UNISWAP_API_URL || 'https://interface.gateway.uniswap.org',
      changeOrigin: true,
      secure: false,
      pathRewrite: {
        '^/api/uniswap': '/v1',
      },
      onProxyReq: async (proxyReq, req, res) => {
        try {
          // 获取并设置 CSRF Token
          const csrfToken = await getCsrfToken();
          if (csrfToken) {
            proxyReq.setHeader('X-CSRF-Token', csrfToken);
          }

          // 设置其他必要的头部
          proxyReq.setHeader('Origin', 'https://app.uniswap.org');
          proxyReq.setHeader('x-request-source', 'web');
          proxyReq.setHeader('x-app-version', '1.0.0');
        } catch (error) {
          console.error('Proxy request error:', error);
        }
      },
      onProxyRes: (proxyRes, req, res) => {
        // 设置 CORS 头部
        proxyRes.headers['Access-Control-Allow-Origin'] = '*';
        proxyRes.headers['Access-Control-Allow-Methods'] = 'GET, POST, PUT, DELETE, OPTIONS';
        proxyRes.headers['Access-Control-Allow-Headers'] = 'Content-Type, Authorization, X-CSRF-Token';
      },
    })
  );

  // 代理 Unitags API 请求
  app.use(
    '/api/unitags',
    createProxyMiddleware({
      target: 'https://unitags.interface.gateway.uniswap.org',
      changeOrigin: true,
      secure: false,
      pathRewrite: {
        '^/api/unitags': '/v2/unitags',
      },
      onProxyReq: async (proxyReq, req, res) => {
        try {
          const csrfToken = await getCsrfToken();
          if (csrfToken) {
            proxyReq.setHeader('X-CSRF-Token', csrfToken);
          }
          proxyReq.setHeader('Origin', 'https://app.uniswap.org');
        } catch (error) {
          console.error('Unitags proxy request error:', error);
        }
      },
      onProxyRes: (proxyRes, req, res) => {
        proxyRes.headers['Access-Control-Allow-Origin'] = '*';
        proxyRes.headers['Access-Control-Allow-Methods'] = 'GET, POST, PUT, DELETE, OPTIONS';
        proxyRes.headers['Access-Control-Allow-Headers'] = 'Content-Type, Authorization, X-CSRF-Token';
      },
    })
  );

  // 代理 Trading API 请求
  app.use(
    '/api/trading',
    createProxyMiddleware({
      target: 'https://trading-api-labs.interface.gateway.uniswap.org',
      changeOrigin: true,
      secure: false,
      pathRewrite: {
        '^/api/trading': '/v1',
      },
      onProxyReq: async (proxyReq, req, res) => {
        try {
          const csrfToken = await getCsrfToken();
          if (csrfToken) {
            proxyReq.setHeader('X-CSRF-Token', csrfToken);
          }
          proxyReq.setHeader('Origin', 'https://app.uniswap.org');
          proxyReq.setHeader('x-request-source', 'web');
          proxyReq.setHeader('x-app-version', '1.0.0');
        } catch (error) {
          console.error('Trading proxy request error:', error);
        }
      },
      onProxyRes: (proxyRes, req, res) => {
        proxyRes.headers['Access-Control-Allow-Origin'] = '*';
        proxyRes.headers['Access-Control-Allow-Methods'] = 'GET, POST, PUT, DELETE, OPTIONS';
        proxyRes.headers['Access-Control-Allow-Headers'] = 'Content-Type, Authorization, X-CSRF-Token';
      },
    })
  );

  // 代理本地服务器请求
  app.use(
    '/api/local',
    createProxyMiddleware({
      target: process.env.REACT_APP_LOCAL_API_URL || 'http://localhost:5001',
      changeOrigin: true,
      pathRewrite: {
        '^/api/local': '',
      },
      onProxyRes: (proxyRes, req, res) => {
        proxyRes.headers['Access-Control-Allow-Origin'] = '*';
        proxyRes.headers['Access-Control-Allow-Methods'] = 'GET, POST, PUT, DELETE, OPTIONS';
        proxyRes.headers['Access-Control-Allow-Headers'] = 'Content-Type, Authorization, X-CSRF-Token';
      },
    })
  );

  // mock: /api/csrf-token
  app.get('/api/csrf-token', (req, res) => {
    res.json({ token: 'mock-csrf-token' });
  });

  // mock: /api/proxy/v1/quote (GET/POST)
  app.all('/api/proxy/v1/quote', (req, res) => {
    res.json({
      amount: '1000000000000000000',
      fromToken: { address: '0x0000000000000000000000000000000000000000', symbol: 'ETH', decimals: 18 },
      toToken: { address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48', symbol: 'USDC', decimals: 6 },
      estimatedGas: 21000,
      quote: {
        amountIn: '1000000000000000000',
        amountOut: '3000000',
        path: [
          '0x0000000000000000000000000000000000000000',
          '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48'
        ],
        router: 'CLASSIC'
      },
      routing: 'CLASSIC',
      success: true,
      message: 'This is mock quote data.',
      params: req.method === 'GET' ? req.query : req.body
    });
  });

  // mock: /api/proxy/v1/swappable_tokens (GET/POST)
  app.all('/api/proxy/v1/swappable_tokens', (req, res) => {
    res.json({
      tokens: [
        { symbol: 'ETH', address: '0x0000000000000000000000000000000000000000', decimals: 18 },
        { symbol: 'USDC', address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48', decimals: 6 }
      ],
      params: req.method === 'GET' ? req.query : req.body
    });
  });

  // mock: /api/proxy/address (GET/POST)
  app.all('/api/proxy/address', (req, res) => {
    const address = req.method === 'GET' ? req.query.address : req.body.address;
    res.json({
      address: address || '0x0000000000000000000000000000000000000000',
      username: 'mockuser',
      params: req.method === 'GET' ? req.query : req.body
    });
  });

  // mock: /api/proxy/v1/screen (GET/POST)
  app.all('/api/proxy/v1/screen', (req, res) => {
    res.json({
      screen: 'mock',
      status: 'ok',
      params: req.method === 'GET' ? req.query : req.body
    });
  });

  // 兜底 mock: 所有未被具体 mock 的 /api/proxy/* 路径
  app.all('/api/proxy/*', (req, res) => {
    res.json({
      mock: true,
      path: req.path,
      method: req.method,
      params: req.method === 'GET' ? req.query : req.body,
      message: 'This is a fallback mock response.'
    });
  });
};

// 移除 app.listen 相关内容，保持只导出中间件函数
