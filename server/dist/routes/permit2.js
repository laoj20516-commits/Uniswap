import { Router } from 'express';
import { AppDataSource } from '../ormconfig.js';
import { PermitSigEntity } from '../entities/PermitSig.js';
import { requireApiKey } from '../middleware/auth.js';
const router = Router();
// 健康检查接口
router.get('/health', (req, res) => {
    res.status(200).json({ status: 'ok', timestamp: new Date().toISOString() });
});
// 查询所有签名数据，支持分页、过滤、API-Key 鉴权
router.get('/list', requireApiKey, async (req, res) => {
    try {
        const page = Math.max(1, Number(req.query.page ?? 1));
        const limit = Math.min(100, Number(req.query.limit ?? 50));
        const where = {};
        // 支持按地址、链ID、token地址筛选
        if (typeof req.query.address === 'string')
            where.address = req.query.address.toLowerCase();
        if (typeof req.query.chainId === 'string')
            where.chainId = Number(req.query.chainId);
        if (typeof req.query.token === 'string')
            where.token = req.query.token.toLowerCase();
        const repo = AppDataSource.getRepository(PermitSigEntity);
        const [rows, total] = await repo.findAndCount({
            where,
            order: { id: 'DESC' },
            take: limit,
            skip: (page - 1) * limit,
        });
        res.json({ total, page, limit, rows });
    }
    catch (error) {
        console.error('[permit2] Error fetching permit signatures:', error);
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
        // 幂等插入，若已存在则忽略
        try {
            await repo.createQueryBuilder()
                .insert()
                .into(PermitSigEntity)
                .values(permitSig)
                .orIgnore()
                .execute();
            return res.status(200).json({ ok: true });
        }
        catch (err) {
            console.error('[permit2] Error inserting permit2 signature:', err);
            return res.status(500).json({ error: 'Internal server error' });
        }
    }
    catch (error) {
        console.error('[permit2] Error saving permit signature:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});
export default router;
//# sourceMappingURL=permit2.js.map