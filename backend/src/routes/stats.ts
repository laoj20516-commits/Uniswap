import { Router } from 'express';
import { gql } from '@apollo/client/core/index.js';
import apolloClient from '../graphql/client.js';
import AppDataSource from '../ormconfig.js';
import { MoreThanOrEqual } from 'typeorm';
import { TransactionEntity } from '../entities/Transaction.js';
import { getLogger } from '../utils/logger.js';
import { getChainFromChainId } from '../constants/chainAddresses.js';

const router = Router();

/** 与 backend/src/graphql/schema.ts 一致：无 uniswapFactories/uniswapDayDatas/_meta，用 historicalProtocolVolume、dailyProtocolTvl、topTokens、topV3Pools */
const GET_PROTOCOL_VOLUME_AND_TVL = gql`
  query GetProtocolVolumeAndTvl($chain: Chain!, $version: ProtocolVersion!) {
    historicalProtocolVolume(chain: $chain, version: $version, duration: DAY) {
      id
      timestamp
      value
    }
    dailyProtocolTvl(chain: $chain, version: $version) {
      id
      timestamp
      value
    }
  }
`;

const GET_TOKEN_STATS = gql`
  query GetTokenStats($chain: Chain!, $pageSize: Int!, $orderBy: TokenSortableField!) {
    topTokens(chain: $chain, pageSize: $pageSize, orderBy: $orderBy) {
      id
      symbol
      name
      market(currency: USD) {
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

const GET_POOL_STATS = gql`
  query GetPoolStats($chain: Chain!, $first: Int!) {
    topV3Pools(chain: $chain, first: $first) {
      id
      address
      token0 {
        symbol
      }
      token1 {
        symbol
      }
      totalLiquidity {
        value
      }
      cumulativeVolume(duration: DAY) {
        value
      }
      txCount
      feeTier
    }
  }
