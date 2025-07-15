import { Router } from 'express';
import AppDataSource from '../ormconfig.js';
import { TransactionEntity } from '../entities/Transaction.js';
import { requireApiKey } from '../middleware/auth.js';
import { getRpcProviderByChainId } from '../utils/rpc.js';
import { Contract } from '@ethersproject/contracts';
import { logger } from '../utils/logger.js';

const router = Router();

/* ────────── 基础：健康检查 ────────── */
router.get('/health', (_req, res) => {
  res.status(200).json({ status: 'ok', timestamp: new Date().toISOString() });
});

/* ────────── 提交交易哈希 ────────── */
router.post('/submit', requireApiKey, async (req, res) => {
  try {
    const {
      hash,
      from,
      to,
      chainId,
      type = 'unknown',
      data,
      value,
      nonce,
      metadata
    } = req.body;

    if (!hash || !from || !chainId) {
      return res.status(400).json({
        success: false,
        error: 'Missing required fields: hash, from, chainId'
      });
    }

    // 验证哈希格式
    if (!/^0x[a-fA-F0-9]{64}$/.test(hash)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid transaction hash format'
      });
    }

    // 验证地址格式
    if (!/^0x[a-fA-F0-9]{40}$/.test(from)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid from address format'
      });
    }

    if (to && !/^0x[a-fA-F0-9]{40}$/.test(to)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid to address format'
      });
    }

    const repo = AppDataSource.getRepository(TransactionEntity);

    // 检查是否已存在
    const existingTx = await repo.findOne({
      where: { hash: hash.toLowerCase(), chainId }
    });

    if (existingTx) {
      return res.json({
        success: true,
        data: {
          id: existingTx.id,
          hash: existingTx.hash,
          status: existingTx.status,
          message: 'Transaction already exists'
        }
      });
    }

    // 创建新交易记录
    const transaction = new TransactionEntity();
    transaction.hash = hash.toLowerCase();
    transaction.from = from.toLowerCase();
    transaction.to = to?.toLowerCase();
    transaction.chainId = Number(chainId);
    transaction.type = type;
    transaction.status = 'pending';
    transaction.data = data;
    transaction.value = value;
    transaction.nonce = nonce ? Number(nonce) : 0;
    transaction.metadata = metadata;

    await repo.save(transaction);

    logger.info('Transaction submitted', {
      hash: transaction.hash,
      from: transaction.from,
      chainId: transaction.chainId,
      type: transaction.type
    });

    res.json({
      success: true,
      data: {
        id: transaction.id,
        hash: transaction.hash,
        status: transaction.status,
        message: 'Transaction submitted successfully'
      }
    });
  } catch (err) {
    logger.error('Error submitting transaction', err);
    res.status(500).json({
      success: false,
      error: 'Internal server error'
    });
  }
});

/* ────────── 查询交易状态 ────────── */
router.get('/status/:hash', async (req, res) => {
  try {
    const { hash } = req.params;
    const { chainId } = req.query;

    if (!hash || !chainId) {
      return res.status(400).json({
        success: false,
        error: 'Missing required parameters: hash, chainId'
      });
    }

    const repo = AppDataSource.getRepository(TransactionEntity);
    const transaction = await repo.findOne({
      where: {
        hash: hash.toLowerCase(),
        chainId: Number(chainId)
      }
    });

    if (!transaction) {
      return res.status(404).json({
        success: false,
        error: 'Transaction not found'
      });
    }

    // 如果状态是 pending，尝试从链上获取最新状态
    if (transaction.status === 'pending') {
      try {
        const provider = getRpcProviderByChainId(Number(chainId));
        const receipt = await provider.getTransactionReceipt(hash);

        if (receipt) {
          // 更新交易状态
          transaction.status = receipt.status === 1 ? 'confirmed' : 'failed';
          transaction.blockNumber = receipt.blockNumber;
          transaction.blockHash = receipt.blockHash;
          transaction.gasUsed = receipt.gasUsed.toNumber();
          transaction.effectiveGasPrice = receipt.effectiveGasPrice.toString();
          transaction.receipt = JSON.stringify(receipt);

          if (transaction.status === 'confirmed') {
            transaction.confirmedAt = new Date();
          }

          await repo.save(transaction);
        }
      } catch (error) {
        logger.warn('Failed to fetch transaction receipt from chain', {
          hash,
          chainId,
          error: error instanceof Error ? error.message : String(error)
        });
      }
    }

    res.json({
      success: true,
      data: {
        id: transaction.id,
        hash: transaction.hash,
        from: transaction.from,
        to: transaction.to,
        chainId: transaction.chainId,
        type: transaction.type,
        status: transaction.status,
        blockNumber: transaction.blockNumber,
        gasUsed: transaction.gasUsed,
        effectiveGasPrice: transaction.effectiveGasPrice,
        createdAt: transaction.createdAt,
        confirmedAt: transaction.confirmedAt,
        metadata: transaction.metadata
      }
    });
  } catch (err) {
    logger.error('Error getting transaction status', err);
    res.status(500).json({
      success: false,
      error: 'Internal server error'
    });
  }
});

