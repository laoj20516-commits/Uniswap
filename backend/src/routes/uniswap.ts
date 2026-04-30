import express from 'express';
import { ChainId } from '@laotl5342/sdk-core';
import apolloClient from '../graphql/client.js';
import { gql } from '@apollo/client/core/index.js';
import { getChainFromChainId } from '../constants/chainAddresses.js';

const router = express.Router();

/** 与 backend GraphQL schema 一致：topTokens(chain, pageSize, orderBy)，Token 用 market(currency: USD) */
const GET_TOKENS_QUERY = gql`
  query GetTokens($chain: Chain!, $pageSize: Int!) {
    topTokens(chain: $chain, pageSize: $pageSize, orderBy: TOTAL_VALUE_LOCKED) {
      id
      chain
      address
      symbol
      name
      decimals
      market(currency: USD) {
        price { value }
        totalValueLocked { value }
        volume(duration: DAY) { value }
      }
    }
  }
`;

/** searchTokens(searchQuery, chains) */
const SEARCH_TOKENS_QUERY = gql`
  query SearchTokens($query: String!, $chains: [Chain!]) {
    searchTokens(searchQuery: $query, chains: $chains) {
      id
      chain
      address
      symbol
      name
      decimals
      market(currency: USD) {
        price { value }
        totalValueLocked { value }
        volume(duration: DAY) { value }
      }
    }
  }
`;

/** token(chain, address) + market(currency: USD) */
const GET_TOKEN_PRICE_QUERY = gql`
  query GetTokenPrice($chain: Chain!, $address: String!) {
    token(chain: $chain, address: $address) {
      id
      symbol
      name
      decimals
      market(currency: USD) {
        price { value }
        totalValueLocked { value }
        volume(duration: DAY) { value }
      }
    }
  }
`;

/** v3Pool(chain, address)，Token 价格用 market(currency: USD) */
const GET_POOL_DATA_QUERY = gql`
  query GetPoolData($chain: Chain!, $address: String!) {
    v3Pool(chain: $chain, address: $address) {
      id
      address
      feeTier
      totalLiquidity { value }
      cumulativeVolume(duration: DAY) { value }
      token0 {
        id
        address
        symbol
        name
        decimals
        market(currency: USD) { price { value } }
      }
      token1 {
        id
        address
        symbol
        name
        decimals
        market(currency: USD) { price { value } }
      }
    }
  }
`;

function chainIdToChain(chainId: number): string {
  return getChainFromChainId(chainId) ?? 'ETHEREUM';
}

// 获取代币列表
router.get('/tokens', async (req: any, res) => {
  try {
    const { chainId = ChainId.MAINNET, first = 100, skip = 0 } = req.query;
    const chain = chainIdToChain(Number(chainId));
    const pageSize = Math.min(Number(first) || 100, 100);

    const result = await apolloClient.query({
      query: GET_TOKENS_QUERY,
      variables: {
        chain,
        pageSize,
      },
    });

    const rawTokens = (result.data?.topTokens ?? []) as Array<{
      id?: string;
      address?: string;
      decimals?: number;
      symbol?: string;
      name?: string;
      market?: {
        price?: { value?: number };
        totalValueLocked?: { value?: number };
        volume?: { value?: number };
      };
    }>;
    const tokens = rawTokens.slice(Number(skip) || 0).map((token) => ({
      address: token.id ?? token.address,
      chainId: Number(chainId),
      decimals: token.decimals,
      symbol: token.symbol,
      name: token.name,
      priceUSD: token.market?.price?.value ?? null,
      totalValueLockedUSD: token.market?.totalValueLocked?.value ?? null,
      volumeUSD: token.market?.volume?.value ?? null,
      feesUSD: null,
    }));

    return res.json({ success: true, data: tokens });
  } catch (error) {
    req.logger?.error('Error fetching tokens via GraphQL', error);
    return res.status(500).json({ success: false, error: 'Failed to fetch tokens' });
  }
});

