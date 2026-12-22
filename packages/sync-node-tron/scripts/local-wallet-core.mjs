// Pure helpers for the local-wallet passkey path: fixed-layout plan digests (no JSON key order), challenge
// derivation for login / registration / plan approval / management, business-state labels, and the cost summary
// that keeps A's burn, the origin's energy and R's delegation fees apart. No network, no database.
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export const LOCAL_WALLET_RP_ID = 'localhost';
export const LOCAL_WALLET_ORIGIN = 'http://localhost:8792';
export const LOCAL_WALLET_RP_NAME = 'SyncNode Nile Local Wallet';

/** Challenge purposes; each is single-use and cannot authorize another purpose. */
export const CHALLENGE_PURPOSES = Object.freeze([
  'REGISTER_INIT', 'REGISTER_ADD', 'LOGIN', 'APPROVE_PLAN', 'MANAGE_ADD', 'MANAGE_REMOVE', 'RECOVERY_ADD',
]);

/** Business states of a local-wallet plan (resource states stay on the sponsor ledger). */
export const PLAN_STATES = Object.freeze([
  'PREPARED', 'WAITING_APPROVAL', 'APPROVED', 'WAITING_CAPACITY', 'SIGNED', 'SUBMITTED', 'UNKNOWN',
  'SUCCESS', 'FAILED', 'CANCELLED', 'EXPIRED',
]);
export const PLAN_FINAL = Object.freeze(['SUCCESS', 'FAILED', 'CANCELLED']);
/** Signed / submitted / unknown: keep querying the original txID; never terminate from a cancelled resource task. */
export const PLAN_CHAIN_OPEN = Object.freeze(['SIGNED', 'SUBMITTED', 'UNKNOWN']);
export const PLAN_OPEN_FOR_EXECUTE = Object.freeze(['APPROVED', 'WAITING_CAPACITY', 'SIGNED', 'SUBMITTED', 'UNKNOWN']);
/** No copy of the transfer has been signed yet: losing the authorization ends the plan and reclaims its resources. */
export const PLAN_UNSIGNED = Object.freeze(['PREPARED', 'WAITING_APPROVAL', 'APPROVED', 'WAITING_CAPACITY', 'EXPIRED']);

/**
 * How a plan was authorized. SESSION = one explicit "确认转账" click inside a logged-in passkey session, bound to this
 * plan's digest; the login itself never authorizes a transfer.
 */
export const AUTHORIZATION_METHODS = Object.freeze(['SESSION']);
export const SESSION_AUTHORIZATION_TTL_MS = 10 * 60 * 1000;

/**
 * Why a plan's SESSION authorization cannot be used now. `phase: 'sign'` also needs the authorization and its session
 * unexpired; `phase: 'broadcast'` (the copy is already signed) still stops on revocation or logout, not on plain expiry.
 */
export function sessionAuthorizationProblems(plan, { session, user, ownerHex41, nowMs, phase = 'sign' }) {
  if (!plan) return ['计划不存在'];
  if (!AUTHORIZATION_METHODS.includes(plan.authorizationMethod)) return ['计划没有登录会话授权记录'];
  const problems = [];
  if (!plan.authorizedUserId || plan.authorizedUserId !== plan.userId) problems.push('授权用户与计划用户不一致');
  if (!user || user.disabled) problems.push('授权用户不可用');
  else if (user.ownerHex41 !== ownerHex41) problems.push('授权用户未关联服务配置的 A');
  if (!plan.authorizedPlanHash || plan.authorizedPlanHash !== plan.digestHex) problems.push('授权绑定的计划摘要与计划不一致');
  if (plan.authorizationRevokedAt) problems.push('本次转账的授权已撤销');
  if (!session || session.sessionId !== plan.authorizedSessionId || session.userId !== plan.authorizedUserId) {
    problems.push('授权所在的登录会话不存在');
  } else if (session.revokedAt) {
    problems.push('授权所在的登录会话已退出');
  } else if (phase === 'sign' && Number(session.expiresAtMs) < nowMs) {
    problems.push('授权所在的登录会话已过期');
  }
  if (phase === 'sign' && !(Number(plan.authorizationExpiresAtMs) >= nowMs)) problems.push('本次转账的授权已过期，请重新确认转账');
  return problems;
}

