import { Router } from 'express';
import { gql } from '@apollo/client/core/index.js';
import apolloClient from '../graphql/client.js';
import { getCurrentUnixTimestamp } from '../services/time-helpers/index.js';
import { getChainFromChainId } from '../constants/chainAddresses.js';

const router = Router();

/** 与 backend/src/graphql/schema.ts 一致：无 tokenDayDatas/poolDayDatas，用 token.market.priceHistory 与 v3Pool.historicalVolume */
const GET_TOKEN_PRICE_HISTORY = gql`
  query GetTokenPriceHistory($chain: Chain!, $address: String!, $duration: HistoryDuration!) {
    token(chain: $chain, address: $address) {
      id
      market(currency: USD) {
        priceHistory(duration: $duration) {
          id
          timestamp
          value
        }
      }
    }
  }
`;

const GET_POOL_VOLUME = gql`
  query GetPoolVolume($chain: Chain!, $address: String!, $duration: HistoryDuration!) {
    v3Pool(chain: $chain, address: $address) {
      id
      address
      historicalVolume(duration: $duration) {
        id
        timestamp
        value
      }
    }
  }
`;

const GET_TOP_TOKENS = gql`
  query GetTopTokens($chain: Chain!, $pageSize: Int!, $orderBy: TokenSortableField!) {
    topTokens(chain: $chain, pageSize: $pageSize, orderBy: $orderBy) {
      id
      address
      symbol
      name
      decimals
      market(currency: USD) {
        price {
          value
        }
        totalValueLocked {
          value
        }
        volume(duration: DAY) {
          value
        }
      }
    }
  }
`;

const GET_TOP_POOLS = gql`
  query GetTopPools($chain: Chain!, $first: Int!) {
    topV3Pools(chain: $chain, first: $first) {
      id
      address
      feeTier
      totalLiquidity {
        value
      }
      token0 {
        id
        address
        symbol
        name
        decimals
      }
      token1 {
        id
        address
        symbol
        name
        decimals
      }
      cumulativeVolume(duration: DAY) {
        value
      }
    }
  }
`;

function getChainParam(chainIdOrChain?: string): string {
  const raw = (chainIdOrChain ?? '1').toString().toUpperCase();
  if (raw === '1' || raw === 'ETHEREUM' || raw === 'MAINNET') {return 'ETHEREUM';}
  const n = parseInt(raw, 10);
  if (!Number.isNaN(n)) {
    return getChainFromChainId(n) ?? 'ETHEREUM';
  }
  return raw;
}

// 获取代币价格历史
router.get('/token/:address/price-history', async (req, res) => {
  try {
    const { address } = req.params;
    const { startTime, endTime, period = '1D', chain: chainParam } = req.query;
    const chain = getChainParam(chainParam as string);

    const now = getCurrentUnixTimestamp();
    const end = endTime ? parseInt(endTime as string) : now;
    const start = startTime ? parseInt(startTime as string) : end - 24 * 60 * 60;

    const result = await apolloClient.query({
      query: GET_TOKEN_PRICE_HISTORY,
      variables: {
        chain,
        address: (address as string).toLowerCase(),
        duration: 'DAY',
      },
    });

    const token = result.data?.token;
    const points = token?.market?.priceHistory ?? [];

    const data = (Array.isArray(points) ? points : []).map((p: { timestamp?: number; value?: number }) => ({
      date: p.timestamp ?? 0,
      priceUSD: p.value ?? 0,
      volume: 0,
      totalValueLockedUSD: 0,
      high: p.value,
      low: p.value,
      open: p.value,
      close: p.value,
    }));

    res.json({
      success: true,
      data,
      meta: {
        tokenAddress: address,
        startTime: start,
        endTime: end,
        period,
      },
    });
  } catch (error) {
    console.error('获取代币价格历史失败:', error);
    res.status(500).json({
      success: false,
      error: '获取代币价格历史失败',
      details: error instanceof Error ? error.message : '未知错误',
    });
  }
});

