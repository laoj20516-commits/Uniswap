import { createHash } from 'node:crypto';

export class GateError extends Error {
  constructor(code, message = code) {
    super(message);
    this.code = code;
  }
}

const BASE58_RE = /^T[1-9A-HJ-NP-Za-km-z]{33}$/;
const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

/** Decode Base58 → bytes; returns null on invalid alphabet. */
function decodeBase58(str) {
  if (typeof str !== 'string' || !str.length) return null;
  let num = 0n;
  for (const ch of str) {
    const i = ALPHABET.indexOf(ch);
    if (i < 0) return null;
    num = num * 58n + BigInt(i);
  }
  const hex = num.toString(16);
  const padded = hex.length % 2 ? `0${hex}` : hex;
  const bytes = Buffer.from(padded, 'hex');
  const leadingZeros = [...str].findIndex((c) => c !== '1');
  const zeros = leadingZeros < 0 ? str.length : leadingZeros;
  return Buffer.concat([Buffer.alloc(zeros), bytes]);
}

/** Base58Check address validation (version 0x41 + 20-byte payload + 4-byte checksum). */
export function isBase58CheckAddress(address) {
  if (!BASE58_RE.test(address)) return false;
  const decoded = decodeBase58(address);
  if (!decoded || decoded.length !== 25 || decoded[0] !== 0x41) return false;
  const payload = decoded.subarray(0, 21);
  const checksum = decoded.subarray(21);
  const hash = createHash('sha256').update(createHash('sha256').update(payload).digest()).digest();
  return checksum.equals(hash.subarray(0, 4));
}

/**
 * Assert a TRON Base58 address. Prefer Base58Check; optional `isAddress` (e.g. TronWeb.isAddress) may be injected.
 */
export function assertAddress(address, isAddress) {
  if (typeof isAddress === 'function') {
    if (!isAddress(address)) throw new GateError('INVALID_TRON_ADDRESS');
    return address;
  }
  if (!isBase58CheckAddress(address)) throw new GateError('INVALID_TRON_ADDRESS');
  return address;
}

export function canonical(v) {
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  if (v && typeof v === 'object') {
    return `{${Object.keys(v)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(v);
}

/**
 * Policy gate for TRC20 transfer facts.
 * Amounts are token **base units** (not TRX sun). Legacy `amountSun` / `maxAmountSun` aliases are accepted.
 */
export function assertTransferPolicy({
  recipient,
  contractAddress,
  amountBaseUnits,
  amountSun,
  allowedContracts,
  allowedRecipients,
  maxAmountBaseUnits,
  maxAmountSun,
  permissionId = 3,
  isAddress,
}) {
  assertAddress(recipient, isAddress);
  assertAddress(contractAddress, isAddress);
  if (permissionId !== 3) throw new GateError('WRONG_PERMISSION_ID');
  if (!Array.isArray(allowedContracts) || !allowedContracts.includes(contractAddress)) {
    throw new GateError('CONTRACT_NOT_ALLOWED');
  }
  if (!Array.isArray(allowedRecipients) || !allowedRecipients.includes(recipient)) {
    throw new GateError('RECIPIENT_NOT_ALLOWED');
  }
  const amount = amountBaseUnits ?? amountSun;
  const max = maxAmountBaseUnits ?? maxAmountSun;
  if (amount === undefined || max === undefined) throw new GateError('AMOUNT_OUT_OF_POLICY');
  if (!/^\d+$/.test(String(amount)) || BigInt(amount) <= 0n || BigInt(amount) > BigInt(max)) {
    throw new GateError('AMOUNT_OUT_OF_POLICY');
  }
  return true;
}