/** A SERVER_TRANSFER that may still appear on chain (keep querying its txID; do not free the plan slot). */
function transferMayLand(planState, taskView) {
  const transfer = taskView?.transferStatus?.code ?? null;
  const approval = taskView?.approvalState ?? null;
  const ops = taskView?.operations ?? [];
  return ['SUBMITTED', 'UNKNOWN'].includes(planState)
    || ['SUBMITTED', 'UNCONFIRMED'].includes(transfer)
    || ['PENDING', 'UNKNOWN'].includes(approval)
    || ops.some((o) => o.kind === 'SERVER_TRANSFER' && ['SUBMITTED', 'BROADCASTING'].includes(o.broadcastState));
}

/**
 * Idempotent next plan state from a sponsor task view.
 * - Terminal plans (SUCCESS / FAILED / CANCELLED) stay put (SUCCESS only updates reclaim/settlement overlays).
 * - Unsigned / unsent (or signed but never broadcast): a cancelled resource task terminates the plan.
 * - Submitted / unknown: keep querying the original txID; never cancel the plan or free the slot for a substitute.
 */
export function nextPlanStateFromTask(planState, taskView) {
  if (PLAN_FINAL.includes(planState)) return planState;

  const approval = taskView?.approvalState ?? null;
  const transfer = taskView?.transferStatus?.code ?? null;
  const ops = taskView?.operations ?? [];
  const signedOrSent = PLAN_CHAIN_OPEN.includes(planState)
    || ['SIGNED', 'SUBMITTED', 'UNCONFIRMED'].includes(transfer)
    || ['PENDING', 'UNKNOWN'].includes(approval)
    || !!taskView?.next?.signedRecorded
    || ops.some((o) => o.kind === 'SERVER_TRANSFER' && ['SIGNED', 'SUBMITTED', 'BROADCASTING'].includes(o.broadcastState));

  if (approval === 'SUCCESS' || transfer === 'SUCCESS') return 'SUCCESS';
  if (approval === 'FAILED' || transfer === 'EXECUTION_FAILED' || transfer === 'FAILED' || transfer === 'MISMATCH') {
    return 'FAILED';
  }

  if (approval === 'CANCELLED' || transfer === 'CANCELLED') {
    // Already submitted / unknown: never free the slot (even if the task view omits the op list).
    if (['SUBMITTED', 'UNKNOWN'].includes(planState) || transferMayLand(planState, taskView)) {
      return planState === 'SUBMITTED' ? 'SUBMITTED' : 'UNKNOWN';
    }
    return 'CANCELLED';
  }

  if (signedOrSent) {
    if (approval === 'UNKNOWN' || transfer === 'UNCONFIRMED') return 'UNKNOWN';
    if (approval === 'PENDING' || transfer === 'SUBMITTED') return 'SUBMITTED';
    if (taskView?.next?.signedRecorded || transfer === 'SIGNED') return 'SIGNED';
    return PLAN_CHAIN_OPEN.includes(planState) ? planState : 'UNKNOWN';
  }

  if (taskView?.waitingCapacity) return 'WAITING_CAPACITY';
  if (approval === 'WAITING_SIGNATURE') return 'APPROVED';
  return planState;
}

export const SECRET_KINDS = Object.freeze(['INIT_TOKEN', 'SESSION_SECRET', 'CSRF_SECRET']);
export const FLAG_KEYS = Object.freeze(['INIT_CLOSED', 'SIGNING_PAUSED', 'OWNER_BINDING_HEX41', 'OWNER_CONFIG_VERSION']);

const HEX41 = /^41[0-9a-f]{40}$/;
const BASE64URL = /^[A-Za-z0-9_-]+$/;

