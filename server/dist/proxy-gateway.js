import { Router } from 'express';
import { createProxyMiddleware } from 'http-proxy-middleware';
import { mockTradingApi } from './routes/mockTradingApi.js';
import fetch from 'node-fetch';
// 可通过 .env 定制
const UNISWAP_API_BASE = process.env.UNISWAP_API_BASE || 'https://interface.gateway.uniswap.org';
const UNISWAP_API_KEY = (process.env.UNISWAP_API_KEY || '').trim();
const DOMAIN = process.env.REACT_APP_DOMAIN || process.env.DOMAIN || 'http://127.0.0.1:3000';
export async function createGatewayProxy() {
    // 检查目标 API 是否需要 API Key
    let needMock = false;
    try {
        const res = await fetch(`${UNISWAP_API_BASE}/address`, {
            method: 'GET',
            headers: {
                'User-Agent': `Uniswap-Proxy/1.0 (+${DOMAIN})`,
                ...(UNISWAP_API_KEY ? { 'Authorization': `Bearer ${UNISWAP_API_KEY}` } : {})
            },
            timeout: 5000,
        });
        if (res.status === 401 || res.status === 403) {
            needMock = true;
            console.warn('[proxy-gateway] Upstream API requires API Key, fallback to mock.');
        }
    }
    catch (e) {
        needMock = true;
        console.warn('[proxy-gateway] Upstream API unreachable, fallback to mock.', e);
    }
    if (needMock) {
        return mockTradingApi;
    }
    return Router().use(createProxyMiddleware({
        target: UNISWAP_API_BASE,
        changeOrigin: true,
        pathRewrite: { '^/api/proxy': '' },
        timeout: 15000,
        proxyTimeout: 15000,
        onProxyReq: (proxyReq) => {
            if (UNISWAP_API_KEY) {
                proxyReq.setHeader('Authorization', `Bearer ${UNISWAP_API_KEY}`);
            }
            proxyReq.setHeader('User-Agent', `Uniswap-Proxy/1.0 (+${DOMAIN})`);
        },
        onError: (_err, _req, res) => {
            res.status(502).json({ error: 'Upstream request failed' });
        },
    }));
}
//# sourceMappingURL=proxy-gateway.js.map