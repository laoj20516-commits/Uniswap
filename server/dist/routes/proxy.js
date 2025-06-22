import express from 'express';
import axios from 'axios';
const router = express.Router();
const API_BASE = process.env.PROXY_API_BASE || 'https://api.1inch.dev';
function injectApiKey(headers) {
    const apiKey = process.env.UNISWAP_X_API_KEY?.trim();
    if (!apiKey)
        return null;
    headers['X-API-KEY'] = apiKey;
    return headers;
}
function requireApiKeyOr503(req, res, next) {
    const apiKey = process.env.UNISWAP_X_API_KEY?.trim();
    if (!apiKey) {
        return res.status(503).json({ error: 'UNISWAP_X_API_KEY not configured, proxy API unavailable' });
    }
    next();
}
router.post('/v1/quote', requireApiKeyOr503, async (req, res) => {
    try {
        const headers = injectApiKey({ ...req.headers });
        const { data } = await axios.post(`${API_BASE}/v1/quote`, req.body, { headers });
        res.json(data);
    }
    catch (err) {
        res.status(err.response?.status || 500).json({ error: err.message, detail: err.response?.data });
    }
});
router.get('/v1/swappable_tokens', requireApiKeyOr503, async (req, res) => {
    try {
        const headers = injectApiKey({ ...req.headers });
        const { data } = await axios.get(`${API_BASE}/v1/swappable_tokens`, { params: req.query, headers });
        res.json(data);
    }
    catch (err) {
        res.status(err.response?.status || 500).json({ error: err.message, detail: err.response?.data });
    }
});
router.post('/v1/screen', requireApiKeyOr503, async (req, res) => {
    try {
        const headers = injectApiKey({ ...req.headers });
        const { data } = await axios.post(`${API_BASE}/v1/screen`, req.body, { headers });
        res.json(data);
    }
    catch (err) {
        res.status(err.response?.status || 500).json({ error: err.message, detail: err.response?.data });
    }
});
router.get('/address', requireApiKeyOr503, async (req, res) => {
    try {
        const headers = injectApiKey({ ...req.headers });
        const { data } = await axios.get(`${API_BASE}/address`, { params: req.query, headers });
        res.json(data);
    }
    catch (err) {
        res.status(err.response?.status || 500).json({ error: err.message, detail: err.response?.data });
    }
});
// CoinGecko Token List 代理，生产/开发环境一致，标准化返回
router.get('/coingecko-tokenlist', async (req, res) => {
    try {
        let chain = typeof req.query.chain === 'string' ? req.query.chain : 'avalanche';
        chain = chain.trim();
        // 只允许主流链，防止 SSRF
        const allowedChains = ['avalanche', 'ethereum', 'polygon', 'arbitrum', 'optimism', 'base', 'bsc', 'fantom', 'celo', 'gnosis', 'harmony', 'moonriver', 'moonbeam', 'cronos', 'fuse', 'okexchain', 'heco', 'xdai', 'aurora', 'klaytn', 'solana', 'tron', 'dogechain', 'kava', 'metis', 'canto', 'zksync', 'linea', 'scroll', 'mantle', 'sepolia'];
        if (!allowedChains.includes(chain)) {
            return res.status(400).json({ error: 'Unsupported chain' });
        }
        const url = `https://tokens.coingecko.com/${chain}/all.json`;
        const { data } = await axios.get(url, { timeout: 10000 });
        res.setHeader('Cache-Control', 'public, max-age=600'); // 10分钟缓存
        res.json({ success: true, chain, tokens: data.tokens || data });
    }
    catch (err) {
        // 生产标准：详细日志
        // eslint-disable-next-line no-console
        console.error('[proxy] coingecko-tokenlist error:', err.message, err.response?.data);
        res.status(err.response?.status || 500).json({ success: false, error: err.message, detail: err.response?.data });
    }
});
// 兜底：所有未命中的 proxy 路由都返回标准 JSON 错误，防止返回 HTML
router.use((req, res) => {
    res.status(404).json({ success: false, error: 'Not found', path: req.originalUrl });
});
export default router;
//# sourceMappingURL=proxy.js.map