const asHex41 = (v, label) => {
  const h = String(v ?? '').toLowerCase();
  if (!HEX41.test(h)) throw Error(`${label} is not a hex41 address`);
  return h;
};
const asUnits = (v) => {
  const s = typeof v === 'bigint' ? v.toString() : String(v ?? '');
  if (!/^[1-9]\d*$/.test(s)) throw Error('amount must be a positive integer in token base units');
  return s;
};

/** UTF-8 bytes of a fixed-layout transfer plan (field order fixed; no JSON.stringify of objects). */
export function planCanonicalBytes({
  version = 1, network, chainId, ownerHex41, tokenHex41, recipientHex41, amount, planId, requestId, userId, expiresAtMs,
}) {
  if (Number(version) !== 1) throw Error(`unsupported plan version ${version}`);
  const lines = [
    'v1',
    String(network ?? ''),
    String(Number(chainId)),
    asHex41(ownerHex41, 'A'),
    asHex41(tokenHex41, 'USDT'),
    asHex41(recipientHex41, 'B'),
    asUnits(amount),
    String(planId ?? ''),
    String(requestId ?? ''),
    String(userId ?? ''),
    String(Number(expiresAtMs)),
  ];
  if (lines.some((l) => l.includes('\n') || l === '')) throw Error('plan field empty or contains a newline');
  return Buffer.from(lines.join('\n'), 'utf8');
}

/** SHA-256 of the canonical bytes; the digest a passkey assertion must cover for this plan. */
export function planDigest(terms) {
  return createHash('sha256').update(planCanonicalBytes(terms)).digest('hex');
}

/** Binding bytes for a challenge: purpose + optional planDigest + optional userId, newline-separated. */
export function challengeBindingBytes({ purpose, planDigestHex = '', userId = '' }) {
  if (!CHALLENGE_PURPOSES.includes(purpose)) throw Error(`unknown challenge purpose ${purpose}`);
  if (planDigestHex && !/^[0-9a-f]{64}$/.test(planDigestHex)) throw Error('planDigest must be 32-byte hex');
  return Buffer.from([purpose, planDigestHex, String(userId ?? '')].join('\n'), 'utf8');
}

/** Random 32-byte challenge as base64url; the WebAuthn library and the page both talk base64url. */
export function newChallengeBytes(n = 32) {
  return randomBytes(n);
}

export const toBase64url = (buf) => Buffer.from(buf).toString('base64url');
export const fromBase64url = (text) => {
  const s = String(text ?? '');
  if (!BASE64URL.test(s) || s.length === 0) throw Error('not base64url');
  return Buffer.from(s, 'base64url');
};

/** Opaque session / CSRF tokens: 32 random bytes as base64url. */
export function newOpaqueToken(bytes = 32) {
  return toBase64url(randomBytes(bytes));
}

/** SHA-256 hex of a token; the only form stored for sessions / init tokens (never the raw value). */
export function tokenHash(token) {
  return createHash('sha256').update(String(token ?? ''), 'utf8').digest('hex');
}

/** Constant-time compare of two equal-length hex digests (or of two utf8 strings of equal length). */
export function safeEqualHex(a, b) {
  const x = Buffer.from(String(a ?? ''), 'utf8');
  const y = Buffer.from(String(b ?? ''), 'utf8');
  return x.length === y.length && x.length > 0 && timingSafeEqual(x, y);
}

/** HMAC-SHA256 of binding bytes with the server's session secret; used as a CSRF double-submit value. */
export function csrfTokenFor(sessionId, secret) {
  return createHmac('sha256', String(secret)).update(String(sessionId)).digest('base64url');
}

/**
 * Business progress the page shows, derived from the plan row and (optionally) the sponsor task under it.
 * Resource reclaim is never folded into SUCCESS / FAILED.
 */
