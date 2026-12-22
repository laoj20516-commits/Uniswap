// Signing-boundary check for SERVER_OWNER_USDT_TRANSFER: the stored unsigned transaction must be exactly the plan.
// Both directions go through tronweb's protobuf codec: raw_data (JSON) re-encodes to raw_data_hex byte for byte, and
// raw_data_hex decodes to a single TriggerSmartContract carrying A → USDT.transfer(B, amount) with nothing else.
import { createRequire } from 'node:module';
import { usdtTransferCalldata } from './native-permission-core.mjs';

const require = createRequire(import.meta.url);
const { ethers } = require('ethers');
const { utils: tronUtils } = require('tronweb');

const TRIGGER_TYPE_URL = 'type.googleapis.com/protocol.TriggerSmartContract';
const lower = (v) => String(v ?? '').replace(/^0x/i, '').toLowerCase();

/** Decode raw_data_hex (bytes) as a TriggerSmartContract transaction; null when the bytes do not parse. */
export function decodeTriggerRawData(rawDataHex) {
  try {
    return tronUtils.deserializeTx.deserializeTransaction('TriggerSmartContract', lower(rawDataHex));
  } catch {
    return null;
  }
}

/** protocol.Transaction.raw field numbers a plain TriggerSmartContract carries. */
const RAW_ALLOWED_FIELDS = new Map([[1, 'ref_block_bytes'], [3, 'ref_block_num'], [4, 'ref_block_hash'], [8, 'expiration'], [11, 'contract'], [14, 'timestamp'], [18, 'fee_limit']]);

/**
 * Top-level field numbers of a Transaction.raw message with their counts; null when the bytes are not well-formed
 * protobuf. Independent of tronweb's decoder (which reads only the first contract).
 */
export function rawFieldCounts(rawDataHex) {
  const bytes = Buffer.from(lower(rawDataHex), 'hex');
  const counts = new Map();
  let i = 0;
  const varint = () => {
    let result = 0n;
    for (let shift = 0n; shift < 70n; shift += 7n) {
      if (i >= bytes.length) return null;
      const b = bytes[i++];
      result |= BigInt(b & 0x7f) << shift;
      if (!(b & 0x80)) return result;
    }
    return null;
  };
  while (i < bytes.length) {
    const key = varint();
    if (key === null) return null;
    const field = Number(key >> 3n);
    const wire = Number(key & 7n);
    if (field === 0) return null;
    if (wire === 0) {
      if (varint() === null) return null;
    } else if (wire === 2) {
      const len = varint();
      if (len === null || i + Number(len) > bytes.length) return null;
      i += Number(len);
    } else if (wire === 1 || wire === 5) {
      i += wire === 1 ? 8 : 4;
      if (i > bytes.length) return null;
    } else {
      return null;
    }
    counts.set(field, (counts.get(field) ?? 0) + 1);
  }
  return counts;
}

/** raw_data (JSON) → protobuf → hex; null when the JSON cannot be encoded. */
export function encodeRawDataHex(tx) {
  try {
    return lower(tronUtils.transaction.txPbToRawDataHex(tronUtils.transaction.txJsonToPb({ raw_data: tx.raw_data })));
  } catch {
    return null;
  }
}

/**
 * Problems with signing `tx` for `plan`. Empty list = the bytes are the plan.
 * @param {object} plan  stored plan (ownerHex41, tokenHex41, recipientHex41, amount)
 * @param {object} tx    stored unsigned tx { txID, raw_data, raw_data_hex }
 * @param {{ tokenHex41: string, maxFeeLimitSun: number, maxWindowMs: number, minRemainingMs?: number, nowMs: number, expectedTxID?: string }} policy
 */
