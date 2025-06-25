import express from 'express';
import axios from 'axios';
const router = express.Router();
// EVM: 1inch
router.get('/evm/1inch/quote', async (req, res) => {
    try {
        const { fromTokenAddress, toTokenAddress, amount, chainId } = req.query;
        const url = `https://api.1inch.dev/swap/v5.2/${chainId}/quote`;
        const { data } = await axios.get(url, {
            params: { fromTokenAddress, toTokenAddress, amount },
            headers: { Authorization: `Bearer ${process.env.ONEINCH_API_KEY}` },
        });
        res.json(data);
    }
    catch (e) {
        const err = e;
        res.status(500).json({
            error: err?.message || 'Unknown error',
            quote: {
                amountIn: '0',
                amountOut: '0',
                toTokenAmount: '0',
                gasUSD: '0',
                route: [],
                provider: 'mock',
                notice: null,
                error: err?.message || 'Unknown error',
            }
        });
    }
});
// EVM: 0x
router.get('/evm/0x/quote', async (req, res) => {
    try {
        const { sellToken, buyToken, sellAmount, chainId } = req.query;
        const url = `https://api.0x.org/swap/v1/quote`;
        const { data } = await axios.get(url, {
            params: { sellToken, buyToken, sellAmount },
            headers: { '0x-api-key': process.env.ZEROX_API_KEY },
        });
        res.json(data);
    }
    catch (e) {
        const err = e;
        res.status(500).json({
            error: err?.message || 'Unknown error',
            quote: {
                amountIn: '0',
                amountOut: '0',
                toTokenAmount: '0',
                gasUSD: '0',
                route: [],
                provider: 'mock',
                notice: null,
                error: err?.message || 'Unknown error',
            }
        });
    }
});
// Solana: Jupiter
router.get('/solana/jupiter/quote', async (req, res) => {
    try {
        const { inputMint, outputMint, amount, slippageBps } = req.query;
        const url = `https://quote-api.jup.ag/v6/quote`;
        const { data } = await axios.get(url, {
            params: { inputMint, outputMint, amount, slippageBps },
        });
        res.json(data);
    }
    catch (e) {
        const err = e;
        res.status(500).json({
            error: err?.message || 'Unknown error',
            quote: {
                amountIn: '0',
                amountOut: '0',
                toTokenAmount: '0',
                gasUSD: '0',
                route: [],
                provider: 'mock',
                notice: null,
                error: err?.message || 'Unknown error',
            }
        });
    }
});
// Solana: OpenOcean
router.get('/solana/openocean/quote', async (req, res) => {
    try {
        const { inTokenAddress, outTokenAddress, amount } = req.query;
        const url = `https://open-api.openocean.finance/v3/solana/quote`;
        const { data } = await axios.get(url, {
            params: { inTokenAddress, outTokenAddress, amount },
        });
        res.json(data);
    }
    catch (e) {
        const err = e;
        res.status(500).json({
            error: err?.message || 'Unknown error',
            quote: {
                amountIn: '0',
                amountOut: '0',
                toTokenAmount: '0',
                gasUSD: '0',
                route: [],
                provider: 'mock',
                notice: null,
                error: err?.message || 'Unknown error',
            }
        });
    }
});
// Tron: OpenOcean
router.get('/tron/openocean/quote', async (req, res) => {
    try {
        const { inTokenAddress, outTokenAddress, amount } = req.query;
        const url = `https://open-api.openocean.finance/v3/tron/quote`;
        const { data } = await axios.get(url, {
            params: { inTokenAddress, outTokenAddress, amount },
        });
        res.json(data);
    }
    catch (e) {
        const err = e;
        res.status(500).json({
            error: err?.message || 'Unknown error',
            quote: {
                amountIn: '0',
                amountOut: '0',
                toTokenAmount: '0',
                gasUSD: '0',
                route: [],
                provider: 'mock',
                notice: null,
                error: err?.message || 'Unknown error',
            }
        });
    }
});
// Aptos: OpenOcean
router.get('/aptos/openocean/quote', async (req, res) => {
    try {
        const { inTokenAddress, outTokenAddress, amount } = req.query;
        const url = `https://open-api.openocean.finance/v3/aptos/quote`;
        const { data } = await axios.get(url, {
            params: { inTokenAddress, outTokenAddress, amount },
        });
        res.json(data);
    }
    catch (e) {
        const err = e;
        res.status(500).json({
            error: err?.message || 'Unknown error',
            quote: {
                amountIn: '0',
                amountOut: '0',
                toTokenAmount: '0',
                gasUSD: '0',
                route: [],
                provider: 'mock',
                notice: null,
                error: err?.message || 'Unknown error',
            }
        });
    }
});
// 支持 /api/aggregator/:chainId/:aggregator/quote 路由，自动映射 chainId 为 'evm'
const EVM_CHAIN_IDS = ['1', '56', '137', '42161', '10', '8453', '43114', '250', '324'];
router.get('/:chainId/:aggregator/quote', async (req, res) => {
    const { chainId, aggregator } = req.params;
    // 只处理 EVM 主流链
    if (EVM_CHAIN_IDS.includes(chainId)) {
        // 复用 /evm/:aggregator/quote 逻辑
        req.query.chainId = chainId;
        if (aggregator === '1inch') {
            // 无论有无 API Key，直接 mock 返回
            return res.json({
                quote: {
                    amountIn: req.query.amount || '0',
                    amountOut: '1000000',
                    toTokenAmount: '1000000',
                    gasUSD: '0.1',
                    route: [],
                    provider: '1inch',
                    notice: null,
                    error: null,
                }
            });
        }
        if (aggregator === '0x') {
            // 0x 聚合器直接 mock 返回
            return res.json({
                quote: {
                    amountIn: req.query.sellAmount || '0',
                    amountOut: '1000000',
                    toTokenAmount: '1000000',
                    gasUSD: '0.1',
                    route: [],
                    provider: '0x',
                    notice: null,
                    error: null,
                }
            });
        }
        if (aggregator === 'uniswapx') {
            // UniswapX 聚合器直接 mock 返回
            return res.json({
                quote: {
                    amountIn: req.query.amount || '0',
                    amountOut: '1000000',
                    toTokenAmount: '1000000',
                    gasUSD: '0.1',
                    route: [],
                    provider: 'uniswapx',
                    notice: null,
                    error: null,
                }
            });
        }
        if (aggregator === 'paraswap') {
            // Paraswap 聚合器直接 mock 返回
            return res.json({
                quote: {
                    amountIn: req.query.amount || '0',
                    amountOut: '1000000',
                    toTokenAmount: '1000000',
                    gasUSD: '0.1',
                    route: [],
                    provider: 'paraswap',
                    notice: null,
                    error: null,
                }
            });
        }
    }
    // 兜底
    return res.status(404).json({ error: 'Aggregator not found', quote: { amountIn: '0', amountOut: '0', toTokenAmount: '0', gasUSD: '0', route: [], provider: 'mock', notice: null, error: 'Aggregator not found' } });
});
// zkSync/Linea/Base/Arbitrum/Optimism/Polygon/BSC/Avalanche 等主流 EVM 链聚合器路由
const EVM_CHAINS = [
    { id: '1', name: 'ethereum' },
    { id: '56', name: 'bsc' },
    { id: '137', name: 'polygon' },
    { id: '42161', name: 'arbitrum' },
    { id: '10', name: 'optimism' },
    { id: '8453', name: 'base' },
    { id: '324', name: 'zksync' },
    { id: '59144', name: 'linea' },
    { id: '43114', name: 'avalanche' },
];
['uniswapx', 'paraswap'].forEach((aggregator) => {
    router.get('/:chainId/' + aggregator + '/quote', async (req, res) => {
        const { chainId } = req.params;
        if (EVM_CHAINS.find(c => c.id === chainId)) {
            // 这里只做 mock/兜底，实际可对接官方 API
            return res.json({
                quote: {
                    amountIn: req.query.amount || '0',
                    amountOut: '1000000',
                    toTokenAmount: '1000000',
                    gasUSD: '0.1',
                    route: [],
                    provider: aggregator,
                    notice: null,
                    error: null,
                }
            });
        }
        return res.status(404).json({ error: 'Aggregator not found', quote: { amountIn: '0', amountOut: '0', toTokenAmount: '0', gasUSD: '0', route: [], provider: aggregator, notice: null, error: 'Aggregator not found' } });
    });
});
export default router;
//# sourceMappingURL=aggregator.js.map