export function planProgress({ state, sponsorApprovalState = null, reclaimStatus = null, running = false, stage = null }) {
  const reclaim = reclaimStatus?.code === 'PENDING'
    ? { reclaiming: true, reclaimLabel: '资源回收中' }
    : reclaimStatus?.code === 'RECLAIMED'
      ? { reclaiming: false, reclaimLabel: '资源已回收' }
      : { reclaiming: false, reclaimLabel: null };
  const of = (code, label) => ({ code, label, running, ...reclaim, businessLabel: reclaim.reclaimLabel ? `${label}，${reclaim.reclaimLabel}` : label });
  if (state === 'SUCCESS') return of('SUCCESS', '转账成功');
  if (state === 'FAILED') return of('FAILED', '转账失败');
  if (state === 'CANCELLED') return of('CANCELLED', '已取消');
  if (state === 'EXPIRED') return of('EXPIRED', '授权已过期，请重新确认转账');
  if (state === 'UNKNOWN' || sponsorApprovalState === 'UNKNOWN') return of('UNKNOWN', '结果待核对');
  if (state === 'SUBMITTED' || sponsorApprovalState === 'PENDING') return of('SUBMITTED', '已提交，等待确认');
  if (running && stage === 'SIGNING') return of('SIGNING', '正在签名');
  if (state === 'SIGNED') return of('SIGNED', running ? '已签名，正在提交' : '已签名，待提交');
  if (state === 'WAITING_CAPACITY') return of('WAITING_CAPACITY', running ? '等待服务方资源' : '等待服务方资源；资源补足后请重新确认转账');
  if (state === 'APPROVED') {
    return running ? of('PREPARING', '正在准备') : of('INTERRUPTED', '准备已中断；请再次点击「确认转账」继续（同一笔，不会重复）');
  }
  if (state === 'WAITING_APPROVAL' || state === 'PREPARED') return of(state, '旧版未授权计划；请取消后重新确认转账');
  return of(state ?? 'UNKNOWN', String(state ?? 'unknown'));
}

/**
 * Cost lines kept apart: caller's energy, origin energy, bandwidth source, A's burn, R's delegate / reclaim fees.
 * Never presents "R delegated energy" as "this call burned R's energy".
 */
export function costSummaryFromSettlement(settlement) {
  if (!settlement) return null;
  const r = settlement.resources ?? null;
  const d = settlement.delegation ?? null;
  return {
    callerEnergyPoints: r?.callerStakeEnergyPoints ?? null,
    originEnergyPoints: r?.originEnergyPoints ?? null,
    energyPointsTotal: r?.energyPoints ?? null,
    bandwidthPoints: r?.bandwidthPoints ?? null,
    bandwidthSource: settlement.bandwidthSource?.verdict ?? null,
    freeBandwidthUnused: settlement.freeBandwidthUnused ?? null,
    aEnergyBurnSun: r?.energyBurnSun ?? null,
    aNetBurnSun: r?.netBurnSun ?? null,
    aFullCoverage: r?.fullCoverage ?? null,
    rDelegateFeeSun: d?.delegateFeeSun ?? null,
    rReclaimFeeSun: d?.reclaimFeeSun ?? null,
    rOccupiedEnergySun: d?.occupied?.energyStakeSun ?? null,
    rOccupiedBandwidthSun: d?.occupied?.bandwidthStakeSun ?? null,
    rReclaimedEnergySun: d?.reclaimed?.energyStakeSun ?? null,
    rReclaimedBandwidthSun: d?.reclaimed?.bandwidthStakeSun ?? null,
    note: 'R 的委托费用 ≠ 本笔调用消耗的能量；调用者能量与合约创建者能量分列。',
  };
}

/** Cookie attributes for the local HttpOnly session cookie (SameSite=Strict, host-only on localhost). */
export function sessionCookieHeader(name, value, { maxAgeSec, clear = false } = {}) {
  const parts = [
    `${name}=${clear ? '' : value}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Strict',
    clear ? 'Max-Age=0' : `Max-Age=${Number(maxAgeSec)}`,
  ];
  return parts.join('; ');
}

/** Parse a Cookie header into a map (first value wins). */
export function parseCookieHeader(header) {
  const out = Object.create(null);
  for (const part of String(header ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    const v = part.slice(i + 1).trim();
    if (k && !(k in out)) out[k] = v;
  }
  return out;
}
