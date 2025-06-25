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
// mock GET /v1/quote 兜底，保证 GET/POST 都有数据
mockTradingApi.get('/v1/quote', (_req, res) => {
    res.json({
        quote: {
            amountIn: '1000000000000000000',
            amountOut: '3000000000',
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
// 支持 /api/proxy/:chainId/quote 路由兜底，mock 返回
mockTradingApi.get('/:chainId/quote', (req, res) => {
    res.json({
        quote: {
            amountIn: '0',
            amountOut: '0',
            toTokenAmount: '0',
            gasUSD: '0',
            route: [],
            provider: 'mock',
            notice: null,
            error: null,
        }
    });
});
// mock Uniswap PoolsService/ListPositions 路由
mockTradingApi.post('/v2/pools.v1.PoolsService/ListPositions', (req, res) => {
    res.json({
        positions: [
            {
                id: 'mock-position-1',
                poolId: 'mock-pool-1',
                owner: req.body?.owner || '0x0000000000000000000000000000000000000000',
                liquidity: '1000000000000000000',
                tokens: [
                    { symbol: 'USDC', address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48', decimals: 6 },
                    { symbol: 'ETH', address: '0x0000000000000000000000000000000000000000', decimals: 18 }
                ],
                feeTier: 500,
                tickLower: -887220,
                tickUpper: 887220,
                // ...可根据实际需求补充字段
            }
        ],
        nextPageToken: null,
        error: null
    });
});
// mock Uniswap PoolsService/ListPools 路由
mockTradingApi.post('/v2/pools.v1.PoolsService/ListPools', (req, res) => {
    res.json({
        pools: [
            {
                id: 'mock-pool-1',
                token0: { symbol: 'USDC', address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48', decimals: 6 },
                token1: { symbol: 'ETH', address: '0x0000000000000000000000000000000000000000', decimals: 18 },
                feeTier: 500,
                liquidity: '1000000000000000000',
                sqrtPrice: '79228162514264337593543950336',
                tick: 0,
                // ...可根据实际需求补充字段
            }
        ],
        nextPageToken: null,
        error: null
    });
});
// mock Uniswap PoolsService/GetPoolState 路由
mockTradingApi.post('/v2/pools.v1.PoolsService/GetPoolState', (req, res) => {
    res.json({
        pool: {
            id: req.body?.poolId || 'mock-pool-1',
            liquidity: '1000000000000000000',
            sqrtPrice: '79228162514264337593543950336',
            tick: 0,
            // ...可根据实际需求补充字段
        },
        error: null
    });
});
// mock Uniswap PoolsService/GetPositionState 路由
mockTradingApi.post('/v2/pools.v1.PoolsService/GetPositionState', (req, res) => {
    res.json({
        position: {
            id: req.body?.positionId || 'mock-position-1',
            liquidity: '1000000000000000000',
            feeGrowthInside0LastX128: '0',
            feeGrowthInside1LastX128: '0',
            // ...可根据实际需求补充字段
        },
        error: null
    });
});
// mock Uniswap QuoteService/GetSwapQuote 路由
mockTradingApi.post('/v2/quote.v1.QuoteService/GetSwapQuote', (req, res) => {
    res.json({
        quote: {
            id: 'mock-quote-1',
            fromToken: req.body?.fromToken || { symbol: 'USDC', address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48', decimals: 6 },
            toToken: req.body?.toToken || { symbol: 'ETH', address: '0x0000000000000000000000000000000000000000', decimals: 18 },
            amountIn: req.body?.amountIn || '1000000',
            amountOut: '990000',
            route: [],
            gasUSD: '0.1',
            provider: 'mock',
            notice: null,
            error: null,
        },
        error: null
    });
});
// mock Uniswap TokenService/ListTokens 路由
mockTradingApi.post('/v2/token.v1.TokenService/ListTokens', (req, res) => {
    res.json({
        tokens: [
            { symbol: 'USDC', address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48', decimals: 6 },
            { symbol: 'ETH', address: '0x0000000000000000000000000000000000000000', decimals: 18 },
            { symbol: 'DAI', address: '0x6b175474e89094c44da98b954eedeac495271d0f', decimals: 18 }
        ],
        nextPageToken: null,
        error: null
    });
});
// mock Uniswap TokenService/GetTokenState 路由
mockTradingApi.post('/v2/token.v1.TokenService/GetTokenState', (req, res) => {
    res.json({
        token: req.body?.address || '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
        priceUSD: '1.00',
        liquidity: '1000000000000000000',
        error: null
    });
});
// mock Uniswap AccountService/GetAccountState 路由
mockTradingApi.post('/v2/account.v1.AccountService/GetAccountState', (req, res) => {
    res.json({
        account: {
            address: req.body?.address || '0x0000000000000000000000000000000000000000',
            balances: [
                { symbol: 'USDC', address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48', amount: '1000000', decimals: 6 },
                { symbol: 'ETH', address: '0x0000000000000000000000000000000000000000', amount: '500000000000000000', decimals: 18 }
            ],
            positions: [
                { id: 'mock-position-1', poolId: 'mock-pool-1', liquidity: '1000000000000000000' }
            ],
            error: null
        },
        error: null
    });
});
// mock Uniswap TransactionService/SubmitSwap 路由
mockTradingApi.post('/v2/transaction.v1.TransactionService/SubmitSwap', (req, res) => {
    res.json({
        txHash: '0xmocktxhash1234567890abcdef',
        status: 'success',
        error: null
    });
});
// mock Uniswap TransactionService/GetTransactionStatus 路由
mockTradingApi.post('/v2/transaction.v1.TransactionService/GetTransactionStatus', (req, res) => {
    res.json({
        txHash: req.body?.txHash || '0xmocktxhash1234567890abcdef',
        status: 'confirmed',
        blockNumber: 12345678,
        error: null
    });
});
// mock Uniswap AnalyticsService/GetPoolAnalytics 路由
mockTradingApi.post('/v2/analytics.v1.AnalyticsService/GetPoolAnalytics', (req, res) => {
    res.json({
        poolId: req.body?.poolId || 'mock-pool-1',
        volumeUSD24h: '123456.78',
        feesUSD24h: '1234.56',
        tvlUSD: '987654.32',
        apr: '0.12',
        error: null
    });
});
// mock Uniswap NotificationService/ListNotifications 路由
mockTradingApi.post('/v2/notification.v1.NotificationService/ListNotifications', (req, res) => {
    res.json({
        notifications: [
            { id: 'notif-1', type: 'swap', message: 'Your swap was successful!', timestamp: Date.now() },
            { id: 'notif-2', type: 'liquidity', message: 'Liquidity added to pool.', timestamp: Date.now() }
        ],
        nextPageToken: null,
        error: null
    });
});
// mock Uniswap UserService/GetUserPreferences 路由
mockTradingApi.post('/v2/user.v1.UserService/GetUserPreferences', (req, res) => {
    res.json({
        userId: req.body?.userId || 'mock-user-1',
        preferences: {
            slippage: '0.5',
            darkMode: true,
            language: 'en',
        },
        error: null
    });
});
// mock Uniswap GovernanceService/ListProposals 路由
mockTradingApi.post('/v2/governance.v1.GovernanceService/ListProposals', (req, res) => {
    res.json({
        proposals: [
            {
                id: 'proposal-1',
                title: 'Increase USDC Pool Rewards',
                description: 'Proposal to increase rewards for the USDC/ETH pool.',
                status: 'active',
                votesFor: '100000',
                votesAgainst: '5000',
                startTime: Date.now() - 86400000,
                endTime: Date.now() + 86400000,
            }
        ],
        nextPageToken: null,
        error: null
    });
});
// mock Uniswap GovernanceService/GetProposalState 路由
mockTradingApi.post('/v2/governance.v1.GovernanceService/GetProposalState', (req, res) => {
    res.json({
        proposal: {
            id: req.body?.proposalId || 'proposal-1',
            status: 'active',
            votesFor: '100000',
            votesAgainst: '5000',
            executed: false,
            error: null
        },
        error: null
    });
});
// mock Uniswap FeeService/GetFeeTiers 路由
mockTradingApi.post('/v2/fee.v1.FeeService/GetFeeTiers', (req, res) => {
    res.json({
        feeTiers: [500, 3000, 10000],
        error: null
    });
});
// mock Uniswap HealthService/GetStatus 路由
mockTradingApi.get('/v2/health.v1.HealthService/GetStatus', (req, res) => {
    res.json({
        status: 'ok',
        timestamp: Date.now(),
        error: null
    });
});
// mockTradingApi 扩展所有链/聚合器 quote 路由
const ALL_CHAINS = ['1', '56', '137', '42161', '10', '8453', '324', '59144', '43114'];
const ALL_AGGREGATORS = ['1inch', '0x', 'uniswapx', 'paraswap', 'jupiter', 'openocean'];
ALL_CHAINS.forEach(chainId => {
    ALL_AGGREGATORS.forEach(aggregator => {
        mockTradingApi.get(`/${chainId}/${aggregator}/quote`, (req, res) => {
            res.json({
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
        });
    });
});
// 全局兜底：所有未命中的 mockTradingApi 路由都返回标准 JSON 错误
mockTradingApi.use((req, res) => {
    res.status(404).json({ success: false, error: 'MockTradingApi route not found', path: req.originalUrl });
});
//# sourceMappingURL=mockTradingApi.js.map