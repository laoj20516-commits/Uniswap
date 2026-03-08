import express from 'express';
import { ChainId } from '@laotl5342/sdk-core';
import apolloClient from '../graphql/client.js';
import { gql } from '@apollo/client/core/index.js';

const router = express.Router();

// GraphQL 查询
const GET_TOKENS_QUERY = gql`
  query GetTokens($first: Int!, $skip: Int!) {
    tokens(first: $first, skip: $skip, orderBy: totalValueLockedUSD, orderDirection: desc) {
      id
      symbol
      name
      decimals
      totalSupply
      volume
      volumeUSD
      untrackedVolumeUSD
      feesUSD
      txCount
      poolCount
      totalValueLocked
      totalValueLockedUSD
      priceUSD
      derivedETH
      whitelistPools {
        id
        token0Price
        token1Price
      }
    }
  }
`;

const SEARCH_TOKENS_QUERY = gql`
  query SearchTokens($query: String!, $first: Int!) {
    tokens(
      where: {
        or: [
          { symbol_contains_nocase: $query },
          { name_contains_nocase: $query },
          { id_contains_nocase: $query }
        ]
      }
      first: $first
      orderBy: totalValueLockedUSD
      orderDirection: desc
    ) {
      id
      symbol
      name
      decimals
      totalValueLockedUSD
      priceUSD
      volumeUSD
    }
  }
`;

const GET_TOKEN_PRICE_QUERY = gql`
  query GetTokenPrice($tokenId: ID!) {
    token(id: $tokenId) {
      id
      symbol
      name
      decimals
      priceUSD
      derivedETH
      totalValueLockedUSD
      volumeUSD
      feesUSD
    }
  }
`;

const GET_POOL_DATA_QUERY = gql`
  query GetPoolData($poolId: ID!) {
    pool(id: $poolId) {
      id
      token0 {
        id
        symbol
        name
        decimals
        priceUSD
      }
      token1 {
        id
        symbol
        name
        decimals
        priceUSD
      }
      feeTier
      liquidity
      sqrtPrice
      tick
      token0Price
      token1Price
      volumeUSD
      feesUSD
      totalValueLockedUSD
    }
  }
`;

// 获取代币列表
router.get('/tokens', async (req: any, res) => {
  try {
    const { chainId = ChainId.MAINNET, first = 100, skip = 0 } = req.query;

    // 使用 GraphQL 客户端获取代币数据
    const result = await apolloClient.query({
      query: GET_TOKENS_QUERY,
      variables: {
        first: Number(first),
        skip: Number(skip)
      }
    });

    const tokens = result.data.tokens.map((token: any) => ({
      address: token.id,
      chainId: Number(chainId),
      decimals: token.decimals,
      symbol: token.symbol,
      name: token.name,
      priceUSD: token.priceUSD,
      totalValueLockedUSD: token.totalValueLockedUSD,
      volumeUSD: token.volumeUSD,
      feesUSD: token.feesUSD
    }));

    res.json({ success: true, data: tokens });
  } catch (error) {
    req.logger?.error('Error fetching tokens via GraphQL', error);
    res.status(500).json({ success: false, error: 'Failed to fetch tokens' });
  }
});