export function planTransactionProblems(plan, tx, policy) {
  const problems = [];
  if (!tx?.raw_data || typeof tx.raw_data_hex !== 'string' || !tx.txID) return ['待签交易缺少 raw_data / raw_data_hex / txID'];
  if (Array.isArray(tx.signature) ? tx.signature.length > 0 : tx.signature !== undefined) problems.push('交易已带签名');
  const rawHex = lower(tx.raw_data_hex);
  if (!/^[0-9a-f]+$/.test(rawHex) || rawHex.length % 2) return [...problems, 'raw_data_hex 不是十六进制字节'];
  const txID = lower(tx.txID);
  if (ethers.sha256('0x' + rawHex).slice(2) !== txID) problems.push('txID 不是 sha256(raw_data_hex)');
  if (policy.expectedTxID && lower(policy.expectedTxID) !== txID) problems.push('txID 与记录的交易不一致');

  const reencoded = encodeRawDataHex(tx);
  if (reencoded === null) problems.push('raw_data 无法按 protobuf 编码');
  else if (reencoded !== rawHex) problems.push('raw_data 与 raw_data_hex 表达的不是同一笔交易');

  const fields = rawFieldCounts(rawHex);
  if (!fields) return [...problems, 'raw_data_hex 不是有效的 protobuf'];
  const contractCount = fields.get(11) ?? 0;
  if (contractCount !== 1) return [...problems, `交易包含 ${contractCount} 个合约调用，只允许 1 个`];
  const extra = [...fields.keys()].filter((f) => !RAW_ALLOWED_FIELDS.has(f) || (f !== 11 && fields.get(f) > 1));
  if (extra.length) problems.push(`交易带有不允许的字段（protobuf 字段 ${extra.join('、')}：备注 / auths / scripts 或重复字段）`);

  const decoded = decodeTriggerRawData(rawHex);
  if (!decoded) return [...problems, 'raw_data_hex 无法解码为 TriggerSmartContract'];
  const contracts = Array.isArray(decoded.contract) ? decoded.contract : [];
  if (contracts.length !== 1) return [...problems, `交易包含 ${contracts.length} 个合约调用，只允许 1 个`];
  const c = contracts[0];
  const v = c.parameter?.value ?? {};
  if (c.type !== 'TriggerSmartContract' || c.parameter?.type_url !== TRIGGER_TYPE_URL) problems.push('合约类型不是 TriggerSmartContract');
  if (Number(c.Permission_id ?? 0) !== 0) problems.push(`Permission_id 为 ${c.Permission_id}，只允许默认 Owner（0）`);
  if (lower(v.owner_address) !== lower(plan.ownerHex41)) problems.push('owner_address 不是计划中的 A');
  if (lower(v.contract_address) !== lower(policy.tokenHex41) || lower(plan.tokenHex41) !== lower(policy.tokenHex41)) {
    problems.push('contract_address 不是配置的 USDT');
  }
  if (Number(v.call_value ?? 0) !== 0) problems.push('交易附带 TRX（call_value ≠ 0）');
  if (Number(v.call_token_value ?? 0) !== 0 || Number(v.token_id ?? 0) !== 0) problems.push('交易附带 TRC-10');
  const wantData = lower(usdtTransferCalldata({ toHex41: plan.recipientHex41, amount: BigInt(plan.amount) }));
  if (lower(v.data) !== wantData) problems.push('调用数据不是 transfer(B, 计划金额)');
  const feeLimit = Number(decoded.fee_limit ?? 0);
  if (!(feeLimit > 0) || feeLimit > Number(policy.maxFeeLimitSun)) problems.push(`fee_limit ${feeLimit} 超出服务预算 ${policy.maxFeeLimitSun}`);
  // tronweb's encoder drops what it does not model (e.g. contracts after the first): the JSON must say the same thing.
  const json = tx.raw_data;
  const jc = Array.isArray(json.contract) ? json.contract : [];
  const jv = jc[0]?.parameter?.value ?? {};
  if (jc.length !== 1) problems.push(`raw_data 列出 ${jc.length} 个合约调用，与字节不一致`);
  else if (
    jc[0].type !== 'TriggerSmartContract'
    || Number(jc[0].Permission_id ?? 0) !== Number(c.Permission_id ?? 0)
    || lower(jv.owner_address) !== lower(v.owner_address)
    || lower(jv.contract_address) !== lower(v.contract_address)
    || lower(jv.data) !== lower(v.data)
    || Number(jv.call_value ?? 0) !== Number(v.call_value ?? 0)
    || Number(jv.call_token_value ?? 0) !== Number(v.call_token_value ?? 0)
    || Number(jv.token_id ?? 0) !== Number(v.token_id ?? 0)
    || Number(json.fee_limit ?? 0) !== feeLimit
    || Number(json.expiration ?? 0) !== Number(decoded.expiration ?? 0)
    || lower(json.data) !== lower(decoded.data)
  ) {
    problems.push('raw_data 的字段与 raw_data_hex 解码结果不一致');
  }
  if (decoded.data) problems.push('交易带有备注数据');
  if (decoded.scripts) problems.push('交易带有 scripts 字段');
  if (Array.isArray(decoded.auths) && decoded.auths.length) problems.push('交易带有 auths 字段');
  const expiration = Number(decoded.expiration ?? 0);
  const remaining = expiration - policy.nowMs;
  if (!(remaining > (policy.minRemainingMs ?? 0))) problems.push('交易已过期或即将过期');
  if (remaining > Number(policy.maxWindowMs) + 60_000) problems.push('交易有效期超出服务的签名窗口');
  return problems;
}
