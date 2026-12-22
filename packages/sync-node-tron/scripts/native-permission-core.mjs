// Pure helpers for the native-permission route: A keeps its assets and its owner / existing active permissions;
// one extra active permission `business` (threshold 1, key K weight 1, TriggerSmartContract only) lets K sign
// A's USDT transfers. The chain cannot narrow TriggerSmartContract to one token, recipient or amount, so every
// transfer is pinned here (owner A, USDT, transfer(B, amount), call_value 0, the business Permission_id) and
// checked again from the confirmed transaction and its Transfer event. Callers pass ethers in; no network access,
// no Node built-ins (the page imports this module too).
import { checkEnvelope } from './gov-core.mjs';
import { DEFAULT_ACTIVE_OPERATIONS, recoverTxSigner } from './native-account-core.mjs';

export const NATIVE_PERMISSION_SETUP = 'NATIVE_PERMISSION_SETUP';
export const NATIVE_USDT_TRANSFER = 'NATIVE_USDT_TRANSFER';
/** A signs its own USDT transfer with its own key under the default owner permission (no K, no business permission). */
export const WALLET_USDT_TRANSFER = 'WALLET_USDT_TRANSFER';
/** The same owner-permission transfer, signed by the local service with A's key after a passkey approval. */
export const SERVER_OWNER_USDT_TRANSFER = 'SERVER_OWNER_USDT_TRANSFER';
export const NATIVE_MODES = Object.freeze([NATIVE_PERMISSION_SETUP, NATIVE_USDT_TRANSFER, WALLET_USDT_TRANSFER, SERVER_OWNER_USDT_TRANSFER]);
export const BUSINESS_PERMISSION_NAME = 'business';
export const CONTRACT_TYPE_TRIGGER_SMART_CONTRACT = 31;
export const OWNER_PERMISSION_ID = 0;
/** java-tron numbers active permissions 2, 3, … in list order on every AccountPermissionUpdate. */
export const FIRST_ACTIVE_PERMISSION_ID = 2;
/** java-tron TOTAL_ACTIVE_PERMISSION_NUM. */
export const MAX_ACTIVE_PERMISSIONS = 8;
export const TRC20_TRANSFER_SELECTOR = 'a9059cbb';
/** keccak256("Transfer(address,address,uint256)"). */
export const TRC20_TRANSFER_TOPIC = 'ddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';

const HEX41 = /^41[0-9a-f]{40}$/;
const ZERO_HEX41 = '41' + '0'.repeat(40);
const UINT256_MAX = (1n << 256n) - 1n;
const strip0x = (hex) => String(hex ?? '').replace(/^0x/i, '').toLowerCase();
const requireHex41 = (hex41, label) => {
  const h = strip0x(hex41);
  if (!HEX41.test(h) || h === ZERO_HEX41) throw Error(`${label} is not a TRON address`);
  return h;
};
const word = (hex) => strip0x(hex).padStart(64, '0');