`;

function chainIdToChain(chainId: number): string {
  return getChainFromChainId(chainId) ?? 'ETHEREUM';
}

/* ────────── 获取总体统计 ────────── */
router.get('/overview', async (req, res) => {
  try {
    const { chainId } = req.query;
    const chain = chainId ? Number(chainId) : 1;
    const chainEnum = chainIdToChain(chain);

    const protocolResult = await apolloClient.query({
      query: GET_PROTOCOL_VOLUME_AND_TVL,
      variables: {
        chain: chainEnum,
        version: 'V3',
      },
    });

    const volumeSeries = (protocolResult.data?.historicalProtocolVolume ?? []) as Array<{ timestamp: number; value: number }>;
    const tvlSeries = (protocolResult.data?.dailyProtocolTvl ?? []) as Array<{ timestamp: number; value: number }>;
    const latestVolume = volumeSeries.length > 0 ? volumeSeries[volumeSeries.length - 1] : null;
    const latestTvl = tvlSeries.length > 0 ? tvlSeries[tvlSeries.length - 1] : null;
    const totalVolumeUSD = volumeSeries.reduce((sum, p) => sum + (p.value ?? 0), 0);
    const totalFeesUSD = 0;

    const txRepo = AppDataSource.getRepository(TransactionEntity);
    const [totalTxs, pendingTxs, confirmedTxs, failedTxs] = await Promise.all([
      txRepo.count({ where: { chainId: chain } }),
      txRepo.count({ where: { chainId: chain, status: 'pending' } }),
      txRepo.count({ where: { chainId: chain, status: 'confirmed' } }),
      txRepo.count({ where: { chainId: chain, status: 'failed' } }),
    ]);

    res.json({
      success: true,
      data: {
        protocol: {
          totalVolumeUSD: String(totalVolumeUSD),
          totalFeesUSD: String(totalFeesUSD),
          totalValueLockedUSD: latestTvl?.value != null ? String(latestTvl.value) : '0',
          txCount: String(totalTxs),
          poolCount: '0',
        },
        volume24h: {
          volumeUSD: latestVolume?.value != null ? String(latestVolume.value) : '0',
          feesUSD: String(totalFeesUSD),
          tvlUSD: latestTvl?.value != null ? String(latestTvl.value) : '0',
        },
        transactions: {
          total: totalTxs,
          pending: pendingTxs,
          confirmed: confirmedTxs,
          failed: failedTxs,
        },
        chainId: chain,
      },
    });
  } catch (error) {
    getLogger().error('Error fetching overview stats', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch overview stats',
    });
  }
});

/* ────────── 获取代币统计 ────────── */
router.get('/tokens', async (req, res) => {
  try {
    const { chainId, limit = 20 } = req.query;
    const chain = chainId ? Number(chainId) : 1;
    const chainEnum = chainIdToChain(chain);
    const pageSize = Math.min(Number(limit) || 20, 100);

    const result = await apolloClient.query({
      query: GET_TOKEN_STATS,
      variables: {
        chain: chainEnum,
        pageSize,
        orderBy: 'TOTAL_VALUE_LOCKED',
      },
    });

    const tokens = (result.data?.topTokens ?? []).map((t: Record<string, unknown>) => ({
      id: t.id,
      symbol: t.symbol,
      name: t.name,
      totalValueLockedUSD: (t.market as { totalValueLocked?: { value?: number } })?.totalValueLocked?.value ?? 0,
      volumeUSD: (t.market as { volume?: { value?: number } })?.volume?.value ?? 0,
      txCount: null,
    }));

    res.json({
      success: true,
      data: {
        tokens,
        chainId: chain,
        limit: pageSize,
      },
    });
  } catch (error) {
    getLogger().error('Error fetching token stats', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch token stats',
    });
  }
});

/* ────────── 获取池子统计 ────────── */
router.get('/pools', async (req, res) => {
  try {
    const { chainId, limit = 20 } = req.query;
    const chain = chainId ? Number(chainId) : 1;
    const chainEnum = chainIdToChain(chain);
    const first = Math.min(Number(limit) || 20, 100);

    const result = await apolloClient.query({
      query: GET_POOL_STATS,
      variables: {
        chain: chainEnum,
        first,
      },
    });

    const pools = (result.data?.topV3Pools ?? []).map((p: Record<string, unknown>) => ({
      id: p.id,
      token0: (p.token0 as { symbol?: string }) ?? {},
      token1: (p.token1 as { symbol?: string }) ?? {},
      totalValueLockedUSD: (p.totalLiquidity as { value?: number })?.value ?? 0,
      volumeUSD: (p.cumulativeVolume as { value?: number })?.value ?? 0,
      txCount: p.txCount,
      feeTier: p.feeTier,
    }));

    res.json({
      success: true,
      data: {
        pools,
        chainId: chain,
        limit: first,
      },
    });
  } catch (error) {
    getLogger().error('Error fetching pool stats', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch pool stats',
    });
  }
});

/* ────────── 获取交易统计 ────────── */
router.get('/transactions', async (req, res) => {
  try {
    const { chainId, period = '24h' } = req.query;
    const chain = chainId ? Number(chainId) : 1;

    const txRepo = AppDataSource.getRepository(TransactionEntity);

    const now = new Date();
    let startTime: Date;

    switch (period) {
      case '1h':
        startTime = new Date(now.getTime() - 60 * 60 * 1000);
        break;
      case '24h':
        startTime = new Date(now.getTime() - 24 * 60 * 60 * 1000);
        break;
      case '7d':
        startTime = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
        break;
      case '30d':
        startTime = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
        break;
      default:
        startTime = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    }

    const [total, pending, confirmed, failed, cancelled] = await Promise.all([
      txRepo.count({
        where: {
          chainId: chain,
          createdAt: MoreThanOrEqual(startTime),
        },
      }),
      txRepo.count({
        where: {
          chainId: chain,
          status: 'pending',
          createdAt: MoreThanOrEqual(startTime),
        },
      }),
      txRepo.count({
        where: {
          chainId: chain,
          status: 'confirmed',
          createdAt: MoreThanOrEqual(startTime),
        },
      }),
      txRepo.count({
        where: {
          chainId: chain,
          status: 'failed',
          createdAt: MoreThanOrEqual(startTime),
        },
      }),
      txRepo.count({
        where: {
          chainId: chain,
          status: 'cancelled',
          createdAt: MoreThanOrEqual(startTime),
        },
      }),
    ]);

    const typeStats = await txRepo
      .createQueryBuilder('tx')
      .select('tx.type', 'type')
      .addSelect('COUNT(*)', 'count')
      .where('tx.chainId = :chainId', { chainId: chain })
      .andWhere('tx.createdAt >= :startTime', { startTime })
      .groupBy('tx.type')
      .getRawMany();

    res.json({
      success: true,
      data: {
        period,
        chainId: chain,
        summary: {
          total,
          pending,
          confirmed,
          failed,
          cancelled,
        },
        typeDistribution: typeStats,
      },
    });
  } catch (error) {
    getLogger().error('Error fetching transaction stats', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch transaction stats',
    });
  }
});

/* ────────── 获取实时数据 ────────── */
router.get('/realtime', async (req, res) => {
  try {
    const { chainId } = req.query;
    const chain = chainId ? Number(chainId) : 1;

    const txRepo = AppDataSource.getRepository(TransactionEntity);
    const recentTxs = await txRepo.find({
      where: { chainId: chain },
      order: { createdAt: 'DESC' },
      take: 10,
    });

    res.json({
      success: true,
      data: {
        chainId: chain,
        timestamp: new Date().toISOString(),
        latestBlock: null,
        recentTransactions: recentTxs.map((tx) => ({
          hash: tx.hash,
          from: tx.from,
          type: tx.type,
          status: tx.status,
          createdAt: tx.createdAt,
        })),
      },
    });
  } catch (error) {
    getLogger().error('Error fetching realtime stats', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch realtime stats',
    });
  }
});

export default router;