// 获取池子交易量数据
router.get('/pool/:address/volume', async (req, res) => {
  try {
    const { address } = req.params;
    const { startTime, endTime, chain: chainParam } = req.query;
    const chain = getChainParam(chainParam as string);

    const now = getCurrentUnixTimestamp();
    const end = endTime ? parseInt(endTime as string) : now;
    const start = startTime ? parseInt(startTime as string) : end - 7 * 24 * 60 * 60;

    const result = await apolloClient.query({
      query: GET_POOL_VOLUME,
      variables: {
        chain,
        address: (address as string).toLowerCase(),
        duration: 'DAY',
      },
    });

    const pool = result.data?.v3Pool;
    const points = pool?.historicalVolume ?? [];

    const data = (Array.isArray(points) ? points : []).map((p: { timestamp?: number; value?: number }) => ({
      date: p.timestamp ?? 0,
      volumeUSD: p.value ?? 0,
      tvlUSD: 0,
      feesUSD: 0,
      token0Price: 0,
      token1Price: 0,
    }));

    res.json({
      success: true,
      data,
      meta: {
        poolAddress: address,
        startTime: start,
        endTime: end,
      },
    });
  } catch (error) {
    console.error('获取池子交易量失败:', error);
    res.status(500).json({
      success: false,
      error: '获取池子交易量失败',
      details: error instanceof Error ? error.message : '未知错误',
    });
  }
});

// 获取热门代币列表
router.get('/tokens/top', async (req, res) => {
  try {
    const { limit = 20, chain: chainParam } = req.query;
    const chain = getChainParam(chainParam as string);
    const pageSize = Math.min(Number(limit) || 20, 100);

    const result = await apolloClient.query({
      query: GET_TOP_TOKENS,
      variables: {
        chain,
        pageSize,
        orderBy: 'TOTAL_VALUE_LOCKED',
      },
    });

    const tokens = (result.data?.topTokens ?? []).map((t: Record<string, unknown>) => ({
      id: t.id,
      symbol: t.symbol,
      name: t.name,
      decimals: t.decimals,
      totalSupply: null,
      volume: (t.market as { volume?: { value?: number } })?.volume?.value ?? 0,
      volumeUSD: (t.market as { volume?: { value?: number } })?.volume?.value ?? 0,
      untrackedVolumeUSD: 0,
      totalValueLocked: (t.market as { totalValueLocked?: { value?: number } })?.totalValueLocked?.value ?? 0,
      totalValueLockedUSD: (t.market as { totalValueLocked?: { value?: number } })?.totalValueLocked?.value ?? 0,
      priceUSD: (t.market as { price?: { value?: number } })?.price?.value ?? 0,
      feesUSD: 0,
      txCount: null,
      poolCount: null,
    }));

    res.json({
      success: true,
      data: tokens,
      meta: { limit: pageSize },
    });
  } catch (error) {
    console.error('获取热门代币失败:', error);
    res.status(500).json({
      success: false,
      error: '获取热门代币失败',
      details: error instanceof Error ? error.message : '未知错误',
    });
  }
});

// 获取热门池子列表
router.get('/pools/top', async (req, res) => {
  try {
    const { limit = 20, chain: chainParam } = req.query;
    const chain = getChainParam(chainParam as string);
    const first = Math.min(Number(limit) || 20, 100);

    const result = await apolloClient.query({
      query: GET_TOP_POOLS,
      variables: {
        chain,
        first,
      },
    });

    const pools = (result.data?.topV3Pools ?? []).map((p: Record<string, unknown>) => ({
      id: p.id,
      token0: (p.token0 as Record<string, unknown>) ?? {},
      token1: (p.token1 as Record<string, unknown>) ?? {},
      feeTier: p.feeTier,
      liquidity: (p.totalLiquidity as { value?: number })?.value ?? 0,
      sqrtPrice: null,
      token0Price: null,
      token1Price: null,
      volumeUSD: (p.cumulativeVolume as { value?: number })?.value ?? 0,
      volume: (p.cumulativeVolume as { value?: number })?.value ?? 0,
      untrackedVolumeUSD: 0,
      totalValueLockedUSD: (p.totalLiquidity as { value?: number })?.value ?? 0,
      totalValueLockedToken0: null,
      totalValueLockedToken1: null,
      txCount: null,
    }));

    res.json({
      success: true,
      data: pools,
      meta: { limit: first },
    });
  } catch (error) {
    console.error('获取热门池子失败:', error);
    res.status(500).json({
      success: false,
      error: '获取热门池子失败',
      details: error instanceof Error ? error.message : '未知错误',
    });
  }
});

export default router;
