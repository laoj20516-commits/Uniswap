import { Router } from 'express';
import { gql } from '@apollo/client/core/index.js';
import apolloClient from '../graphql/client.js';
import { getCurrentUnixTimestamp } from '../services/time-helpers/index.js';

const router = Router();

// 获取代币价格历史数据
const GET_TOKEN_PRICE_HISTORY = gql`
  query GetTokenPriceHistory($tokenAddress: String!, $startTime: Int!, $endTime: Int!) {
    tokenDayDatas(
      where: {
        token: $tokenAddress,
        date_gte: $startTime,
        date_lte: $endTime
      }
      orderBy: date
      orderDirection: asc
    ) {
      date
      priceUSD
      volume
      totalValueLockedUSD
      high
      low
      open
      close
    }
  }
`;

// 获取池子交易量数据
const GET_POOL_VOLUME = gql`
  query GetPoolVolume($poolAddress: String!, $startTime: Int!, $endTime: Int!) {
    poolDayDatas(
      where: {
        pool: $poolAddress,
        date_gte: $startTime,
        date_lte: $endTime
      }
      orderBy: date
      orderDirection: asc
    ) {
      date
      volumeUSD
      tvlUSD
      feesUSD
      token0Price
      token1Price
    }
  }
`;

// 获取代币价格历史
router.get('/token/:address/price-history', async (req, res) => {
  try {
    const { address } = req.params;
    const { startTime, endTime, period = '1D' } = req.query;

    // 计算时间范围
    const now = getCurrentUnixTimestamp();
    const end = endTime ? parseInt(endTime as string) : now;
    const start = startTime ? parseInt(startTime as string) : end - (24 * 60 * 60); // 默认24小时

    const result = await apolloClient.query({
      query: GET_TOKEN_PRICE_HISTORY,
      variables: {
        tokenAddress: address.toLowerCase(),
        startTime: start,
        endTime: end
      }
    });

    res.json({
      success: true,
      data: result.data.tokenDayDatas,
      meta: {
        tokenAddress: address,
        startTime: start,
        endTime: end,
        period
      }
    });
  } catch (error) {
    console.error('获取代币价格历史失败:', error);
    res.status(500).json({
      success: false,
      error: '获取代币价格历史失败',
      details: error instanceof Error ? error.message : '未知错误'
    });
  }
});

// 获取池子交易量数据
router.get('/pool/:address/volume', async (req, res) => {
  try {
    const { address } = req.params;
    const { startTime, endTime } = req.query;

    const now = getCurrentUnixTimestamp();
    const end = endTime ? parseInt(endTime as string) : now;
    const start = startTime ? parseInt(startTime as string) : end - (7 * 24 * 60 * 60); // 默认7天

    const result = await apolloClient.query({
      query: GET_POOL_VOLUME,
      variables: {
        poolAddress: address.toLowerCase(),
        startTime: start,
        endTime: end
      }
    });

    res.json({
      success: true,
      data: result.data.poolDayDatas,
      meta: {
        poolAddress: address,
        startTime: start,
        endTime: end
      }
    });
  } catch (error) {
    console.error('获取池子交易量失败:', error);
    res.status(500).json({
      success: false,
      error: '获取池子交易量失败',
      details: error instanceof Error ? error.message : '未知错误'
    });
  }
});

// 获取热门代币列表
const GET_TOP_TOKENS = gql`
  query GetTopTokens($first: Int!) {
    tokens(
      first: $first
      orderBy: totalValueLockedUSD
      orderDirection: desc
      where: { totalValueLockedUSD_gt: "0" }
    ) {
      id
      symbol
      name
      decimals
      totalSupply
      volume
      volumeUSD
      untrackedVolumeUSD
      totalValueLocked
      totalValueLockedUSD
      priceUSD
      feesUSD
      txCount
      poolCount
    }
  }
`;

router.get('/tokens/top', async (req, res) => {
  try {
    const { limit = 20 } = req.query;

    const result = await apolloClient.query({
      query: GET_TOP_TOKENS,
      variables: {
        first: parseInt(limit as string)
      }
    });

    res.json({
      success: true,
      data: result.data.tokens,
      meta: {
        limit: parseInt(limit as string)
      }
    });
  } catch (error) {
    console.error('获取热门代币失败:', error);
    res.status(500).json({
      success: false,
      error: '获取热门代币失败',
      details: error instanceof Error ? error.message : '未知错误'
    });
  }
});

// 获取热门池子列表
const GET_TOP_POOLS = gql`
  query GetTopPools($first: Int!) {
    pools(
      first: $first
      orderBy: totalValueLockedUSD
      orderDirection: desc
      where: { totalValueLockedUSD_gt: "0" }
    ) {
      id
      token0 {
        id
        symbol
        name
        decimals
      }
      token1 {
        id
        symbol
        name
        decimals
      }
      feeTier
      liquidity
      sqrtPrice
      token0Price
      token1Price
      tick
      volumeUSD
      volume
      untrackedVolumeUSD
      totalValueLockedUSD
      totalValueLockedToken0
      totalValueLockedToken1
      txCount
    }
  }
`;

router.get('/pools/top', async (req, res) => {
  try {
    const { limit = 20 } = req.query;

    const result = await apolloClient.query({
      query: GET_TOP_POOLS,
      variables: {
        first: parseInt(limit as string)
      }
    });

    res.json({
      success: true,
      data: result.data.pools,
      meta: {
        limit: parseInt(limit as string)
      }
    });
  } catch (error) {
    console.error('获取热门池子失败:', error);
    res.status(500).json({
      success: false,
      error: '获取热门池子失败',
      details: error instanceof Error ? error.message : '未知错误'
    });
  }
});

export default router;
