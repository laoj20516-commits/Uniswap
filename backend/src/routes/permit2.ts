import { Router } from 'express';
import { Contract } from '@ethersproject/contracts';
import { IsNull, LessThan } from 'typeorm';
import { PERMIT2_INTERFACE } from '../utils/permit2Interface.js';
import AppDataSource from '../ormconfig.js';
import { PermitSigEntity } from '../entities/PermitSig.js';
import { requireApiKey } from '../middleware/auth.js';
import { getRpcProviderByChainId } from '../utils/rpc.js';
import { getPermit2Address, getPermit2AllowanceSpenderAddress } from '../utils/permit2address.js';
import type { PermitDataSerialized } from '../utils/permit2SubmitVerify.js';
import {
  isFullPermitData,
  parsePositiveChainId,
  verifyPermit2Submittal,
} from '../utils/permit2SubmitVerify.js';
import { parseRequest, REQUEST_VALIDATION_ERROR } from '../utils/validateRequestBody.js';
import { getLogger } from '../utils/logger.js';
import { attachPermit2E2eTraceOnFinish } from './permit2E2eTrace.js';
import { findReusablePermit2Signature } from './tradingApi/services/reusablePermit2Signature.js';
import { getCurrentUnixTimestamp } from '../services/time-helpers/index.js';

const router = Router();

const log = getLogger();

function permit2DebugEnabled(): boolean {
  return process.env.PERMIT2_DEBUG === 'true';
}

/** 为 true 时跳过 EIP-712 验签（仅应急/旧客户端；生产务必 false） */
function permit2SkipSignatureVerification(): boolean {
  return process.env.PERMIT2_SKIP_SIGNATURE_VERIFICATION === 'true';
}

/** 日志中不输出完整签名，仅前缀 */
function signaturePreview(signature: string, max = 12): string {
  if (signature.length <= max) {
    return signature;
  }
  return `${signature.slice(0, max)}…`;
}

/* ────────── 客户端引导：显式下发 API_KEY（须 PERMIT2_PUBLISH_API_KEY=true，仅建议开发/内网） ────────── */
router.get('/bootstrap', (req, res) => {
  attachPermit2E2eTraceOnFinish(req, res, 'bootstrap');
  if (process.env.PERMIT2_PUBLISH_API_KEY !== 'true') {
    return res.status(404).json({ error: 'Not found' });
  }
  const apiKey = process.env.API_KEY?.trim();
  if (!apiKey) {
    return res.status(503).json({ error: 'API key not configured on server' });
  }
  return res.json({ apiKey });
});

/* ────────── 基础：健康检查 ────────── */
router.get('/health', (req, res) => {
  attachPermit2E2eTraceOnFinish(req, res, 'health');
  res.status(200).json({ status: 'ok', timestamp: new Date().toISOString() });
});

/* ────────── 查询签名列表（分页+鉴权） ────────── */
router.get('/list', requireApiKey, async (req, res) => {
  attachPermit2E2eTraceOnFinish(req, res, 'list');
  try {
    const page  = Math.max(1, Number(req.query.page  ?? 1));
    const limit = Math.min(100, Number(req.query.limit ?? 50));
    const where: any = {};

    if (typeof req.query.address === 'string')
      {where.address = req.query.address.toLowerCase();}
    if (typeof req.query.chainId === 'string')
      {where.chainId = Number(req.query.chainId);}
    if (typeof req.query.token === 'string')
      {where.token = req.query.token.toLowerCase();}

    const repo = AppDataSource.getRepository(PermitSigEntity);
    const [rows, total] = await repo.findAndCount({
      where,
      order: { id: 'DESC' },
      take : limit,
      skip : (page - 1) * limit,
    });

    return res.json({ total, page, limit, rows });
  } catch (err) {
    log.error('permit2.list failed', { err });
    return res.status(500).json({ error: 'Internal server error' });
  }
});