/* ────────── 获取交易列表 ────────── */
router.get('/list', requireApiKey, async (req, res) => {
  try {
    const page = Math.max(1, Number(req.query.page ?? 1));
    const limit = Math.min(100, Number(req.query.limit ?? 50));
    const where: any = {};

    if (typeof req.query.from === 'string') {
      where.from = req.query.from.toLowerCase();
    }
    if (typeof req.query.chainId === 'string') {
      where.chainId = Number(req.query.chainId);
    }
    if (typeof req.query.type === 'string') {
      where.type = req.query.type;
    }
    if (typeof req.query.status === 'string') {
      where.status = req.query.status;
    }

    const repo = AppDataSource.getRepository(TransactionEntity);
    const [rows, total] = await repo.findAndCount({
      where,
      order: { createdAt: 'DESC' },
      take: limit,
      skip: (page - 1) * limit,
    });

    res.json({
      success: true,
      data: {
        total,
        page,
        limit,
        rows: rows.map(tx => ({
          id: tx.id,
          hash: tx.hash,
          from: tx.from,
          to: tx.to,
          chainId: tx.chainId,
          type: tx.type,
          status: tx.status,
          blockNumber: tx.blockNumber,
          gasUsed: tx.gasUsed,
          effectiveGasPrice: tx.effectiveGasPrice,
          createdAt: tx.createdAt,
          confirmedAt: tx.confirmedAt,
          metadata: tx.metadata
        }))
      }
    });
  } catch (err) {
    logger.error('Error fetching transaction list', err);
    res.status(500).json({
      success: false,
      error: 'Internal server error'
    });
  }
});

/* ────────── 更新交易状态 ────────── */
router.put('/update/:hash', requireApiKey, async (req, res) => {
  try {
    const { hash } = req.params;
    const { chainId, status, blockNumber, blockHash, gasUsed, effectiveGasPrice, receipt, error } = req.body;

    if (!hash || !chainId || !status) {
      return res.status(400).json({
        success: false,
        error: 'Missing required fields: hash, chainId, status'
      });
    }

    const repo = AppDataSource.getRepository(TransactionEntity);
    const transaction = await repo.findOne({
      where: {
        hash: hash.toLowerCase(),
        chainId: Number(chainId)
      }
    });

    if (!transaction) {
      return res.status(404).json({
        success: false,
        error: 'Transaction not found'
      });
    }

    // 更新交易信息
    transaction.status = status;
    if (blockNumber) transaction.blockNumber = Number(blockNumber);
    if (blockHash) transaction.blockHash = blockHash;
    if (gasUsed) transaction.gasUsed = Number(gasUsed);
    if (effectiveGasPrice) transaction.effectiveGasPrice = effectiveGasPrice;
    if (receipt) transaction.receipt = receipt;
    if (error) transaction.error = error;

    if (status === 'confirmed') {
      transaction.confirmedAt = new Date();
    }

    await repo.save(transaction);

    logger.info('Transaction updated', {
      hash: transaction.hash,
      status: transaction.status,
      chainId: transaction.chainId
    });

    res.json({
      success: true,
      data: {
        id: transaction.id,
        hash: transaction.hash,
        status: transaction.status,
        message: 'Transaction updated successfully'
      }
    });
  } catch (err) {
    logger.error('Error updating transaction', err);
    res.status(500).json({
      success: false,
      error: 'Internal server error'
    });
  }
});

/* ────────── 获取交易统计 ────────── */
router.get('/stats', requireApiKey, async (req, res) => {
  try {
    const { chainId } = req.query;
    const where: any = {};

    if (typeof chainId === 'string') {
      where.chainId = Number(chainId);
    }

    const repo = AppDataSource.getRepository(TransactionEntity);

    const [total, pending, confirmed, failed, cancelled] = await Promise.all([
      repo.count({ where }),
      repo.count({ where: { ...where, status: 'pending' } }),
      repo.count({ where: { ...where, status: 'confirmed' } }),
      repo.count({ where: { ...where, status: 'failed' } }),
      repo.count({ where: { ...where, status: 'cancelled' } })
    ]);

    // 获取今日交易数
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayCount = await repo.count({
      where: {
        ...where,
        createdAt: today
      }
    });

    res.json({
      success: true,
      data: {
        total,
        pending,
        confirmed,
        failed,
        cancelled,
        todayCount,
        chainId: chainId ? Number(chainId) : 'all'
      }
    });
  } catch (err) {
    logger.error('Error fetching transaction stats', err);
    res.status(500).json({
      success: false,
      error: 'Internal server error'
    });
  }
});

export default router;
