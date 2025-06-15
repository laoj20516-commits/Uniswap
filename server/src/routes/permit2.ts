import { Router } from 'express';
import { AppDataSource } from '../../ormconfig';
import { PermitSigEntity } from '../entities/PermitSig';
import { requireApiKey } from '../middleware/auth';

const router = Router();

// 查询所有签名数据，支持分页、过滤、API-Key 鉴权
router.get('/list', requireApiKey, async (req, res) => {
  try {
    const page = Math.max(1, Number(req.query.page ?? 1));
    const limit = Math.min(100, Number(req.query.limit ?? 50)); // 上限 100
    const where: any = {};

    // 支持按地址、链ID、token地址筛选
    if (typeof req.query.address === 'string') where.address = req.query.address.toLowerCase();
    if (typeof req.query.chainId === 'string') where.chainId = Number(req.query.chainId);
    if (typeof req.query.token === 'string') where.token = req.query.token.toLowerCase();

    const repo = AppDataSource.getRepository(PermitSigEntity);
    const [rows, total] = await repo.findAndCount({
      where,
      order: { id: 'DESC' },
      take: limit,
      skip: (page - 1) * limit,
    });

    res.json({ total, page, limit, rows });
  } catch (error) {
    console.error('Error fetching permit signatures:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// 提交签名数据
router.post('/submit', requireApiKey, async (req, res) => {
  try {
    const { signature, permitData, from, chainId } = req.body;

    if (!signature || !permitData || !from || !chainId) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    const repo = AppDataSource.getRepository(PermitSigEntity);
    const permitSig = new PermitSigEntity();
    permitSig.address = from.toLowerCase();
    permitSig.chainId = chainId;
    permitSig.token = permitData.token.toLowerCase();
    permitSig.nonce = BigInt(permitData.nonce);
    permitSig.signature = signature;

    try {
      await repo.save(permitSig);
    } catch (err: any) {
      // 唯一约束冲突处理
      if (err.code === '23505') {
        return res.status(409).json({ error: 'Permit already exists for this address, chainId, token, nonce.' });
      }
      throw err;
    }

    res.json({
      status: 'success',
      txHash: null,
      processedAt: Date.now()
    });
  } catch (error) {
    console.error('Error saving permit signature:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