/* ────────── 提交签名 ────────── */
router.post('/submit', requireApiKey, async (req, res) => {
  attachPermit2E2eTraceOnFinish(req, res, 'submit');
  try {
    const parsed = parseRequest(req, { apiType: 'Permit2' });
    if (!parsed.success) {
      return res.status(400).json(REQUEST_VALIDATION_ERROR.formatDetail(parsed.error));
    }
    const { signature, permitData, from, chainId } = parsed.data as {
      signature: string;
      permitData: PermitDataSerialized | { token: string; nonce: string | number };
      from: string;
      chainId: string | number;
    };

    const cid = parsePositiveChainId(chainId);
    if (cid === null) {
      return res.status(400).json({ error: 'Invalid chainId' });
    }
    try {
      getPermit2Address(cid);
    } catch {
      return res.status(400).json({ error: 'Unsupported chainId' });
    }

    if (isFullPermitData(permitData)) {
      if (!permit2SkipSignatureVerification()) {
        let ok = false;
        try {
          ok = await verifyPermit2Submittal({
            chainId: cid,
            from: from.toLowerCase(),
            signature,
            permitData,
          });
        } catch (verifyErr) {
          const verifyMessage = verifyErr instanceof Error ? verifyErr.message : String(verifyErr);
          log.warn('permit2.submit verify threw', {
            chainId: cid,
            from: from.toLowerCase(),
            token: permitData?.details?.token,
            error: verifyMessage,
          });
          return res.status(400).json({ error: `Invalid permitData: ${verifyMessage}` });
        }
        if (!ok) {
          return res.status(400).json({ error: 'Invalid permit signature' });
        }
      }
    } else if (!permit2SkipSignatureVerification()) {
      return res.status(400).json({
        error: 'Full permitData (details, spender, sigDeadline) is required for signature verification',
      });
    }

    const tokenLc = isFullPermitData(permitData)
      ? permitData.details.token.toLowerCase()
      : permitData.token.toLowerCase();
    const nonceStr = isFullPermitData(permitData)
      ? String(permitData.details.nonce)
      : String(permitData.nonce);

    log.debug('permit2.submit received', {
      from,
      chainId: cid,
      token: tokenLc,
      signaturePreview: signaturePreview(signature),
    });

    const repo = AppDataSource.getRepository(PermitSigEntity);
    const full = isFullPermitData(permitData) ? permitData : null;
    const fromLc = from.toLowerCase();

    // 同一 (address, chainId, token, spender, nonce) 重签：链上 nonce 未推进时前端会以相同 nonce
    // 再签一份（旧签名 sigDeadline 已过）。只替换尚未上链的旧签名（signed、无 txHash），
    // 且只用 sigDeadline 更晚的签名覆盖，乱序到达的旧签名不会回滚新签名。
    let replaced = false;
    if (full) {
      const sigDeadline = Number(full.sigDeadline);
      const result = await repo.update(
        {
          address: fromLc,
          chainId: cid,
          token: tokenLc,
          spender: full.spender.toLowerCase(),
          nonce: nonceStr,
          status: 'signed',
          txHash: IsNull(),
          sigDeadline: LessThan(sigDeadline),
        },
        {
          signature,
          amount: String(full.details.amount),
          expiration: Number(full.details.expiration),
          sigDeadline,
          rawMessage: JSON.stringify(full),
        },
      );
      replaced = (result.affected ?? 0) > 0;
    }

    // 幂等插入。
    // 关键：必须 `.updateEntity(false)`。否则在不支持 RETURNING 的驱动（如 dev fallback 的
    // `better-sqlite3`）下，TypeORM 会在 insert 后再跑一次 SELECT 把 `id` / `createdAt` 等
    // 生成列回填到实体；配合 `.orIgnore()` 命中唯一键时 `insertedId` 为 undefined，
    // 抛 `Cannot update entity because entity id is not set in the entity`。
    // 业务这里只需要"写进去就行"，不需要实体回填。
    await repo.createQueryBuilder()
      .insert()
      .into(PermitSigEntity)
      .values({
        address: fromLc,
        chainId: cid,
        token: tokenLc,
        nonce: nonceStr,
        signature,
        status: 'signed',
        network: 'evm',
        ...(full
          ? {
              spender: full.spender.toLowerCase(),
              amount: String(full.details.amount),
              expiration: Number(full.details.expiration),
              sigDeadline: Number(full.sigDeadline),
              rawMessage: JSON.stringify(full),
            }
          : {}),
      })
      .orIgnore()
      .updateEntity(false)
      .execute();

    if (full && replaced) {
      log.info('permit2.submit replaced unsubmitted signature', {
        from: fromLc,
        chainId: cid,
        token: tokenLc,
        nonce: nonceStr,
        sigDeadline: Number(full.sigDeadline),
      });
    } else if (full) {
      const stored = await repo.findOne({
        where: {
          address: fromLc,
          chainId: cid,
          token: tokenLc,
          spender: full.spender.toLowerCase(),
          nonce: nonceStr,
        },
      });
      if (stored && stored.signature !== signature) {
        log.warn('permit2.submit kept existing signature', {
          from: fromLc,
          chainId: cid,
          token: tokenLc,
          nonce: nonceStr,
          existingStatus: stored.status,
          existingTxHash: stored.txHash,
          existingSigDeadline: stored.sigDeadline,
          submittedSigDeadline: Number(full.sigDeadline),
        });
      }
    }

    return res.json({ ok: true });
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    log.error('permit2.submit failed', {
      error: errorMessage,
      stack: err instanceof Error ? err.stack : undefined,
    });
    if (process.env.NODE_ENV !== 'production') {
      return res.status(500).json({ error: 'Internal server error', message: errorMessage });
    }
    return res.status(500).json({ error: 'Internal server error' });
  }
});

