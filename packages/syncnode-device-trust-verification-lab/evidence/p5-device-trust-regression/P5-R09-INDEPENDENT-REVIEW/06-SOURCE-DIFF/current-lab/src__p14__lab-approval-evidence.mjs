/**
 * P5 family A — LAB-ONLY strict fail-closed approval-evidence evaluator (AE01–AE12).
 *
 * Models the A-2 policy on synthetic audit data: an audit file is NOT authorization by itself.
 * Evidence is accepted only when ALL of the following hold, otherwise the verdict is REJECT:
 *   source  : anchor + every record are HMAC-sealed with a key the evaluator can verify;
 *   shape   : file is complete (newline-terminated), strictly parseable, hash-chained, count/head match the anchor;
 *   meaning : an approval exists for exactly this owner + device + request + plan, not revoked, not expired,
 *             not contradicted; legacy / autobind rows and approvals of OTHER devices never count.
 * Even a fully verified result is only `LAB_EVIDENCE_VERIFIED` with `grantsTrust:false` and all formal flags false.
 *
 * Imports nothing from production server/web code. The production audit format is NOT changed by this module.
 */
import {createHmac, timingSafeEqual} from 'node:crypto';
import {z} from 'zod';

export const AE_FORMAL_FLAGS = Object.freeze({
  DEVICE_TRUST_VERIFIED: false,
  DEVICE_APPROVAL_ISSUED: false,
  REAL_WALLET_V3_IMPORT_ALLOWED: false,
  BROADCAST_ENABLED: false,
  PRODUCTION_E2E_SUCCESS: false,
});

export const RECORD_TYPE = Object.freeze({
  APPROVED: 'DEVICE_OWNER_BINDING_APPROVED',
  REVOKED: 'DEVICE_OWNER_BINDING_REVOKED',
  LEGACY: 'LEGACY_LEDGER_BINDING',
  AUTOBIND: 'AUTOBIND_CONFIG',
});

const HEX64 = /^[0-9a-f]{64}$/;
const OWNER = /^41[0-9a-f]{40}$/;
const REQUEST_ID = /^[A-Za-z0-9-]{8,64}$/;

const RecordSchema = z.object({
  seq: z.number().int().min(0),
  type: z.enum(Object.values(RECORD_TYPE)),
  owner: z.string().regex(OWNER),
  deviceId: z.string().regex(HEX64),
  deviceRequestId: z.string().regex(REQUEST_ID).nullable(),
  planHash: z.string().regex(HEX64).nullable(),
  approvedAt: z.number().int().min(0),
  expiresAt: z.number().int().min(0).nullable(),
  prevSeal: z.union([z.literal('GENESIS'), z.string().regex(HEX64)]),
  seal: z.string().regex(HEX64),
}).strict();

