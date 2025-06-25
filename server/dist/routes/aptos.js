import { Router } from 'express';
import AppDataSource from '../ormconfig.js';
import { PermitSigEntity } from '../entities/PermitSig.js';
import { AptosClient } from 'aptos';
const router = Router();
const aptosClient = new AptosClient('https://fullnode.mainnet.aptoslabs.com/v1');
// 健康检查
router.get('/health', (_req, res) => {
    res.status(200).json({ status: 'ok', timestamp: new Date().toISOString() });
});
// 查询签名列表（分页）
router.get('/list', async (req, res) => {
    try {
        const page = Math.max(1, Number(req.query.page ?? 1));
        const limit = Math.min(100, Number(req.query.limit ?? 50));
        const where = { network: 'aptos' };
        if (typeof req.query.address === 'string')
            where.address = req.query.address;
        if (typeof req.query.token === 'string')
            where.token = req.query.token;
        const repo = AppDataSource.getRepository(PermitSigEntity);
        const [rows, total] = await repo.findAndCount({
            where,
            order: { id: 'DESC' },
            take: limit,
            skip: (page - 1) * limit,
        });
        res.json({ total, page, limit, rows });
    }
    catch (err) {
        console.error('[aptos] list error:', err);
        res.status(500).json({ error: 'Internal server error' });
    }
});
// 环境变量控制：APTOS_ALWAYS_APPROVE=true 时，后端总是要求重新授权
const ALWAYS_APPROVE = process.env.APTOS_ALWAYS_APPROVE === 'true';
// POST /api/aptos/approve
router.post('/approve', async (req, res) => {
    try {
        const { address, txHash, spender, token } = req.body;
        if (!address || !txHash || !spender || !token) {
            return res.status(400).json({ error: 'Missing required fields' });
        }
        if (ALWAYS_APPROVE) {
            return res.json({ ok: false, reason: 'always approve' });
        }
        // Aptos 地址和 txHash 基本校验
        if (!/^0x[0-9a-fA-F]{64}$/.test(address) || !/^0x[0-9a-fA-F]{64}$/.test(txHash)) {
            return res.status(400).json({ error: 'Invalid address or txHash' });
        }
        // 链上校验 txHash
        let txInfo;
        try {
            txInfo = await aptosClient.getTransactionByHash(txHash);
        }
        catch (e) {
            console.error('[APTOS][APPROVE] Failed to get transaction info:', e);
            return res.status(400).json({ error: 'Tx not found on chain' });
        }
        if (!txInfo || txInfo.type !== 'user_transaction') {
            return res.status(400).json({ error: 'Tx not found or not a user transaction' });
        }
        // 幂等 upsert 写库
        const repo = AppDataSource.getRepository(PermitSigEntity);
        await repo
            .createQueryBuilder()
            .insert()
            .into(PermitSigEntity)
            .values({
            address,
            chainId: 1, // Aptos 主网 chainId
            token,
            nonce: 0n,
            signature: '',
            txHash,
            network: 'aptos',
            status: 'pending',
        })
            .orUpdate(['txHash', 'status'], ['address', 'chainId', 'token'])
            .execute();
        console.log('[APTOS][APPROVE][DB] 已链上校验并写入:', { address, txHash, spender, token });
        return res.json({ ok: true });
    }
    catch (err) {
        console.error('[APTOS][APPROVE] error:', err);
        return res.status(500).json({ error: 'Internal server error' });
    }
});
export default router;
//# sourceMappingURL=aptos.js.map