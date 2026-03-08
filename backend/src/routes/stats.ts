import { Router } from 'express';
import { gql } from '@apollo/client/core/index.js';
import apolloClient from '../graphql/client.js';
import AppDataSource from '../ormconfig.js';
import { TransactionEntity } from '../entities/Transaction.js';
import { logger } from '../utils/logger.js';

const router = Router();

// 获取协议统计数据的 GraphQL 查询
const GET_PROTOCOL_STATS = gql`
  query GetProtocolStats {
    uniswapFactories(first: 1) {
      totalVolumeUSD
      totalFeesUSD
      totalValueLockedUSD
      txCount
      poolCount
    }
  }
`;

// 获取24小时交易量
const GET_24H_VOLUME = gql`
  query Get24HVolume {
    uniswapDayDatas(
      first: 1
      orderBy: date
      orderDirection: desc
    ) {
      date
      volumeUSD
      feesUSD
      tvlUSD
    }
  }
`;

// 获取代币统计
const GET_TOKEN_STATS = gql`
  query GetTokenStats($first: Int!) {
    tokens(
      first: $first
      orderBy: totalValueLockedUSD
      orderDirection: desc
      where: { totalValueLockedUSD_gt: "0" }
    ) {
      id
      symbol
      name
      totalValueLockedUSD
      volumeUSD
      txCount
    }
  }
`;

// 获取池子统计
const GET_POOL_STATS = gql`
  query GetPoolStats($first: Int!) {
    pools(
      first: $first
      orderBy: totalValueLockedUSD
      orderDirection: desc
      where: { totalValueLockedUSD_gt: "0" }
    ) {
      id
      token0 {
        symbol
      }
      token1 {
        symbol
      }
      totalValueLockedUSD
      volumeUSD
      txCount
      feeTier
    }
  }
`;

/* ────────── 获取总体统计 ────────── */
router.get('/overview', async (req, res) => {
  try {
    const { chainId } = req.query;
    const chain = chainId ? Number(chainId) : 1; // 默认主网

    // 获取协议统计数据
    const protocolResult = await apolloClient.query({
      query: GET_PROTOCOL_STATS,
      variables: { chain }
    });

    // 获取24小时数据
    const volumeResult = await apolloClient.query({
      query: GET_24H_VOLUME,
      variables: { chain }
    });

    // 获取交易统计
    const txRepo = AppDataSource.getRepository(TransactionEntity);
    const [totalTxs, pendingTxs, confirmedTxs, failedTxs] = await Promise.all([
      txRepo.count({ where: { chainId: chain } }),
      txRepo.count({ where: { chainId: chain, status: 'pending' } }),
      txRepo.count({ where: { chainId: chain, status: 'confirmed' } }),
      txRepo.count({ where: { chainId: chain, status: 'failed' } })
    ]);

    const protocolData = protocolResult.data.uniswapFactories[0];
    const volumeData = volumeResult.data.uniswapDayDatas[0];

    res.json({
      success: true,
      data: {
        protocol: {
          totalVolumeUSD: protocolData?.totalVolumeUSD || '0',
          totalFeesUSD: protocolData?.totalFeesUSD || '0',
          totalValueLockedUSD: protocolData?.totalValueLockedUSD || '0',
          txCount: protocolData?.txCount || '0',
          poolCount: protocolData?.poolCount || '0'
        },
        volume24h: {
          volumeUSD: volumeData?.volumeUSD || '0',
          feesUSD: volumeData?.feesUSD || '0',
          tvlUSD: volumeData?.tvlUSD || '0'
        },
        transactions: {
          total: totalTxs,
          pending: pendingTxs,
          confirmed: confirmedTxs,
          failed: failedTxs
        },
        chainId: chain
      }
    });
  } catch (error) {
    logger.error('Error fetching overview stats', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch overview stats'
    });
  }
});

/* ────────── 获取代币统计 ────────── */
router.get('/tokens', async (req, res) => {
  try {
    const { chainId, limit = 20 } = req.query;
    const chain = chainId ? Number(chainId) : 1;

    const result = await apolloClient.query({
      query: GET_TOKEN_STATS,
      variables: {
        first: Math.min(Number(limit), 100)
      }
    });

    res.json({
      success: true,
      data: {
        tokens: result.data.tokens,
        chainId: chain,
        limit: Number(limit)
      }
    });
  } catch (error) {
    logger.error('Error fetching token stats', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch token stats'
    });
  }
});

/* ────────── 获取池子统计 ────────── */
router.get('/pools', async (req, res) => {
  try {
    const { chainId, limit = 20 } = req.query;
    const chain = chainId ? Number(chainId) : 1;

    const result = await apolloClient.query({
      query: GET_POOL_STATS,
      variables: {
        first: Math.min(Number(limit), 100)
      }
    });

    res.json({
      success: true,
      data: {
        pools: result.data.pools,
        chainId: chain,
        limit: Number(limit)
      }
    });
  } catch (error) {
    logger.error('Error fetching pool stats', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch pool stats'
    });
  }
});

/* ────────── 获取交易统计 ────────── */
router.get('/transactions', async (req, res) => {
  try {
    const { chainId, period = '24h' } = req.query;
    const chain = chainId ? Number(chainId) : 1;

    const txRepo = AppDataSource.getRepository(TransactionEntity);

    // 计算时间范围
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
          createdAt: startTime
        }
      }),
      txRepo.count({
        where: {
          chainId: chain,
          status: 'pending',
          createdAt: startTime
        }
      }),
      txRepo.count({
        where: {
          chainId: chain,
          status: 'confirmed',
          createdAt: startTime
        }
      }),
      txRepo.count({
        where: {
          chainId: chain,
          status: 'failed',
          createdAt: startTime
        }
      }),
      txRepo.count({
        where: {
          chainId: chain,
          status: 'cancelled',
          createdAt: startTime
        }
      })
    ]);

    // 获取交易类型分布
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
          cancelled
        },
        typeDistribution: typeStats
      }
    });
  } catch (error) {
    logger.error('Error fetching transaction stats', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch transaction stats'
    });
  }
});

/* ────────── 获取实时数据 ────────── */
router.get('/realtime', async (req, res) => {
  try {
    const { chainId } = req.query;
    const chain = chainId ? Number(chainId) : 1;

    // 获取最新区块信息
    const latestBlockQuery = gql`
      query GetLatestBlock {
        _meta {
          block {
            number
            hash
          }
        }
      }
    `;

    const blockResult = await apolloClient.query({
      query: latestBlockQuery
    });

    // 获取最近交易
    const txRepo = AppDataSource.getRepository(TransactionEntity);
    const recentTxs = await txRepo.find({
      where: { chainId: chain },
      order: { createdAt: 'DESC' },
      take: 10
    });

    res.json({
      success: true,
      data: {
        chainId: chain,
        timestamp: new Date().toISOString(),
        latestBlock: blockResult.data._meta?.block,
        recentTransactions: recentTxs.map(tx => ({
          hash: tx.hash,
          from: tx.from,
          type: tx.type,
          status: tx.status,
          createdAt: tx.createdAt
        }))
      }
    });
  } catch (error) {
    logger.error('Error fetching realtime stats', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch realtime stats'
    });
  }
});

export default router;
