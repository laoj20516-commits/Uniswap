import { createHash } from 'node:crypto';
import { TronWeb } from 'tronweb';

export { NILE_GENESIS, NILE_ORIGIN } from './constants.mjs';
export const ATOMIC = false;
export const copy = x => structuredClone(x);
export const canonical = x => JSON.stringify(x, (_, v) => v && typeof v === 'object' && !Array.isArray(v)
  ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b))) : v);
export const hash = x => createHash('sha256').update(canonical(x)).digest('hex');
export function check(ok, message) { if (!ok) throw Error(message); }
export function keys(value, allowed, required = allowed) {
  check(value && typeof value === 'object' && !Array.isArray(value), 'Expected object');
  check(Object.keys(value).every(k => allowed.includes(k)) && required.every(k => Object.hasOwn(value, k)), 'Unexpected or missing fields');
}
export function address(value) {
  check(typeof value === 'string' && TronWeb.isAddress(value), 'Invalid TRON address');
  const hex = TronWeb.address.toHex(value).toLowerCase();
  check(hex !== '41' + '0'.repeat(40), 'Zero address prohibited');
  return hex;
}
export function sun(value) {
  check(typeof value === 'string' && /^[1-9][0-9]{0,15}$/.test(value) && BigInt(value) <= BigInt(Number.MAX_SAFE_INTEGER), 'Amount must be positive integer SUN');
  return value;
}
export function parseQR(text, now = Date.now()) {
  check(typeof text === 'string' && Buffer.byteLength(text) <= 2048, 'QR too large');
  const q = JSON.parse(text);
  keys(q, ['version','network','asset','to','amountSun','expiresAt','requestId']);
  check(q.version === 1 && q.network === 'nile' && q.asset === 'TRX', 'Only version 1 Nile TRX QR supported');
  check(typeof q.requestId === 'string' && /^[a-zA-Z0-9_-]{8,64}$/.test(q.requestId), 'Invalid requestId');
  check(Number.isSafeInteger(q.expiresAt) && q.expiresAt > now && q.expiresAt <= now + 600000, 'QR expired or expiry too distant');
  return { ...q, to:address(q.to), amountSun:sun(q.amountSun) };
}
function permission(p, type, id) {
  keys(p, ['type','id','permission_name','threshold','keys','operations','parent_id'], ['threshold','keys']);
  const enumType = {Owner:0, Witness:1, Active:2}[p.type] ?? p.type ?? type;
  check(enumType === type && (p.id ?? id) === id && (p.parent_id ?? 0) === 0, 'Unexpected permission type/id/parent');
  check(typeof (p.permission_name ?? '') === 'string' && (p.permission_name ?? '').length <= 32, 'Invalid permission name');
  check(Array.isArray(p.keys) && p.keys.length > 0 && p.keys.length <= 5, 'Invalid permission keys');
  const list = p.keys.map(k => {
    keys(k, ['address','weight']);
    check(Number.isSafeInteger(k.weight) && k.weight > 0, 'Invalid key weight');
    return { address:address(k.address), weight:k.weight };
  }).sort((a,b) => a.address.localeCompare(b.address));
  check(new Set(list.map(k => k.address)).size === list.length, 'Duplicate permission key');
  const total = list.reduce((s,k) => s + k.weight, 0);
  check(Number.isSafeInteger(total) && Number.isSafeInteger(p.threshold) && p.threshold > 0 && p.threshold <= total, 'Unreachable permission threshold');
  const out = { type, id, permission_name:p.permission_name ?? '', threshold:p.threshold, keys:list };
  if (type === 2) {
    check(typeof p.operations === 'string' && /^[0-9a-fA-F]{64}$/.test(p.operations), 'Invalid operations');
    out.operations = p.operations.toLowerCase();
  } else check(!p.operations, 'Unexpected operations');
  return out;
}
export function snapshot(account, owner) {
  check(address(account.address) === address(owner), 'Account mismatch');
  // Explicit permissions are required; default synthesis could mask incomplete RPC replies.
  check(account.owner_permission && Array.isArray(account.active_permission) && account.active_permission.length > 0 && account.active_permission.length <= 8, 'Explicit account permissions required');
  return {
    owner:permission(account.owner_permission, 0, 0),
    actives:account.active_permission.map((p,i) => permission(p, 2, i+2)),
    ...(account.witness_permission ? { witness:permission(account.witness_permission, 1, 1) } : {}),
  };
}
export function restriction(before, proposed, owner) {
  keys(proposed, ['owner','actives','witness'], ['owner','actives']);
  const after = snapshot({address:owner, owner_permission:proposed.owner, active_permission:proposed.actives, witness_permission:proposed.witness}, owner);
  check(hash(after.owner) === hash(before.owner) && hash(after.witness ?? null) === hash(before.witness ?? null), 'Owner/witness changes prohibited');
  check(after.actives.length === before.actives.length, 'Active slots must be preserved');
  after.actives.forEach((p,i) => {
    const b = before.actives[i];
    check(hash({...p, operations:b.operations, threshold:b.threshold}) === hash(b), 'Keys, weights and permission identity must be preserved');
    check(p.threshold >= b.threshold, 'Threshold reduction prohibited');
    for (let j = 0; j < 64; j += 2) check((parseInt(p.operations.slice(j,j+2),16) & ~parseInt(b.operations.slice(j,j+2),16)) === 0, 'Permission expansion prohibited');
  });
  check(hash(before) !== hash(after), 'No permission change');
  return after;
}
