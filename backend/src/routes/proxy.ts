import express, { Request, Response } from 'express';
import axios from 'axios';

const router = express.Router();

// 注意：需要 API Key 的路由（如 /v1/quote, /v1/swappable_tokens）由 Trading API (tradingApiRouter) 或 gatewayProxy 处理
// proxyRouter 只处理不需要 API Key 的通用代理路由（如 CoinGecko token list）

// CoinGecko Token List 代理，生产/开发环境一致，返回完整的 TokenList 格式
router.get('/coingecko-tokenlist', async (req: Request, res: Response) => {
  try {
    let chain = typeof req.query.chain === 'string' ? req.query.chain : 'avalanche';
    chain = chain.trim();
    // 只允许主流链，防止 SSRF
    const allowedChains = ['avalanche', 'ethereum', 'polygon', 'arbitrum', 'optimism', 'base', 'bsc', 'fantom', 'celo', 'gnosis', 'harmony', 'moonriver', 'moonbeam', 'cronos', 'fuse', 'okexchain', 'heco', 'xdai', 'aurora', 'klaytn', 'solana', 'tron', 'dogechain', 'kava', 'metis', 'canto', 'zksync', 'linea', 'scroll', 'mantle', 'sepolia'];
    if (!allowedChains.includes(chain)) {
      res.status(400).json({ error: 'Unsupported chain' });
      return;
    }
    const url = `https://tokens.coingecko.com/${chain}/all.json`;
    const { data } = await axios.get(url, { timeout: 10000 });
    res.setHeader('Cache-Control', 'public, max-age=600'); // 10分钟缓存
    // 直接返回 CoinGecko 的原始 TokenList 格式，保持兼容性
    res.json(data);
  } catch (err: unknown) {
    if (err instanceof Error) {
      console.error('[proxy] coingecko-tokenlist error:', err.message, (err as { response?: { data?: unknown } })?.response?.data);
      res.status((err as { response?: { status?: number } } | unknown as { response?: { status?: number } })?.response?.status || 500).json({
        error: err.message,
        detail: (err as { response?: { data?: unknown } })?.response?.data
      });
      return;
    } else {
      console.error('[proxy] coingecko-tokenlist error:', String(err));
      res.status(500).json({ error: 'Internal server error' });
      return;
    }
  }
});

// 注意：不在这里添加兜底路由
// 因为 proxyRouter 会被 Trading API 或 gatewayProxy 覆盖
// 兜底路由应该由最后注册的路由处理

export default router;
