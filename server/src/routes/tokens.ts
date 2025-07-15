import express from 'express';
import apolloClient from '../graphql/client.js';
import { gql } from '@apollo/client/core/index.js';

const router = express.Router();

// GraphQL 查询
const GET_TOKEN_INFO_QUERY = gql`
  query GetTokenInfo($tokenId: ID!) {
    token(id: $tokenId) {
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
        feeTier
        liquidity
        volumeUSD
        feesUSD
        totalValueLockedUSD
      }
    }
  }
`;

const GET_TOKEN_POOLS_QUERY = gql`
  query GetTokenPools($tokenId: ID!, $first: Int!, $skip: Int!) {
    pools(
      where: {
        or: [
          { token0: $tokenId },
          { token1: $tokenId }
        ]
      }
      first: $first
      skip: $skip
      orderBy: totalValueLockedUSD
      orderDirection: desc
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
      sqrtPrice
      tick
      token0Price
      token1Price
      volumeUSD
      feesUSD
      totalValueLockedUSD
      txCount
    }
  }
`;

const GET_TOKEN_PRICE_HISTORY_QUERY = gql`
  query GetTokenPriceHistory($tokenId: ID!, $first: Int!) {
    tokenDayDatas(
      where: { token: $tokenId }
      first: $first
      orderBy: date
      orderDirection: desc
    ) {
      date
      priceUSD
      volumeUSD
      feesUSD
      totalValueLockedUSD
      high
      low
      open
      close
    }
  }
`;

// 代币基本信息
router.get('/:networkName/:tokenAddress', async (req, res) => {
  try {
    const { networkName, tokenAddress } = req.params;

    if (!tokenAddress) {
      return res.status(400).json({ error: 'Token address is required' });
    }

    // 使用 GraphQL 客户端获取代币信息
    const result = await apolloClient.query({
      query: GET_TOKEN_INFO_QUERY,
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

    // 格式化返回数据
    const tokenData = {
      id: token.id,
      symbol: token.symbol,
      name: token.name,
      decimals: token.decimals,
      totalSupply: token.totalSupply,
      price: {
        usd: token.priceUSD,
        eth: token.derivedETH
      },
      volume: {
        usd: token.volumeUSD,
        untracked: token.untrackedVolumeUSD
      },
      fees: {
        usd: token.feesUSD
      },
      stats: {
        txCount: token.txCount,
        poolCount: token.poolCount,
        totalValueLocked: token.totalValueLocked,
        totalValueLockedUSD: token.totalValueLockedUSD
      },
      pools: token.whitelistPools.map((pool: any) => ({
        id: pool.id,
        feeTier: pool.feeTier,
        liquidity: pool.liquidity,
        volumeUSD: pool.volumeUSD,
        feesUSD: pool.feesUSD,
        totalValueLockedUSD: pool.totalValueLockedUSD,
        token0Price: pool.token0Price,
        token1Price: pool.token1Price
      }))
    };

    res.json({
      success: true,
      data: tokenData
    });
  } catch (error: any) {
    console.error('Error getting token info via GraphQL:', error);
    res.status(500).json({
      success: false,
      error: 'Internal server error'
    });
  }
});

// 获取代币池子列表
router.get('/:networkName/:tokenAddress/pools', async (req, res) => {
  try {
    const { networkName, tokenAddress } = req.params;
    const { first = 20, skip = 0 } = req.query;

    if (!tokenAddress) {
      return res.status(400).json({ error: 'Token address is required' });
    }

    // 使用 GraphQL 客户端获取代币池子
    const result = await apolloClient.query({
      query: GET_TOKEN_POOLS_QUERY,
      variables: {
        tokenId: tokenAddress.toLowerCase(),
        first: Number(first),
        skip: Number(skip)
      }
    });

    const pools = result.data.pools.map((pool: any) => ({
      id: pool.id,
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
      totalValueLockedUSD: pool.totalValueLockedUSD,
      txCount: pool.txCount
    }));

    res.json({
      success: true,
      data: pools
    });
  } catch (error: any) {
    console.error('Error getting token pools via GraphQL:', error);
    res.status(500).json({
      success: false,
      error: 'Internal server error'
    });
  }
});

// 获取代币价格历史
router.get('/:networkName/:tokenAddress/price-history', async (req, res) => {
  try {
    const { networkName, tokenAddress } = req.params;
    const { days = 30 } = req.query;

    if (!tokenAddress) {
      return res.status(400).json({ error: 'Token address is required' });
    }

    // 使用 GraphQL 客户端获取价格历史
    const result = await apolloClient.query({
      query: GET_TOKEN_PRICE_HISTORY_QUERY,
      variables: {
        tokenId: tokenAddress.toLowerCase(),
        first: Number(days)
      }
    });

    const priceHistory = result.data.tokenDayDatas.map((dayData: any) => ({
      date: dayData.date,
      priceUSD: dayData.priceUSD,
      volumeUSD: dayData.volumeUSD,
      feesUSD: dayData.feesUSD,
      totalValueLockedUSD: dayData.totalValueLockedUSD,
      high: dayData.high,
      low: dayData.low,
      open: dayData.open,
      close: dayData.close
    }));

    res.json({
      success: true,
      data: priceHistory
    });
  } catch (error: any) {
    console.error('Error getting token price history via GraphQL:', error);
    res.status(500).json({
      success: false,
      error: 'Internal server error'
    });
  }
});

export default router;