// 搜索代币
router.get('/tokens/search', async (req: any, res) => {
  try {
    const { query, chainId = ChainId.MAINNET, first = 20 } = req.query;
    if (!query) {
      return res.status(400).json({ success: false, error: 'Query parameter is required' });
    }

    // 使用 GraphQL 客户端搜索代币
    const result = await apolloClient.query({
      query: SEARCH_TOKENS_QUERY,
      variables: {
      query: String(query),
        first: Number(first)
      }
    });

    const tokens = result.data.tokens.map((token: any) => ({
      address: token.id,
      chainId: Number(chainId),
      decimals: token.decimals,
      symbol: token.symbol,
      name: token.name,
      priceUSD: token.priceUSD,
      totalValueLockedUSD: token.totalValueLockedUSD,
      volumeUSD: token.volumeUSD
    }));

    res.json({ success: true, data: tokens });
  } catch (error) {
    req.logger?.error('Error searching tokens via GraphQL', error);
    res.status(500).json({ success: false, error: 'Failed to search tokens' });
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
      res.json({
        routing: quote.routing,
        quote: quote.quote,
        allQuotes: []
      });
    } else {
      // 兼容旧格式，转换为新格式
      res.json({
        routing: 'CLASSIC',
        quote: quote,
        allQuotes: []
      });
    }
  } catch (error) {
    req.logger?.error('Error fetching quote', error);
    res.status(500).json({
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

    res.json({ success: true, data: chartData });
  } catch (error) {
    req.logger?.error('Error fetching chart data', error);
    res.status(500).json({ success: false, error: 'Failed to fetch chart data' });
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

    res.json({ success: true, data: slippage });
  } catch (error) {
    req.logger?.error('Error calculating slippage', error);
    res.status(500).json({ success: false, error: 'Failed to calculate slippage' });
  }
});

// 获取滑点警告
router.post('/slippage/warning', async (req: any, res) => {
  try {
    const { slippageTolerance } = req.body;

    const warning = req.uniswapServices.slippage.getSlippageWarning(Number(slippageTolerance));

    res.json({ success: true, data: warning });
  } catch (error) {
    req.logger?.error('Error getting slippage warning', error);
    res.status(500).json({ success: false, error: 'Failed to get slippage warning' });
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

    res.json({ success: true, data: swapResult });
  } catch (error) {
    req.logger?.error('Error executing swap', error);
    res.status(500).json({ success: false, error: 'Failed to execute swap' });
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

    res.json({ success: true, data: swapQuote });
  } catch (error) {
    req.logger?.error('Error getting swap quote', error);
    res.status(500).json({ success: false, error: 'Failed to get swap quote' });
  }
});

// 获取代币价格
router.get('/tokens/:address/price', async (req: any, res) => {
  try {
    const { address } = req.params;
    const { chainId = ChainId.MAINNET } = req.query;

    // 使用 GraphQL 客户端获取代币价格
    const result = await apolloClient.query({
      query: GET_TOKEN_PRICE_QUERY,
      variables: {
        tokenId: address.toLowerCase()
      }
    });

    if (!result.data.token) {
      return res.status(404).json({ success: false, error: 'Token not found' });
    }

    const token = result.data.token;
    res.json({
      success: true,
      data: {
        address: token.id,
        chainId: Number(chainId),
        symbol: token.symbol,
        name: token.name,
        priceUSD: token.priceUSD,
        derivedETH: token.derivedETH,
        totalValueLockedUSD: token.totalValueLockedUSD,
        volumeUSD: token.volumeUSD,
        feesUSD: token.feesUSD
      }
    });
  } catch (error) {
    req.logger?.error('Error fetching token price via GraphQL', error);
    res.status(500).json({ success: false, error: 'Failed to fetch token price' });
  }
});

// 获取池子数据
router.get('/pools/:poolId', async (req: any, res) => {
  try {
    const { poolId } = req.params;
    const { chainId = ChainId.MAINNET } = req.query;

    // 使用 GraphQL 客户端获取池子数据
    const result = await apolloClient.query({
      query: GET_POOL_DATA_QUERY,
      variables: {
        poolId: poolId.toLowerCase()
      }
    });

    if (!result.data.pool) {
      return res.status(404).json({ success: false, error: 'Pool not found' });
    }

    const pool = result.data.pool;
    res.json({
      success: true,
      data: {
        id: pool.id,
        chainId: Number(chainId),
        token0: {
          address: pool.token0.id,
          symbol: pool.token0.symbol,
          name: pool.token0.name,
          decimals: pool.token0.decimals,
          priceUSD: pool.token0.priceUSD
        },
        token1: {
          address: pool.token1.id,
          symbol: pool.token1.symbol,
          name: pool.token1.name,
          decimals: pool.token1.decimals,
          priceUSD: pool.token1.priceUSD
        },
        feeTier: pool.feeTier,
        liquidity: pool.liquidity,
        token0Price: pool.token0Price,
        token1Price: pool.token1Price,
        volumeUSD: pool.volumeUSD,
        feesUSD: pool.feesUSD,
        totalValueLockedUSD: pool.totalValueLockedUSD
      }
    });
  } catch (error) {
    req.logger?.error('Error fetching pool data via GraphQL', error);
    res.status(500).json({ success: false, error: 'Failed to fetch pool data' });
  }
});

export default router;
