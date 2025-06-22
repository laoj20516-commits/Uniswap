import { Router } from 'express';
export const mockTradingApi = Router();
// ① swappable_tokens
mockTradingApi.get('/v1/swappable_tokens', (_req, res) => {
    res.json({
        tokens: [
            {
                address: '0x0000000000000000000000000000000000000000',
                chainId: 1,
                decimals: 18,
                symbol: 'ETH',
                name: 'Ether',
                logoURI: '',
            },
            {
                address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
                chainId: 1,
                decimals: 6,
                symbol: 'USDC',
                name: 'USD Coin',
                logoURI: '',
            },
        ],
    });
});
// ② quote
mockTradingApi.post('/v1/quote', (_req, res) => {
    res.json({
        quote: {
            amountIn: '1000000000000000000', // 1 ETH
            amountOut: '3000000000', // 3000 USDC (6 decimals)
            gasUSD: '0.5',
            route: [
                {
                    poolAddress: '0x0000000000000000000000000000000000000000',
                    tokenIn: '0x0000000000000000000000000000000000000000',
                    tokenOut: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
                    amountIn: '1000000000000000000',
                    amountOut: '3000000000',
                },
            ],
        },
        provider: 'mock',
        notice: null,
        error: null,
    });
});
// ③ address
mockTradingApi.get('/address', (req, res) => {
    // 可根据实际需求调整返回内容
    res.json({
        address: req.query.address || '0x0000000000000000000000000000000000000000',
        balance: '1000000000000000000', // 1 ETH
        status: 'mocked'
    });
});
// ④ v1/screen
mockTradingApi.post('/v1/screen', (req, res) => {
    // 可根据实际需求调整返回内容
    res.json({
        screenId: 'mock-screen-id',
        result: 'ok',
        data: req.body || {},
        status: 'mocked'
    });
});
//# sourceMappingURL=mockTradingApi.js.map