// 搜索代币
router.get('/tokens/search', async (req: any, res) => {
  try {
    const { query, chainId = ChainId.MAINNET, first = 20 } = req.query;
    if (!query) {
      return res.status(400).json({ success: false, error: 'Query parameter is required' });
    }
    const chain = chainIdToChain(Number(chainId));

    const result = await apolloClient.query({
      query: SEARCH_TOKENS_QUERY,
      variables: {
        query: String(query),
        chains: [chain],
      },
    });

    const rawTokens = (result.data?.searchTokens ?? []) as Array<{
      id?: string;
      address?: string;
      decimals?: number;
      symbol?: string;
      name?: string;
      market?: {
        price?: { value?: number };
        totalValueLocked?: { value?: number };
        volume?: { value?: number };
      };
    }>;
    const tokens = rawTokens.slice(0, Number(first) || 20).map((token) => ({
      address: token.id ?? token.address,
      chainId: Number(chainId),
      decimals: token.decimals,
      symbol: token.symbol,
      name: token.name,
      priceUSD: token.market?.price?.value ?? null,
      totalValueLockedUSD: token.market?.totalValueLocked?.value ?? null,
      volumeUSD: token.market?.volume?.value ?? null,
    }));

    return res.json({ success: true, data: tokens });
  } catch (error) {
    req.logger?.error('Error searching tokens via GraphQL', error);
    return res.status(500).json({ success: false, error: 'Failed to search tokens' });
  }
});