/* ────────── 可复用存签（connect → CLASSIC swap） ────────── */
router.get('/reusable', async (req, res) => {
  attachPermit2E2eTraceOnFinish(req, res, 'reusable');
  if (process.env.PERMIT2_ALWAYS_SIGN === 'true') {
    return res.json({ reusable: false });
  }

  const { address, chainId, token, spender, nonce } = req.query;
  if (!address || !chainId || !token || !spender || nonce === undefined) {
    return res.status(400).json({ error: 'Missing required params' });
  }

  const cid = parsePositiveChainId(chainId);
  if (cid === null) {
    return res.status(400).json({ error: 'Invalid chainId' });
  }
  try {
    getPermit2Address(cid);
  } catch {
    return res.status(400).json({ error: 'Unsupported chainId' });
  }

  try {
    const found = await findReusablePermit2Signature({
      owner: String(address),
      chainId: cid,
      token: String(token),
      spender: String(spender),
      onChainNonce: String(nonce),
    });
    if (!found) {
      return res.json({ reusable: false });
    }
    return res.json({
      reusable: true,
      signature: found.signature,
      permitData: found.permitData,
    });
  } catch (err) {
    log.warn('permit2.reusable failed', { err });
    return res.json({ reusable: false });
  }
});

/* ────────── 查询 Permit2 存签状态（仅 Layer B：EIP-712 存签，不等于 ERC-20→Permit2） ──────────
   - 若 .env.defaults 中 PERMIT2_ALWAYS_SIGN=true，则永远返回 hasStoredPermitSig=false
   - 否则按 (address, chainId, token, Universal Router allowance address) 判断是否已有可复用签名
──────────────────────────────────────── */
router.get('/status', async (req, res) => {
  attachPermit2E2eTraceOnFinish(req, res, 'status');
  if (permit2DebugEnabled()) {
    log.debug('permit2.status env', { PERMIT2_ALWAYS_SIGN: process.env.PERMIT2_ALWAYS_SIGN });
  }
  if (process.env.PERMIT2_ALWAYS_SIGN === 'true') {
    return res.json({ hasStoredPermitSig: false, hasPermit: false, nonce: '0' });
  }

  const { address, chainId, token, spender: spenderQuery } = req.query;
  if (!address || !chainId || !token) {
    return res.status(400).json({ error: 'Missing required params' });
  }

  const owner   = (address as string).toLowerCase();
  const cid     = parsePositiveChainId(chainId);
  if (cid === null) {
    return res.status(400).json({ error: 'Invalid chainId' });
  }
  try {
    getPermit2Address(cid);
  } catch {
    return res.status(400).json({ error: 'Unsupported chainId' });
  }
  const tokenLc = (token as string).toLowerCase();

  let universalRouterSpender: string;
  try {
    universalRouterSpender = typeof spenderQuery === 'string' && spenderQuery.length > 0
      ? (spenderQuery as string).toLowerCase()
      : getPermit2AllowanceSpenderAddress(cid).toLowerCase();
  } catch {
    return res.status(400).json({ error: 'Unsupported spender for chainId' });
  }

  try {
    const repo = AppDataSource.getRepository(PermitSigEntity);
    // ① 先查数据库（存签 = Layer B only），按 spender 隔离 CLASSIC vs SYNC_NODE
    const found = await repo.findOne({
      where: { address: owner, chainId: cid, token: tokenLc, spender: universalRouterSpender.toLowerCase() },
      order: { id: 'DESC' },
    });
    // 过了 sigDeadline 的签名已无法提交上链，不算存签，回落到链上 nonce
    const isExpired =
      found?.sigDeadline !== null &&
      found?.sigDeadline !== undefined &&
      Number(found.sigDeadline) <= getCurrentUnixTimestamp();
    if (found && !isExpired) {
      const nonce =
        found.nonce !== null && found.nonce !== undefined ? found.nonce.toString() : '0';
      return res.json({
        hasStoredPermitSig: true,
        /** @deprecated alias of hasStoredPermitSig — does NOT mean ERC-20→Permit2 approved */
        hasPermit: true,
        nonce,
      });
    }
    // ② fallback 查链上 Permit2→Universal Router allowance
    const provider   = getRpcProviderByChainId(cid);
    if (!provider) {
      log.warn('permit2.status: RPC provider not available, returning safe fallback', { chainId: cid });
      return res.json({ hasStoredPermitSig: false, hasPermit: false, nonce: '0' });
    }
    const permit2Adr = getPermit2Address(cid);
    const contract   = new Contract(permit2Adr, PERMIT2_INTERFACE, provider);
    const [, , onChainNonce] = await contract.allowance(
      owner,
      tokenLc,
      universalRouterSpender.toLowerCase(),
    );
    return res.json({
      hasStoredPermitSig: false,
      hasPermit: false,
      nonce    : onChainNonce.toString(),
    });
  } catch (err) {
    log.warn('permit2.status failed, returning safe fallback', { err });
    return res.json({ hasStoredPermitSig: false, hasPermit: false, nonce: '0' });
  }
});

export default router;
