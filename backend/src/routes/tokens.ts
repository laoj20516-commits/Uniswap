import express from 'express';
import apolloClient from '../graphql/client.js';
import { gql } from '@apollo/client/core/index.js';
import { getChainFromChainId } from '../constants/chainAddresses.js';

const router = express.Router();

/** 与 backend/src/graphql/schema.ts 一致：token(chain, address)，Token 无 totalSupply/volume/priceUSD 等，用 market(currency: USD) */
const GET_TOKEN_INFO_QUERY = gql`
  query GetTokenInfo($chain: Chain!, $address: String!) {
    token(chain: $chain, address: $address) {
      id
      chain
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

/** 使用 topV3Pools(chain, first, tokenFilter) 获取包含该代币的池子 */
const GET_TOKEN_POOLS_QUERY = gql`
  query GetTokenPools($chain: Chain!, $first: Int!, $tokenFilter: String!) {
    topV3Pools(chain: $chain, first: $first, tokenFilter: $tokenFilter) {
      id
      address
      feeTier
      totalLiquidity {
        value
      }
      cumulativeVolume(duration: DAY) {
        value
      }
      txCount
      token0 {
        id
        address
        symbol
        name
        decimals
        market(currency: USD) {
          price {
            value
          }
        }
      }
      token1 {
        id
        address
        symbol
        name
        decimals
        market(currency: USD) {
          price {
            value
          }
        }
      }
    }
  }
`;

/** 使用 token.market.priceHistory 替代 tokenDayDatas */
const GET_TOKEN_PRICE_HISTORY_QUERY = gql`
  query GetTokenPriceHistory($chain: Chain!, $address: String!, $duration: HistoryDuration!) {
    token(chain: $chain, address: $address) {
      id
      market(currency: USD) {
        priceHistory(duration: $duration) {
          timestamp
          value
        }
      }
    }
  }
