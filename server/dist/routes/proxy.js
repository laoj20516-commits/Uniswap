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
export default router;
//# sourceMappingURL=proxy.js.map