import express from 'express';
import apolloClient from '../graphql/client.js';
import { gql } from '@apollo/client/core/index.js';

const router = express.Router();

// GraphQL 查询
const GET_TOKEN_EXPLORE_DATA_QUERY = gql`
  query GetTokenExploreData($tokenId: ID!) {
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
      }
    }
  }
`;

const GET_POOL_EXPLORE_DATA_QUERY = gql`
  query GetPoolExploreData($poolId: ID!) {
    pool(id: $poolId) {
      id
      token0 {
        id
        symbol
        name
        decimals
        priceUSD
        totalValueLockedUSD
        volumeUSD
      }
      token1 {
        id
        symbol
        name
        decimals
        priceUSD
        totalValueLockedUSD
        volumeUSD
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
      poolDayData(first: 7, orderBy: date, orderDirection: desc) {
        date
        volumeUSD
        feesUSD
        totalValueLockedUSD
        high
        low
        open
        close
      }
    }
  }
`;

const GET_TOP_TOKENS_QUERY = gql`
  query GetTopTokens($first: Int!, $skip: Int!) {
    tokens(first: $first, skip: $skip, orderBy: totalValueLockedUSD, orderDirection: desc) {
      id
      symbol
      name
      decimals
      totalValueLockedUSD
      priceUSD
      volumeUSD
      feesUSD
      txCount
      poolCount
    }
  }
`;

const GET_TOP_POOLS_QUERY = gql`
  query GetTopPools($first: Int!, $skip: Int!) {
    pools(first: $first, skip: $skip, orderBy: totalValueLockedUSD, orderDirection: desc) {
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
      txCount
    }
  }
`;

// 代币数据增强
router.get('/tokens/:networkName/:tokenAddress', async (req, res) => {
  try {
    const { networkName, tokenAddress } = req.params;

    if (!tokenAddress) {
      return res.status(400).json({ error: 'Token address is required' });
    }

    // 使用 GraphQL 客户端获取代币探索数据
    const result = await apolloClient.query({
      query: GET_TOKEN_EXPLORE_DATA_QUERY,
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

    // 格式化探索数据
    const exploreData = {
      token: {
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
        }
      },
      pools: token.whitelistPools.map((pool: any) => ({
        id: pool.id,
        feeTier: pool.feeTier,
        liquidity: pool.liquidity,
        volumeUSD: pool.volumeUSD,
        feesUSD: pool.feesUSD,
        totalValueLockedUSD: pool.totalValueLockedUSD,
        token0Price: pool.token0Price,
        token1Price: pool.token1Price,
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
      }
      }))
    };

    res.json({
      success: true,
      data: exploreData
    });
  } catch (error: any) {
    console.error('Error getting token explore data via GraphQL:', error);
    res.status(500).json({
      success: false,
      error: 'Internal server error'
    });
  }
});

// 池子数据增强
router.get('/pools/:networkName/:poolAddress', async (req, res) => {
  try {
    const { networkName, poolAddress } = req.params;

    if (!poolAddress) {
      return res.status(400).json({ error: 'Pool address is required' });
    }

    // 使用 GraphQL 客户端获取池子探索数据
    const result = await apolloClient.query({
      query: GET_POOL_EXPLORE_DATA_QUERY,
      variables: {
        poolId: poolAddress.toLowerCase()
      }
    });

    if (!result.data.pool) {
      return res.status(404).json({
        success: false,
        error: 'Pool not found'
      });
    }

    const pool = result.data.pool;

    // 格式化池子探索数据
    const exploreData = {
      pool: {
        id: pool.id,
        token0: {
          address: pool.token0.id,
          symbol: pool.token0.symbol,
          name: pool.token0.name,
          decimals: pool.token0.decimals,
          priceUSD: pool.token0.priceUSD,
          totalValueLockedUSD: pool.token0.totalValueLockedUSD,
          volumeUSD: pool.token0.volumeUSD
        },
        token1: {
          address: pool.token1.id,
          symbol: pool.token1.symbol,
          name: pool.token1.name,
          decimals: pool.token1.decimals,
          priceUSD: pool.token1.priceUSD,
          totalValueLockedUSD: pool.token1.totalValueLockedUSD,
          volumeUSD: pool.token1.volumeUSD
        },
        feeTier: pool.feeTier,
        liquidity: pool.liquidity,
        token0Price: pool.token0Price,
        token1Price: pool.token1Price,
        volumeUSD: pool.volumeUSD,
        feesUSD: pool.feesUSD,
        totalValueLockedUSD: pool.totalValueLockedUSD,
        txCount: pool.txCount
      },
      priceHistory: pool.poolDayData.map((dayData: any) => ({
        date: dayData.date,
        volumeUSD: dayData.volumeUSD,
        feesUSD: dayData.feesUSD,
        totalValueLockedUSD: dayData.totalValueLockedUSD,
        high: dayData.high,
        low: dayData.low,
        open: dayData.open,
        close: dayData.close
      }))
    };

    res.json({
      success: true,
      data: exploreData
    });
  } catch (error: any) {
    console.error('Error getting pool explore data via GraphQL:', error);
    res.status(500).json({
      success: false,
      error: 'Internal server error'
    });
  }
});

// 获取热门代币
router.get('/tokens/:networkName/top', async (req, res) => {
  try {
    const { networkName } = req.params;
    const { first = 20, skip = 0 } = req.query;

    // 使用 GraphQL 客户端获取热门代币
    const result = await apolloClient.query({
      query: GET_TOP_TOKENS_QUERY,
      variables: {
        first: Number(first),
        skip: Number(skip)
      }
    });

    const topTokens = result.data.tokens.map((token: any) => ({
      address: token.id,
      symbol: token.symbol,
      name: token.name,
      decimals: token.decimals,
      totalValueLockedUSD: token.totalValueLockedUSD,
      priceUSD: token.priceUSD,
      volumeUSD: token.volumeUSD,
      feesUSD: token.feesUSD,
      txCount: token.txCount,
      poolCount: token.poolCount
    }));

    res.json({
      success: true,
      data: topTokens
    });
  } catch (error: any) {
    console.error('Error getting top tokens via GraphQL:', error);
    res.status(500).json({
      success: false,
      error: 'Internal server error'
    });
  }
});

// 获取热门池子
router.get('/pools/:networkName/top', async (req, res) => {
  try {
    const { networkName } = req.params;
    const { first = 20, skip = 0 } = req.query;

    // 使用 GraphQL 客户端获取热门池子
    const result = await apolloClient.query({
      query: GET_TOP_POOLS_QUERY,
      variables: {
        first: Number(first),
        skip: Number(skip)
      }
    });

    const topPools = result.data.pools.map((pool: any) => ({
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
      data: topPools
    });
  } catch (error: any) {
    console.error('Error getting top pools via GraphQL:', error);
    res.status(500).json({
      success: false,
      error: 'Internal server error'
    });
  }
});

export default router;
