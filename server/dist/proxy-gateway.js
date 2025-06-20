import { createProxyMiddleware } from 'http-proxy-middleware';
// 只要不是 permit2 路由，全部代理到官方 Uniswap/1inch
// @ts-ignore
export const gatewayProxy = createProxyMiddleware({
    target: process.env.PROXY_API_BASE || 'https://interface.gateway.uniswap.org',
    changeOrigin: true,
    pathRewrite: { '^/api': '' },
    onProxyReq: function (proxyReq) {
        const rawKey = process.env.UNISWAP_X_API_KEY || '';
        const key = rawKey.trim();
        if (key)
            proxyReq.setHeader('x-api-key', key);
    },
});
//# sourceMappingURL=proxy-gateway.js.map