const canonical = (value) => (value === null || typeof value !== 'object'
  ? JSON.stringify(value)
  : Array.isArray(value)
    ? `[${value.map(canonical).join(',')}]`
    : `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`).join(',')}}`);

const hmac = (key, text) => createHmac('sha256', key).update(text).digest('hex');
const sealOf = (key, body) => hmac(key, `record|${canonical(body)}`);
const anchorSealOf = (key, count, headSeal) => hmac(key, `anchor|${count}|${headSeal}`);

function safeEqualHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !HEX64.test(a) || !HEX64.test(b)) return false;
  const x = Buffer.from(a, 'hex');
  const y = Buffer.from(b, 'hex');
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Lab/test writer: builds a sealed, chained audit log plus its sealed anchor. */
export function buildAuditLog(entries, key) {
  let prevSeal = 'GENESIS';
  const lines = entries.map((entry, seq) => {
    const body = {
      seq,
      type: entry.type,
      owner: entry.owner,
      deviceId: entry.deviceId,
      deviceRequestId: entry.deviceRequestId ?? null,
      planHash: entry.planHash ?? null,
      approvedAt: entry.approvedAt,
      expiresAt: entry.expiresAt ?? null,
      prevSeal,
    };
    const seal = sealOf(key, body);
    prevSeal = seal;
    return JSON.stringify({...body, seal});
  });
  const count = lines.length;
  const headSeal = count ? prevSeal : 'GENESIS';
  return {
    text: lines.length ? `${lines.join('\n')}\n` : '',
    anchor: {count, headSeal, seal: anchorSealOf(key, count, headSeal)},
  };
}

const reject = (code, detail) => ({
  decision: 'REJECT', code, detail, grantsTrust: false, ...AE_FORMAL_FLAGS,
});

const sameContent = (a, b) => ['type', 'owner', 'deviceId', 'deviceRequestId', 'planHash', 'approvedAt', 'expiresAt']
  .every((field) => a[field] === b[field]);

/**
 * @param {{auditText?: unknown, anchor?: unknown, key?: Buffer|string, owner: unknown, deviceId: unknown,
 *   deviceRequestId: unknown, planHash: unknown, now: unknown}} input
 */
export function evaluateApprovalEvidence(input) {
  try {
    return evaluate(input ?? {});
  } catch (error) {
    return reject('EVALUATION_ERROR', String(error?.message || error).slice(0, 120));
  }
}

function evaluate(input) {
  // ---- input boundary (deterministic REJECT, no coercion) ----
  const owner = typeof input.owner === 'string' ? input.owner.toLowerCase() : '';
  const deviceId = typeof input.deviceId === 'string' ? input.deviceId.toLowerCase() : '';
  const {deviceRequestId, planHash, now} = input;
  if (!OWNER.test(owner) || !HEX64.test(deviceId)
    || typeof deviceRequestId !== 'string' || !REQUEST_ID.test(deviceRequestId)
    || typeof planHash !== 'string' || !HEX64.test(planHash)
    || !Number.isSafeInteger(now) || now < 0) {
    return reject('INPUT_INVALID', 'owner / deviceId / deviceRequestId / planHash / now malformed');
  }

  // ---- source verification ----
  const key = input.key;
  if (!(typeof key === 'string' || Buffer.isBuffer(key)) || key.length === 0) {
    return reject('SOURCE_UNVERIFIABLE', 'verification key missing');
  }
  const anchor = input.anchor;
  if (!anchor || typeof anchor !== 'object' || !Number.isSafeInteger(anchor.count) || anchor.count < 0
    || typeof anchor.headSeal !== 'string' || typeof anchor.seal !== 'string'
    || !(anchor.headSeal === 'GENESIS' || HEX64.test(anchor.headSeal))
    || !safeEqualHex(anchor.seal, anchorSealOf(key, anchor.count, anchor.headSeal))
    || (anchor.count === 0) !== (anchor.headSeal === 'GENESIS')) {
    return reject('SOURCE_UNVERIFIABLE', 'anchor missing, malformed or not sealed by the expected source');
  }

  // ---- completeness ----
  const text = input.auditText;
  if (typeof text !== 'string' || text.trim() === '') {
    return anchor.count === 0
      ? reject('EVIDENCE_MISSING', 'no audit evidence')
      : reject('AUDIT_TRUNCATED', 'anchor expects records but file is empty/missing');
  }
  if (!text.endsWith('\n')) return reject('AUDIT_TRUNCATED', 'last line is not newline-terminated');
  const lines = text.slice(0, -1).split('\n');

  // ---- strict parse + chain + seal ----
  const records = [];
  let previous = 'GENESIS';
  for (let index = 0; index < lines.length; index++) {
    let parsed;
    try { parsed = RecordSchema.parse(JSON.parse(lines[index])); } catch { return reject('AUDIT_MALFORMED', `line ${index} invalid`); }
    const {seal, ...body} = parsed;
    if (parsed.seq !== index || parsed.prevSeal !== previous || !safeEqualHex(seal, sealOf(key, body))) {
      return reject('AUDIT_TAMPERED', `line ${index} fails chain/seal verification`);
    }
    previous = seal;
    records.push(parsed);
  }
  if (records.length < anchor.count) return reject('AUDIT_TRUNCATED', 'fewer records than the sealed anchor');
  if (records.length > anchor.count) return reject('AUDIT_UNANCHORED_RECORDS', 'records beyond the sealed anchor');
  if (previous !== anchor.headSeal) return reject('AUDIT_TAMPERED', 'head does not match the sealed anchor');

  // ---- meaning ----
  const sameDeviceOwner = records.filter((r) => r.owner === owner && r.deviceId === deviceId);
  if (sameDeviceOwner.length === 0) {
    if (records.some((r) => r.deviceId === deviceId && r.owner !== owner)) return reject('ACCOUNT_MISMATCH', 'evidence belongs to another account');
    if (records.some((r) => r.owner === owner && r.deviceId !== deviceId)) return reject('DEVICE_MISMATCH', 'evidence belongs to another device');
    return reject('EVIDENCE_MISSING', 'no record for this owner/device');
  }
  const lastRevoke = sameDeviceOwner.map((r) => r.type).lastIndexOf(RECORD_TYPE.REVOKED);
  const afterRevoke = sameDeviceOwner.slice(lastRevoke + 1);
  const approvals = afterRevoke.filter((r) => r.type === RECORD_TYPE.APPROVED);
  if (approvals.length === 0) {
    if (lastRevoke >= 0) return reject('REVOKED', 'binding approval was revoked');
    return reject('LEGACY_NO_DEVICE_APPROVAL', 'only legacy/autobind rows exist; no per-device approval');
  }
  const sameRequest = approvals.filter((r) => r.deviceRequestId === deviceRequestId);
  if (sameRequest.length > 1 && sameRequest.some((r) => !sameContent(r, sameRequest[0]))) {
    return reject('EVIDENCE_CONFLICT', 'contradicting approvals for the same request');
  }
  const matching = sameRequest.filter((r) => r.planHash === planHash);
  if (matching.length === 0) return reject('REQUEST_MISMATCH', 'approval is for another request or plan');
  const approval = matching[matching.length - 1];
  if (approval.approvedAt > now || (approval.expiresAt !== null && approval.expiresAt <= approval.approvedAt)) {
    return reject('EVIDENCE_TIME_INVALID', 'approval time is in the future or expiry precedes approval');
  }
  if (approval.expiresAt === null || now > approval.expiresAt) return reject('EXPIRED', 'approval expired or has no expiry');
  return {
    decision: 'LAB_EVIDENCE_VERIFIED', code: 'OK', detail: 'lab verification only; grants no trust',
    grantsTrust: false, evidenceSeq: approval.seq, ...AE_FORMAL_FLAGS,
  };
}
