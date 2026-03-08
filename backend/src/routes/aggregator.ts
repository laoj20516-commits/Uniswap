import express from 'express';
import axios from 'axios';
import apolloClient from '../graphql/client.js';
import { gql } from '@apollo/client/core/index.js';

const router = express.Router();

// GraphQL 查询
const GET_UNISWAP_QUOTE_QUERY = gql`
  query GetUniswapQuote($tokenIn: String!, $tokenOut: String!, $amount: String!) {
    pools(
      where: {
        and: [
          { token0_in: [$tokenIn, $tokenOut] },
          { token1_in: [$tokenIn, $tokenOut] }
        ]
      }
      orderBy: totalValueLockedUSD
      orderDirection: desc
      first: 5
    ) {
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
      token0Price
      token1Price
      volumeUSD
      feesUSD
      totalValueLockedUSD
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
    }
  }
`;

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
  } catch (e) {
    const err = e as any;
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
  } catch (e) {
    const err = e as any;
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
  } catch (e) {
    const err = e as any;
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
  } catch (e) {
    const err = e as any;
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
  } catch (e) {
    const err = e as any;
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
  } catch (e) {
    const err = e as any;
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

// Uniswap GraphQL 报价
router.get('/uniswap/graphql/quote', async (req, res) => {
  try {
    const { tokenIn, tokenOut, amount } = req.query;

    if (!tokenIn || !tokenOut || !amount) {
      return res.status(400).json({
        success: false,
        error: 'Missing required parameters: tokenIn, tokenOut, amount'
      });
    }

    // 使用 GraphQL 客户端获取 Uniswap 池子数据
    const result = await apolloClient.query({
      query: GET_UNISWAP_QUOTE_QUERY,
      variables: {
        tokenIn: String(tokenIn).toLowerCase(),
        tokenOut: String(tokenOut).toLowerCase(),
        amount: String(amount)
      }
    });

    const pools = result.data.pools;

    if (pools.length === 0) {
      return res.json({
        success: false,
        error: 'No pools found for the specified token pair',
        quote: {
          amountIn: amount,
          amountOut: '0',
          toTokenAmount: '0',
          gasUSD: '0',
          route: [],
          provider: 'uniswap-graphql',
          notice: 'No pools available',
          error: 'No pools found'
        }
      });
    }

    // 计算最佳报价（基于流动性）
    const bestPool = pools[0];
    const tokenInData = bestPool.token0.id.toLowerCase() === String(tokenIn).toLowerCase()
      ? bestPool.token0
      : bestPool.token1;
    const tokenOutData = bestPool.token0.id.toLowerCase() === String(tokenOut).toLowerCase()
      ? bestPool.token0
      : bestPool.token1;

    // 简单的价格计算（实际应该使用更复杂的算法）
    const amountInNum = parseFloat(String(amount));
    const tokenInPrice = parseFloat(tokenInData.priceUSD);
    const tokenOutPrice = parseFloat(tokenOutData.priceUSD);

    const amountOutUSD = amountInNum * tokenInPrice;
    const amountOut = amountOutUSD / tokenOutPrice;

    const quote = {
      amountIn: String(amount),
      amountOut: amountOut.toFixed(6),
      toTokenAmount: amountOut.toFixed(6),
      gasUSD: '0.05', // 估算
      route: [{
        pool: bestPool.id,
        tokenIn: tokenInData.id,
        tokenOut: tokenOutData.id,
        feeTier: bestPool.feeTier,
        liquidity: bestPool.liquidity
      }],
      provider: 'uniswap-graphql',
      notice: null,
      error: null,
      poolData: {
        id: bestPool.id,
        feeTier: bestPool.feeTier,
        liquidity: bestPool.liquidity,
        volumeUSD: bestPool.volumeUSD,
        feesUSD: bestPool.feesUSD,
        totalValueLockedUSD: bestPool.totalValueLockedUSD
      }
    };

    res.json({
      success: true,
      data: quote
    });
  } catch (error: any) {
    console.error('Error getting Uniswap quote via GraphQL:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Internal server error',
      quote: {
        amountIn: req.query.amount || '0',
        amountOut: '0',
        toTokenAmount: '0',
        gasUSD: '0',
        route: [],
        provider: 'uniswap-graphql',
        notice: null,
        error: error.message || 'Internal server error'
      }
    });
  }
});

// 获取代币价格
router.get('/uniswap/graphql/token/:tokenAddress/price', async (req, res) => {
  try {
    const { tokenAddress } = req.params;

    if (!tokenAddress) {
      return res.status(400).json({
        success: false,
        error: 'Token address is required'
      });
    }

    // 使用 GraphQL 客户端获取代币价格
    const result = await apolloClient.query({
      query: GET_TOKEN_PRICE_QUERY,
      variables: {
        tokenId: tokenAddress.toLowerCase()
      }
    });

    if (!result.data.token) {
      return res.status(404).json({
        success: false,
        error: 'Token not found'
      });
    }

    const token = result.data.token;

    res.json({
      success: true,
      data: {
        address: token.id,
        symbol: token.symbol,
        name: token.name,
        decimals: token.decimals,
        priceUSD: token.priceUSD,
        derivedETH: token.derivedETH,
        totalValueLockedUSD: token.totalValueLockedUSD,
        volumeUSD: token.volumeUSD
      }
    });
  } catch (error: any) {
    console.error('Error getting token price via GraphQL:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Internal server error'
    });
  }
});

export default router;