`;

/** 将路由中的 networkName（如 ethereum、mainnet、1）映射为 Chain 枚举 */
function networkNameToChain(networkName: string): string {
  const raw = (networkName ?? '').toString().toLowerCase().trim();
  const byName: Record<string, number> = {
    ethereum: 1,
    mainnet: 1,
    arbitrum: 42161,
    polygon: 137,
    optimism: 10,
    base: 8453,
    bnb: 56,
    avalanche: 43114,
    celo: 42220,
    blast: 81457,
    zora: 7777777,
    zksync: 324,
    worldchain: 480,
    soneium: 234,
    unichain: 130,
    sepolia: 11155111,
    ethereum_sepolia: 11155111,
  };
  if (byName[raw] !== undefined) {return getChainFromChainId(byName[raw]) ?? 'ETHEREUM';}
  const n = parseInt(raw, 10);
  if (!Number.isNaN(n)) {return getChainFromChainId(n) ?? 'ETHEREUM';}
  return 'ETHEREUM';
}

// 代币基本信息
router.get('/:networkName/:tokenAddress', async (req, res) => {
  try {
    const { networkName, tokenAddress } = req.params;
    if (!tokenAddress) {
      return res.status(400).json({ error: 'Token address is required' });
    }
    const chain = networkNameToChain(networkName);

    const result = await apolloClient.query({
      query: GET_TOKEN_INFO_QUERY,
      variables: {
        chain,
        address: tokenAddress.toLowerCase(),
      },
    });

    const token = result.data?.token as {
      id?: string;
      symbol?: string;
      name?: string;
      decimals?: number;
      market?: {
        price?: { value?: number };
        totalValueLocked?: { value?: number };
        volume?: { value?: number };
      };
    } | null;

    if (!token) {
      return res.status(404).json({
        success: false,
        error: 'Token not found',
      });
    }

    const market = token.market;
    const priceUSD = market?.price?.value ?? null;
    const totalValueLockedUSD = market?.totalValueLocked?.value ?? null;
    const volumeUSD = market?.volume?.value ?? null;

    const tokenData = {
      id: token.id,
      symbol: token.symbol,
      name: token.name,
      decimals: token.decimals,
      totalSupply: null,
      price: {
        usd: priceUSD,
        eth: null,
      },
      volume: {
        usd: volumeUSD ?? 0,
        untracked: 0,
      },
      fees: { usd: null },
      stats: {
        txCount: null,
        poolCount: null,
        totalValueLocked: null,
        totalValueLockedUSD,
      },
      pools: [],
    };

    return res.json({
      success: true,
      data: tokenData,
    });
  } catch (error: unknown) {
    console.error('Error getting token info via GraphQL:', error);
    return res.status(500).json({
      success: false,
      error: 'Internal server error',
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
    const chain = networkNameToChain(networkName);
    const firstNum = Math.min(Number(first) || 20, 100);

    const result = await apolloClient.query({
      query: GET_TOKEN_POOLS_QUERY,
      variables: {
        chain,
        first: firstNum + Number(skip) || 0,
        tokenFilter: tokenAddress.toLowerCase(),
      },
    });

    const pools = (result.data?.topV3Pools ?? []) as Array<{
      id?: string;
      address?: string;
      feeTier?: number;
      totalLiquidity?: { value?: number };
      cumulativeVolume?: { value?: number };
      txCount?: number;
      token0?: { id?: string; symbol?: string; name?: string; decimals?: number; market?: { price?: { value?: number } } };
      token1?: { id?: string; symbol?: string; name?: string; decimals?: number; market?: { price?: { value?: number } } };
    }>;

    const list = pools.slice(Number(skip) || 0).map((pool) => ({
      id: pool.id,
      token0: {
        address: pool.token0?.id,
        symbol: pool.token0?.symbol,
        name: pool.token0?.name,
        decimals: pool.token0?.decimals,
        priceUSD: pool.token0?.market?.price?.value ?? null,
      },
      token1: {
        address: pool.token1?.id,
        symbol: pool.token1?.symbol,
        name: pool.token1?.name,
        decimals: pool.token1?.decimals,
        priceUSD: pool.token1?.market?.price?.value ?? null,
      },
      feeTier: pool.feeTier,
      liquidity: pool.totalLiquidity?.value ?? 0,
      token0Price: null,
      token1Price: null,
      volumeUSD: pool.cumulativeVolume?.value ?? 0,
      feesUSD: null,
      totalValueLockedUSD: pool.totalLiquidity?.value ?? 0,
      txCount: pool.txCount ?? null,
    }));

    return res.json({
      success: true,
      data: list,
    });
  } catch (error: unknown) {
    console.error('Error getting token pools via GraphQL:', error);
    return res.status(500).json({
      success: false,
      error: 'Internal server error',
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
    const chain = networkNameToChain(networkName);
    const duration = Number(days) >= 365 ? 'YEAR' : Number(days) >= 90 ? 'MONTH' : 'DAY';

    const result = await apolloClient.query({
      query: GET_TOKEN_PRICE_HISTORY_QUERY,
      variables: {
        chain,
        address: tokenAddress.toLowerCase(),
        duration,
      },
    });

    const token = result.data?.token as {
      market?: {
        priceHistory?: Array<{ timestamp?: number; value?: number }>;
      };
    } | null;
    const points = token?.market?.priceHistory ?? [];

    const priceHistory = (Array.isArray(points) ? points : []).map((p: { timestamp?: number; value?: number }) => ({
      date: p.timestamp ?? 0,
      priceUSD: p.value ?? 0,
      volumeUSD: 0,
      feesUSD: 0,
      totalValueLockedUSD: 0,
      high: p.value,
      low: p.value,
      open: p.value,
      close: p.value,
    }));

    return res.json({
      success: true,
      data: priceHistory,
    });
  } catch (error: unknown) {
    console.error('Error getting token price history via GraphQL:', error);
    return res.status(500).json({
      success: false,
      error: 'Internal server error',
    });
  }
});

export default router;