// 获取报价
router.post('/quote', async (req: any, res) => {
  try {
    const {
      tokenIn,
      tokenOut,
      amount,
      chainId = ChainId.MAINNET,
      slippageTolerance = 0.5
    } = req.body;

    if (!tokenIn || !tokenOut || !amount) {
      return res.status(400).json({
        success: false,
        error: 'tokenIn, tokenOut, and amount are required'
      });
    }

    const quote = await req.uniswapServices.quote.fetchQuote({
      tokenIn,
      tokenOut,
      amount,
      chainId: Number(chainId),
      slippageTolerance: Number(slippageTolerance)
    });

    // 返回符合 URAQuoteResponse 格式的响应
    // 如果 quote 已经是正确格式，直接返回；否则包装成正确格式
    if (quote.routing && quote.quote) {
      return res.json({
        routing: quote.routing,
        quote: quote.quote,
        allQuotes: []
      });
    }
    // 兼容旧格式，转换为新格式
    return res.json({
      routing: 'CLASSIC',
      quote,
      allQuotes: []
    });
  } catch (error) {
    req.logger?.error('Error fetching quote', error);
    return res.status(500).json({
      success: false,
      error: 'Failed to fetch quote',
      message: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

// 获取价格图表数据
router.get('/chart/:tokenAddress', async (req: any, res) => {
  try {
    const { tokenAddress } = req.params;
    const {
      timeframe = '1D',
      chainId = ChainId.MAINNET,
      limit = 100
    } = req.query;

    const chartData = await req.uniswapServices.chart.fetchPriceData(
      tokenAddress,
      Number(chainId),
      {
        timeframe: String(timeframe),
        limit: Number(limit)
      }
    );

    return res.json({ success: true, data: chartData });
  } catch (error) {
    req.logger?.error('Error fetching chart data', error);
    return res.status(500).json({ success: false, error: 'Failed to fetch chart data' });
  }
});

// 计算滑点容差
router.post('/slippage/calculate', async (req: any, res) => {
  try {
    const {
      tokenIn,
      tokenOut,
      amount,
      chainId = ChainId.MAINNET,
      userSlippageTolerance
    } = req.body;

    const slippage = req.uniswapServices.slippage.calculateSlippageTolerance({
      tokenIn,
      tokenOut,
      amount,
      chainId: Number(chainId),
      userSlippageTolerance: userSlippageTolerance ? Number(userSlippageTolerance) : undefined
    });

    return res.json({ success: true, data: slippage });
  } catch (error) {
    req.logger?.error('Error calculating slippage', error);
    return res.status(500).json({ success: false, error: 'Failed to calculate slippage' });
  }
});

// 获取滑点警告
router.post('/slippage/warning', async (req: any, res) => {
  try {
    const { slippageTolerance } = req.body;

    const warning = req.uniswapServices.slippage.getSlippageWarning(Number(slippageTolerance));

    return res.json({ success: true, data: warning });
  } catch (error) {
    req.logger?.error('Error getting slippage warning', error);
    return res.status(500).json({ success: false, error: 'Failed to get slippage warning' });
  }
});

// 执行交换
router.post('/swap', async (req: any, res) => {
  try {
    const {
      tokenIn,
      tokenOut,
      amount,
      recipient,
      chainId = ChainId.MAINNET,
      slippageTolerance = 0.5,
      deadline
    } = req.body;

    if (!tokenIn || !tokenOut || !amount || !recipient) {
      return res.status(400).json({
        success: false,
        error: 'tokenIn, tokenOut, amount, and recipient are required'
      });
    }

    const swapResult = await req.uniswapServices.swap.executeSwap({
      tokenIn,
      tokenOut,
      amount,
      recipient,
      chainId: Number(chainId),
      slippageTolerance: Number(slippageTolerance),
      deadline: deadline ? Number(deadline) : undefined
    });

    return res.json({ success: true, data: swapResult });
  } catch (error) {
    req.logger?.error('Error executing swap', error);
    return res.status(500).json({ success: false, error: 'Failed to execute swap' });
  }
});

// 获取交换报价
router.post('/swap/quote', async (req: any, res) => {
  try {
    const {
      tokenIn,
      tokenOut,
      amount,
      chainId = ChainId.MAINNET,
      slippageTolerance = 0.5
    } = req.body;

    if (!tokenIn || !tokenOut || !amount) {
      return res.status(400).json({
        success: false,
        error: 'tokenIn, tokenOut, and amount are required'
      });
    }

    const swapQuote = await req.uniswapServices.swap.getSwapQuote({
      tokenIn,
      tokenOut,
      amount,
      chainId: Number(chainId),
      slippageTolerance: Number(slippageTolerance)
    });

    return res.json({ success: true, data: swapQuote });
  } catch (error) {
    req.logger?.error('Error getting swap quote', error);
    return res.status(500).json({ success: false, error: 'Failed to get swap quote' });
  }
});

// 获取代币价格
router.get('/tokens/:address/price', async (req: any, res) => {
  try {
    const { address } = req.params;
    const { chainId = ChainId.MAINNET } = req.query;
    const chain = chainIdToChain(Number(chainId));

    const result = await apolloClient.query({
      query: GET_TOKEN_PRICE_QUERY,
      variables: {
        chain,
        address: (address as string).toLowerCase(),
      },
    });

    const token = result.data?.token as {
      id?: string;
      symbol?: string;
      name?: string;
      market?: {
        price?: { value?: number };
        totalValueLocked?: { value?: number };
        volume?: { value?: number };
      };
    } | null;

    if (!token) {
      return res.status(404).json({ success: false, error: 'Token not found' });
    }

    return res.json({
      success: true,
      data: {
        address: token.id,
        chainId: Number(chainId),
        symbol: token.symbol,
        name: token.name,
        priceUSD: token.market?.price?.value ?? null,
        derivedETH: null,
        totalValueLockedUSD: token.market?.totalValueLocked?.value ?? null,
        volumeUSD: token.market?.volume?.value ?? null,
        feesUSD: null,
      },
    });
  } catch (error) {
    req.logger?.error('Error fetching token price via GraphQL', error);
    return res.status(500).json({ success: false, error: 'Failed to fetch token price' });
  }
});

// 获取池子数据
router.get('/pools/:poolId', async (req: any, res) => {
  try {
    const { poolId } = req.params;
    const { chainId = ChainId.MAINNET } = req.query;
    const chain = chainIdToChain(Number(chainId));

    const result = await apolloClient.query({
      query: GET_POOL_DATA_QUERY,
      variables: {
        chain,
        address: (poolId as string).toLowerCase(),
      },
    });

    const pool = result.data?.v3Pool as {
      id?: string;
      address?: string;
      feeTier?: number;
      totalLiquidity?: { value?: number };
      cumulativeVolume?: (d: { duration: string }) => { value?: number };
      token0?: { id?: string; address?: string; symbol?: string; name?: string; decimals?: number; market?: { price?: { value?: number } } };
      token1?: { id?: string; address?: string; symbol?: string; name?: string; decimals?: number; market?: { price?: { value?: number } } };
    } | null;

    if (!pool) {
      return res.status(404).json({ success: false, error: 'Pool not found' });
    }

    const vol = pool.cumulativeVolume;
    const volumeUSD = typeof vol === 'object' && vol !== null && 'value' in vol ? (vol as { value?: number }).value : null;

    return res.json({
      success: true,
      data: {
        id: pool.id,
        chainId: Number(chainId),
        token0: {
          address: pool.token0?.id ?? pool.token0?.address,
          symbol: pool.token0?.symbol,
          name: pool.token0?.name,
          decimals: pool.token0?.decimals,
          priceUSD: pool.token0?.market?.price?.value ?? null,
        },
        token1: {
          address: pool.token1?.id ?? pool.token1?.address,
          symbol: pool.token1?.symbol,
          name: pool.token1?.name,
          decimals: pool.token1?.decimals,
          priceUSD: pool.token1?.market?.price?.value ?? null,
        },
        feeTier: pool.feeTier,
        liquidity: pool.totalLiquidity?.value ?? null,
        token0Price: null,
        token1Price: null,
        volumeUSD: volumeUSD ?? null,
        feesUSD: null,
        totalValueLockedUSD: pool.totalLiquidity?.value ?? null,
      },
    });
  } catch (error) {
    req.logger?.error('Error fetching pool data via GraphQL', error);
    return res.status(500).json({ success: false, error: 'Failed to fetch pool data' });
  }
});

export default router;
