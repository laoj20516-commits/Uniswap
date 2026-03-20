import { Router } from 'express';
import AppDataSource from '../ormconfig.js';
import { PermitSigEntity } from '../entities/PermitSig.js';
import { requireApiKey } from '../middleware/auth.js';
import { getRpcProviderByChainId } from '../utils/rpc.js';
import { getPermit2Address, SPENDER_ADDRESS } from '../utils/permit2address.js';
import { PERMIT2_ABI } from '../utils/permit2abi.js';
import { Contract } from '@ethersproject/contracts';
import { parseRequest, REQUEST_VALIDATION_ERROR } from '../utils/validateRequestBody.js';

const router = Router();

/* ────────── 基础：健康检查 ────────── */
router.get('/health', (_req, res) => {
  res.status(200).json({ status: 'ok', timestamp: new Date().toISOString() });
});

/* ────────── 查询签名列表（分页+鉴权） ────────── */
router.get('/list', requireApiKey, async (req, res) => {
  try {
    const page  = Math.max(1, Number(req.query.page  ?? 1));
    const limit = Math.min(100, Number(req.query.limit ?? 50));
    const where: any = {};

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
      take : limit,
      skip : (page - 1) * limit,
    });

    res.json({ total, page, limit, rows });
  } catch (err) {
    console.error('[permit2] list error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/* ────────── 提交签名 ────────── */
router.post('/submit', requireApiKey, async (req, res) => {
  try {
    const parsed = parseRequest<{ signature: string; permitData: { token: string; nonce: string | number }; from: string; chainId: string | number }>(req, { apiType: 'Permit2' });
    if (!parsed.success) {
      return res.status(400).json(REQUEST_VALIDATION_ERROR.formatDetail(parsed.error));
    }
    const { signature, permitData, from, chainId } = parsed.data;

    console.log('[permit2] 收到签名数据:', { signature, permitData, from, chainId });

    const repo = AppDataSource.getRepository(PermitSigEntity);
    const sig  = new PermitSigEntity();
    sig.address    = from.toLowerCase();
    sig.chainId    = Number(chainId);
    sig.token      = permitData.token.toLowerCase();
    sig.nonce      = permitData.nonce.toString();
    sig.signature  = signature;

    // 幂等插入
    await repo.createQueryBuilder()
      .insert()
      .into(PermitSigEntity)
      .values({
        address: sig.address,
        chainId: sig.chainId,
        token: sig.token,
        nonce: sig.nonce,
        signature: sig.signature,
      })
      .orIgnore()    // 幂等插入，不报错
      .execute();

    return res.json({ ok: true });
  } catch (err) {
    console.error('[permit2] submit error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/* ────────── 查询 Permit2 状态 ──────────
   - 若 .env.defaults 中 PERMIT2_ALWAYS_SIGN=true，则永远返回 hasPermit=false
   - 否则按数据库记录判断
──────────────────────────────────────── */
router.get('/status', async (req, res) => {
  // 调试日志，确保环境变量生效
  console.log('PERMIT2_ALWAYS_SIGN:', process.env.PERMIT2_ALWAYS_SIGN);
  if (process.env.PERMIT2_ALWAYS_SIGN === 'true') {
    return res.json({ hasPermit: false, nonce: '0' });
  }

  const { address, chainId, token } = req.query;
  if (!address || !chainId || !token) {
    return res.status(400).json({ error: 'Missing required params' });
  }

  const owner   = (address as string).toLowerCase();
  const cid     = Number(chainId);
  const tokenLc = (token as string).toLowerCase();

  try {
    const repo = AppDataSource.getRepository(PermitSigEntity);
    // ① 先查数据库
    const found = await repo.findOne({
      where: { address: owner, chainId: cid, token: tokenLc },
      order: { id: 'DESC' },
    });
    if (found) {
      // Fix for 'found.nonce' is possibly 'null'.
      return res.json({
        hasPermit: true,
        nonce    : found.nonce !== null && found.nonce !== undefined ? found.nonce.toString() : '0',
      });
    }
    // ② fallback 查链上
    const provider   = getRpcProviderByChainId(cid);
    if (!provider) {
      console.error('[permit2] RPC provider not available for chainId', cid);
      return res.status(500).json({ error: `RPC provider not configured for chainId ${cid}` });
    }
    const permit2Adr = getPermit2Address(cid);
    const contract   = new Contract(permit2Adr, PERMIT2_ABI, provider);
    const [, , onChainNonce] = await contract.allowance(
      owner,
      tokenLc,
      SPENDER_ADDRESS,
    );
    return res.json({
      hasPermit: false,
      nonce    : onChainNonce.toString(),
    });
  } catch (err) {
    console.error('[permit2] status error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