/** 32-byte operations bitmap with one bit per allowed contract type (bit t of byte t >> 3). */
export function operationsBitmap(contractTypes) {
  const ops = new Uint8Array(32);
  for (const t of contractTypes) {
    if (!Number.isInteger(t) || t < 0 || t > 255) throw Error(`contract type ${t} is outside 0..255`);
    ops[t >> 3] |= 1 << (t & 7);
  }
  return Array.from(ops, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Contract types enabled in a 32-byte bitmap (hex). */
export function contractTypesOfBitmap(hex) {
  const h = strip0x(hex);
  if (!/^[0-9a-f]{64}$/.test(h)) throw Error('operations must be 32 bytes of hex');
  const out = [];
  for (let i = 0; i < 32; i += 1) {
    const byte = parseInt(h.slice(i * 2, i * 2 + 2), 16);
    for (let bit = 0; bit < 8; bit += 1) if (byte & (1 << bit)) out.push(i * 8 + bit);
  }
  return out;
}

export const BUSINESS_OPERATIONS = operationsBitmap([CONTRACT_TYPE_TRIGGER_SMART_CONTRACT]);

const PERMISSION_TYPES = { 0: 'Owner', 1: 'Witness', 2: 'Active', Owner: 'Owner', Witness: 'Witness', Active: 'Active' };

/** Keys as [{ hex41, weight }] sorted by address; java-tron JSON uses `address` (hex41 when visible:false). */
export function normalizeKeys(keys, label = 'permission') {
  const list = (keys ?? []).map((k, i) => {
    const weight = Number(k?.weight);
    if (!Number.isSafeInteger(weight) || weight < 1) throw Error(`${label} key ${i} weight must be a positive integer`);
    return { hex41: requireHex41(k?.address ?? k?.hex41, `${label} key ${i}`), weight };
  });
  return list.sort((a, b) => (a.hex41 < b.hex41 ? -1 : a.hex41 > b.hex41 ? 1 : 0));
}

/** One permission from wallet/getaccount (or an update body) in a comparable shape. Owner type is omitted by java-tron (0). */
export function normalizePermission(p, kind) {
  const type = PERMISSION_TYPES[p?.type ?? (kind === 'owner' ? 0 : kind === 'witness' ? 1 : 2)];
  if (!type) throw Error(`unknown permission type ${p?.type}`);
  const threshold = Number(p?.threshold);
  if (!Number.isSafeInteger(threshold) || threshold < 1) throw Error(`${kind} permission threshold must be a positive integer`);
  const out = {
    type,
    id: p?.id === undefined ? (type === 'Owner' ? OWNER_PERMISSION_ID : null) : Number(p.id),
    name: String(p?.permission_name ?? ''),
    threshold,
    keys: normalizeKeys(p?.keys, `${kind} permission`),
  };
  if (type === 'Active') out.operations = strip0x(p?.operations);
  return out;
}

/** Content of a permission without its id (ids are assigned by the chain). */
const content = (p) => JSON.stringify({ type: p.type, name: p.name, threshold: p.threshold, operations: p.operations ?? null, keys: p.keys });

/**
 * Owner, actives and witness of `account` (wallet/getaccount, visible:false). An account that never changed its
 * permissions may omit them; java-tron then applies the defaults (owner = the address, active id 2 = the address with
 * the default operations), which are made explicit here so the update preserves exactly what the chain enforces.
 */
export function accountPermissionSnapshot(account, accountHex41) {
  const a = requireHex41(accountHex41, 'Account');
  if (!account || typeof account !== 'object' || !account.address) throw Error('account not found on chain');
  if (strip0x(account.address) !== a) throw Error('getaccount returned another address');
  const self = [{ hex41: a, weight: 1 }];
  const owner = account.owner_permission
    ? normalizePermission(account.owner_permission, 'owner')
    : { type: 'Owner', id: OWNER_PERMISSION_ID, name: 'owner', threshold: 1, keys: self };
  const actives = Array.isArray(account.active_permission) && account.active_permission.length
    ? account.active_permission.map((p) => normalizePermission(p, 'active')).sort((x, y) => x.id - y.id)
    : [{ type: 'Active', id: FIRST_ACTIVE_PERMISSION_ID, name: 'active', threshold: 1, operations: DEFAULT_ACTIVE_OPERATIONS, keys: self }];
  return {
    accountHex41: a,
    owner,
    actives,
    witness: account.witness_permission ? normalizePermission(account.witness_permission, 'witness') : null,
  };
}

/** Canonical string of a snapshot (ids included): any concurrent change to A's permissions changes it. */
export function snapshotFingerprint(snapshot) {
  const p = (x) => (x ? { id: x.id, c: content(x) } : null);
  return JSON.stringify({ account: snapshot.accountHex41, owner: p(snapshot.owner), actives: snapshot.actives.map(p), witness: p(snapshot.witness) });
}

export function businessPermissionTarget(signerHex41) {
  return {
    type: 'Active',
    name: BUSINESS_PERMISSION_NAME,
    threshold: 1,
    operations: BUSINESS_OPERATIONS,
    keys: [{ hex41: requireHex41(signerHex41, 'Signer K'), weight: 1 }],
  };
}

/** Field-by-field differences of `actual` from `target` (empty = identical content). */
export function permissionDiff(actual, target) {
  const diff = [];
  if (actual.type !== target.type) diff.push(`type ${actual.type}, expected ${target.type}`);
  if (actual.name !== target.name) diff.push(`permission_name "${actual.name}", expected "${target.name}"`);
  if (actual.threshold !== target.threshold) diff.push(`threshold ${actual.threshold}, expected ${target.threshold}`);
  if ((actual.operations ?? null) !== (target.operations ?? null)) {
    let types = actual.operations;
    try {
      types = contractTypesOfBitmap(actual.operations).join(',');
    } catch {
      /* keep raw */
    }
    diff.push(`operations allow contract types [${types}], expected only [${contractTypesOfBitmap(target.operations).join(',')}] (TriggerSmartContract)`);
  }
  const keyText = (keys) => keys.map((k) => `${k.hex41}:${k.weight}`).join(',');
  if (keyText(actual.keys) !== keyText(target.keys)) diff.push(`keys [${keyText(actual.keys)}], expected [${keyText(target.keys)}]`);
  return diff;
}

/**
 * The business permission for K on the snapshot. MATCH only when name and the whole content agree; a permission
 * named `business` with any other content is a CONFLICT (returned with its differences), never reused or replaced.
 */
export function findBusinessPermission(snapshot, signerHex41) {
  const target = businessPermissionTarget(signerHex41);
  const named = snapshot.actives.filter((p) => p.name === BUSINESS_PERMISSION_NAME);
  if (named.length > 1) {
    return { status: 'CONFLICT', target, permissions: named, diff: [`${named.length} active permissions are named "${BUSINESS_PERMISSION_NAME}"`] };
  }
  if (named.length === 1) {
    const diff = permissionDiff(named[0], target);
    return diff.length
      ? { status: 'CONFLICT', target, permission: named[0], permissionId: named[0].id, diff }
      : { status: 'MATCH', target, permission: named[0], permissionId: named[0].id, diff: [] };
  }
  const sameContentIds = snapshot.actives.filter((p) => permissionDiff({ ...p, name: BUSINESS_PERMISSION_NAME }, target).length === 0).map((p) => p.id);
  return { status: 'MISSING', target, sameContentIds, diff: [] };
}

/** Update-body entry (wallet/accountpermissionupdate, visible:false). */
export function permissionBodyEntry(p) {
  const entry = {
    type: p.type === 'Owner' ? 0 : p.type === 'Witness' ? 1 : 2,
    permission_name: p.name,
    threshold: p.threshold,
  };
  if (p.type === 'Active') entry.operations = p.operations;
  entry.keys = p.keys.map((k) => ({ address: k.hex41, weight: k.weight }));
  return entry;
}

/** Smallest number of distinct owner keys that reach the owner threshold (decides the multi-sign fee). */
export function ownerSignaturesNeeded(owner) {
  let sum = 0;
  let n = 0;
  for (const k of [...owner.keys].sort((a, b) => b.weight - a.weight)) {
    sum += k.weight;
    n += 1;
    if (sum >= owner.threshold) return n;
  }
  return Infinity;
}

/**
 * Plan for adding the business permission. REUSE: an identical `business` already exists (id from chain).
 * CONFLICT: a `business` permission differs (diff returned, nothing built). REFUSED: the update cannot preserve the
 * account (witness account, active list full, ids not 2..n). ADD: owner + every active exactly as read, then business.
 */
export function buildBusinessPermissionPlan({ account, accountHex41, signerHex41 }) {
  const snapshot = accountPermissionSnapshot(account, accountHex41);
  const found = findBusinessPermission(snapshot, signerHex41);
  const base = { snapshot, fingerprint: snapshotFingerprint(snapshot), target: found.target };
  if (found.status === 'MATCH') return { ...base, action: 'REUSE', permissionId: found.permissionId };
  if (found.status === 'CONFLICT') return { ...base, action: 'CONFLICT', diff: found.diff, permissionId: found.permissionId ?? null };
  if (snapshot.witness) return { ...base, action: 'REFUSED', reason: 'A is a witness account; this flow does not rewrite witness permissions' };
  if (snapshot.actives.length >= MAX_ACTIVE_PERMISSIONS) return { ...base, action: 'REFUSED', reason: `A already has ${snapshot.actives.length} active permissions (max ${MAX_ACTIVE_PERMISSIONS})` };
  const idsInOrder = snapshot.actives.every((p, i) => p.id === FIRST_ACTIVE_PERMISSION_ID + i);
  if (!idsInOrder) return { ...base, action: 'REFUSED', reason: `active permission ids are [${snapshot.actives.map((p) => p.id).join(',')}], not 2..n; an update would renumber them` };
  const body = {
    owner_address: snapshot.accountHex41,
    owner: permissionBodyEntry(snapshot.owner),
    actives: [...snapshot.actives.map(permissionBodyEntry), permissionBodyEntry(found.target)],
    visible: false,
  };
  return {
    ...base,
    action: 'ADD',
    body,
    expectedPermissionId: FIRST_ACTIVE_PERMISSION_ID + snapshot.actives.length,
    ownerSignaturesNeeded: ownerSignaturesNeeded(snapshot.owner),
    sameContentIds: found.sameContentIds,
  };
}

const isUnsigned = (tx) => (Array.isArray(tx?.signature) ? tx.signature.length === 0 : tx?.signature === undefined);

/** Problems with a node-built AccountPermissionUpdate against an ADD plan (owner + actives as read, business last). */
export function checkPermissionUpdateTx(ethers, tx, { plan, nowMs, windowMs }) {
  const c = tx?.raw_data?.contract;
  if (!Array.isArray(c) || c.length !== 1 || c[0]?.type !== 'AccountPermissionUpdateContract') return ['not a single AccountPermissionUpdateContract transaction'];
  const problems = [];
  if ((c[0].Permission_id ?? 0) !== OWNER_PERMISSION_ID) problems.push('permission update must be signed under the owner permission');
  const v = c[0].parameter?.value ?? {};
  if (strip0x(v.owner_address) !== plan.snapshot.accountHex41) problems.push('owner_address is not A');
  try {
    if (!v.owner || content(normalizePermission(v.owner, 'owner')) !== content(plan.snapshot.owner)) problems.push('owner permission differs from the one read from A');
    const actives = (v.actives ?? []).map((p) => normalizePermission(p, 'active'));
    const expected = [...plan.snapshot.actives, plan.target];
    if (actives.length !== expected.length) problems.push(`expected ${expected.length} active permissions, got ${actives.length}`);
    else actives.forEach((p, i) => { if (content(p) !== content(expected[i])) problems.push(`active permission ${i} differs from the plan`); });
  } catch (e) {
    problems.push(`permission body unreadable: ${e.message}`);
  }
  if (v.witness !== undefined) problems.push('unexpected witness permission');
  if (!isUnsigned(tx)) problems.push('transaction is already signed');
  checkEnvelope(ethers, tx, { nowMs, windowMs, problems });
  return problems;
}

/**
 * After the update landed: owner and every previous active unchanged (same id, same content), witness unchanged,
 * exactly one new active equal to the business target. Returns the business id the chain actually assigned.
 */
export function verifyPermissionUpdateResult({ before, account, signerHex41 }) {
  const problems = [];
  let after;
  try {
    after = accountPermissionSnapshot(account, before.accountHex41);
  } catch (e) {
    return { ok: false, permissionId: null, problems: [`cannot read A after the update: ${e.message}`] };
  }
  if (content(after.owner) !== content(before.owner)) problems.push('owner permission changed');
  for (const p of before.actives) {
    const now = after.actives.find((x) => x.id === p.id);
    if (!now) problems.push(`active permission ${p.id} (${p.name}) disappeared`);
    else if (content(now) !== content(p)) problems.push(`active permission ${p.id} (${p.name}) changed`);
  }
  if (JSON.stringify(after.witness && content(after.witness)) !== JSON.stringify(before.witness && content(before.witness))) problems.push('witness permission changed');
  const added = after.actives.filter((x) => !before.actives.some((p) => p.id === x.id));
  if (added.length !== 1) problems.push(`expected exactly one new active permission, found ${added.length}`);
  const target = businessPermissionTarget(signerHex41);
  const business = added.length === 1 ? added[0] : null;
  if (business) problems.push(...permissionDiff(business, target).map((d) => `new permission: ${d}`));
  return { ok: problems.length === 0, permissionId: business && problems.length === 0 ? business.id : null, problems, after };
}

/** Problems with the live business permission `permissionId` on A for K (exact content; K alone reaches the threshold). */
export function businessPermissionProblems(account, accountHex41, { permissionId, signerHex41 }) {
  let snapshot;
  try {
    snapshot = accountPermissionSnapshot(account, accountHex41);
  } catch (e) {
    return [e.message];
  }
  const p = snapshot.actives.find((x) => x.id === Number(permissionId));
  if (!p) return [`A has no active permission ${permissionId}`];
  const problems = permissionDiff(p, businessPermissionTarget(signerHex41));
  const k = p.keys.find((x) => x.hex41 === strip0x(signerHex41));
  if (!k || k.weight < p.threshold) problems.push('K alone does not reach the permission threshold');
  return problems;
}

export function businessPermissionSummary(p) {
  return {
    permissionId: p.id,
    name: p.name,
    type: p.type,
    threshold: p.threshold,
    keys: p.keys,
    operations: p.operations,
    contractTypes: contractTypesOfBitmap(p.operations),
  };
}

/** Fixed TRX the chain takes from A for an AccountPermissionUpdate with `signatureCount` signatures. */
export function permissionUpdateFeeSun({ updateFeeSun, multiSignFeeSun, signatureCount }) {
  const update = BigInt(updateFeeSun ?? -1);
  const multi = BigInt(multiSignFeeSun ?? -1);
  if (update < 0n || multi < 0n) throw Error('chain parameters getUpdateAccountPermissionFee / getMultiSignFee unavailable');
  return update + (Number(signatureCount) > 1 ? multi : 0n);
}

/** Multi-sign fee only: the chain charges it on any transaction carrying more than one signature. */
export function multiSignFeeFor({ multiSignFeeSun, signatureCount }) {
  const multi = BigInt(multiSignFeeSun ?? -1);
  if (multi < 0n) throw Error('chain parameter getMultiSignFee unavailable');
  return Number(signatureCount) > 1 ? multi : 0n;
}

// ------------------------------------------------------------------ USDT transfer under the business permission

/** Decimal token text ("1.5") → base units; null for anything but a positive amount with at most `decimals` places. */
export function parseTokenAmount(text, decimals) {
  const s = typeof text === 'string' ? text.trim() : typeof text === 'number' || typeof text === 'bigint' ? String(text) : '';
  const m = /^(\d+)(?:\.(\d+))?$/.exec(s);
  if (!m || !Number.isInteger(decimals) || decimals < 0) return null;
  const frac = m[2] ?? '';
  if (frac.length > decimals) return null;
  const units = BigInt(m[1]) * 10n ** BigInt(decimals) + BigInt((frac + '0'.repeat(decimals)).slice(0, decimals) || '0');
  return units > 0n && units <= UINT256_MAX ? units : null;
}

export function usdtTransferCalldata({ toHex41, amount }) {
  const to = requireHex41(toHex41, 'Recipient B');
  const a = BigInt(amount);
  if (a <= 0n || a > UINT256_MAX) throw Error('amount must be a positive uint256');
  return '0x' + TRC20_TRANSFER_SELECTOR + word(to.slice(2)) + a.toString(16).padStart(64, '0');
}

/**
 * A plain single-key wallet: the owner permission is exactly A's own key and that key alone reaches the threshold.
 * Native multi-sign or a replaced owner key needs permission selection and signature collection, which the
 * wallet-transfer entry does not do, so such accounts are refused rather than treated as single-signer.
 */
export function plainWalletProblems(account, accountHex41) {
  const a = requireHex41(accountHex41, 'Account');
  const { owner } = accountPermissionSnapshot(account, a);
  if (owner.keys.length !== 1 || owner.keys[0].hex41 !== a) {
    return [`owner permission has ${owner.keys.length} key(s) [${owner.keys.map((k) => `${k.hex41}:${k.weight}`).join(', ')}], not only A's own key`];
  }
  if (owner.keys[0].weight < owner.threshold) return [`owner threshold ${owner.threshold} is above A's key weight ${owner.keys[0].weight}`];
  return [];
}

/**
 * Problems with a TriggerSmartContract for A → USDT.transfer(B, amount) under `permissionId`: owner A, the token,
 * exact calldata, no TRX / TRC-10, the planned fee_limit. `ownerSigned`: A signs under its owner permission (id 0
 * exactly); otherwise an active permission (id ≥ 2). `nowMs` null = confirmed tx (no signing-window / unsigned check).
 */
export function checkNativeTransferTx(ethers, tx, { ownerHex41, tokenHex41, toHex41, amount, permissionId, feeLimit, ownerSigned = false, nowMs = null, windowMs = 0 }) {
  const c = tx?.raw_data?.contract;
  if (!Array.isArray(c) || c.length !== 1 || c[0]?.type !== 'TriggerSmartContract') return ['not a single TriggerSmartContract transaction'];
  const problems = [];
  const v = c[0].parameter?.value ?? {};
  const owner = requireHex41(ownerHex41, 'Owner A');
  const token = requireHex41(tokenHex41, 'Token');
  const calldata = strip0x(usdtTransferCalldata({ toHex41, amount }));
  const pid = Number(permissionId);
  if (ownerSigned) {
    if (pid !== OWNER_PERMISSION_ID) problems.push(`permission id ${permissionId} is not the owner permission`);
  } else if (!Number.isInteger(pid) || pid < FIRST_ACTIVE_PERMISSION_ID) {
    problems.push(`permission id ${permissionId} is not an active permission`);
  }
  if ((c[0].Permission_id ?? 0) !== pid) problems.push(`Permission_id is ${c[0].Permission_id ?? 0}, expected ${pid}`);
  if (strip0x(v.owner_address) !== owner) problems.push('owner_address is not A');
  if (strip0x(v.contract_address) !== token) problems.push('contract_address is not USDT');
  if (strip0x(v.data) !== calldata) problems.push('calldata is not transfer(B, amount)');
  if (v.call_value !== undefined && Number(v.call_value) !== 0) problems.push('call sends TRX');
  if (v.call_token_value !== undefined || v.token_id !== undefined) problems.push('call sends TRC-10');
  if (Number(tx.raw_data.fee_limit) !== Number(feeLimit)) problems.push('fee_limit differs');
  let rawHex;
  if (nowMs === null) {
    rawHex = strip0x(tx?.raw_data_hex);
    if (!rawHex || ethers.sha256('0x' + rawHex).slice(2) !== strip0x(tx?.txID)) problems.push('txID is not sha256(raw_data_hex)');
  } else {
    if (!isUnsigned(tx)) problems.push('transaction is already signed');
    rawHex = checkEnvelope(ethers, tx, { nowMs, windowMs, problems });
  }
  if (!rawHex.includes(calldata) || !rawHex.includes(owner) || !rawHex.includes(token)) problems.push('raw_data_hex does not carry the checked call');
  return problems;
}

/** Signers recovered from every signature on the tx (null entries for signatures that do not recover). */
export function txSigners(ethers, tx) {
  return (Array.isArray(tx?.signature) ? tx.signature : []).map((s) => recoverTxSigner(ethers, tx.txID, s));
}

/** Local tally against a normalized permission: distinct keys only; returns { signers, weight, enough, problems }. */
export function tallyAgainstPermission(ethers, tx, permission) {
  const problems = [];
  const signers = [];
  let weight = 0;
  txSigners(ethers, tx).forEach((who, i) => {
    const key = permission.keys.find((k) => k.hex41 === who);
    if (!who) problems.push(`signature ${i} does not recover`);
    else if (!key) problems.push(`signature ${i} is from ${who}, not a key of permission ${permission.id}`);
    else if (signers.includes(who)) problems.push(`signature ${i} repeats key ${who}`);
    else {
      signers.push(who);
      weight += key.weight;
    }
  });
  return { signers, weight, enough: problems.length === 0 && weight >= permission.threshold, problems };
}

/** Problems with a wallet/getsignweight reply: ENOUGH_PERMISSION under `permissionId`, with every `signers` approved. */
export function signWeightProblems(resp, { permissionId, signers }) {
  const problems = [];
  // ENOUGH_PERMISSION is enum value 0, which protobuf JSON omits: a present but empty result object means "enough".
  const code = resp?.result && typeof resp.result === 'object' ? resp.result.code ?? 'ENOUGH_PERMISSION' : null;
  if (code !== 'ENOUGH_PERMISSION') problems.push(`getsignweight: ${code ?? 'no result'}${resp?.result?.message ? ` (${resp.result.message})` : ''}`);
  if (Number(resp?.permission?.id ?? 0) !== Number(permissionId)) problems.push(`getsignweight checked permission ${resp?.permission?.id ?? 0}, expected ${permissionId}`);
  const approved = (resp?.approved_list ?? []).map(strip0x);
  for (const s of signers) if (!approved.includes(strip0x(s))) problems.push(`getsignweight does not list ${s} as approved`);
  const threshold = Number(resp?.permission?.threshold ?? NaN);
  if (!(Number(resp?.current_weight ?? 0) >= threshold)) problems.push(`current_weight ${resp?.current_weight ?? 0} is below threshold ${resp?.permission?.threshold}`);
  return problems;
}

/** TRC-20 Transfer events of `tokenHex41` in a gettransactioninfobyid reply. */
export function transferEventsOf(info, tokenHex41) {
  const token = requireHex41(tokenHex41, 'Token').slice(2);
  return (info?.log ?? [])
    .filter((l) => strip0x(l?.address).slice(-40) === token && strip0x(l?.topics?.[0]) === TRC20_TRANSFER_TOPIC && (l.topics ?? []).length === 3)
    .map((l) => ({
      fromHex41: '41' + strip0x(l.topics[1]).slice(-40),
      toHex41: '41' + strip0x(l.topics[2]).slice(-40),
      amount: BigInt('0x' + (strip0x(l.data) || '0')),
    }));
}

/**
 * Confirmed A → USDT.transfer(B, amount) under the business permission: the body, a SUCCESS result and exactly one
 * Transfer(A, B, amount) event of the token. Null when everything matches, otherwise the first mismatch.
 */
export function verifyNativeTransferTransaction(ethers, tx, info, expected) {
  if (!tx?.txID) return 'transaction not found';
  if (expected.txID && tx.txID !== expected.txID) return `txID ${tx.txID} is not the recorded ${expected.txID}`;
  if (strip0x(info?.id) !== strip0x(tx.txID)) return 'receipt id does not match transaction txID';
  if (!Number.isSafeInteger(info?.blockNumber) || info.blockNumber < 0) return 'receipt has no valid blockNumber';
  if (!info?.receipt || typeof info.receipt !== 'object') return 'receipt is missing';
  const body = checkNativeTransferTx(ethers, tx, { ...expected, nowMs: null });
  if (body.length) return body[0];
  if (tx?.ret?.[0]?.contractRet !== 'SUCCESS') return `contractRet is ${tx?.ret?.[0]?.contractRet ?? null}`;
  if (info?.receipt?.result && info.receipt.result !== 'SUCCESS') return `receipt result is ${info.receipt.result}`;
  const events = transferEventsOf(info, expected.tokenHex41);
  const owner = strip0x(expected.ownerHex41);
  const to = strip0x(expected.toHex41);
  const hits = events.filter((e) => e.fromHex41 === owner && e.toHex41 === to && e.amount === BigInt(expected.amount));
  if (hits.length !== 1) return `expected one Transfer(A, B, ${BigInt(expected.amount)}) event, found ${hits.length} (of ${events.length} Transfer events)`;
  return null;
}

/** Confirmed AccountPermissionUpdate body + result (the resulting permissions are checked by verifyPermissionUpdateResult). */
export function verifyPermissionUpdateTransaction(tx, expected) {
  if (!tx?.txID) return 'transaction not found';
  if (expected.txID && tx.txID !== expected.txID) return `txID ${tx.txID} is not the recorded ${expected.txID}`;
  const c = tx?.raw_data?.contract;
  if (!Array.isArray(c) || c.length !== 1 || c[0]?.type !== 'AccountPermissionUpdateContract') return 'not a single AccountPermissionUpdateContract transaction';
  if ((c[0].Permission_id ?? 0) !== OWNER_PERMISSION_ID) return 'not signed under the owner permission';
  if (strip0x(c[0].parameter?.value?.owner_address) !== strip0x(expected.ownerHex41)) return 'owner_address is not A';
  if (tx?.ret?.[0]?.contractRet !== 'SUCCESS') return `contractRet is ${tx?.ret?.[0]?.contractRet ?? null}`;
  return null;
}
