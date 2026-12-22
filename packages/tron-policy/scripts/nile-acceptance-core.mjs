// Pure helpers for the Nile acceptance run (nile-acceptance-cli.mjs). Callers pass ethers in.

// The first require() in Permit2PolicySpender.execute that a call would hit, in source order, or null
// when every Spender check passes. Token-level failures inside Permit2.transferFrom surface as the
// solmate SafeTransferLib message.
export function expectedExecuteRejection(s, { caller, amount }) {
  const a = BigInt(amount);
  if (caller !== s.operator) return 'operator only';
  if (s.state !== 1 || s.paused) return 'inactive';
  if (s.now < s.validAfter || s.now >= s.expiration) return 'period';
  if (!s.permit2CodeMatches) return 'permit2 changed';
  if (a === 0n || a > s.maxPerOperation) return 'operation limit';
  if (a > s.maxPerDay - s.spentToday) return 'day limit';
  if (a > s.lifetimeBudget - s.totalSpent) return 'lifetime limit';
  if (s.baseAllowance < a) return 'base allowance';
  if (s.scopedAmount < a || s.now > s.scopedExpiration) return 'scoped allowance';
  if (s.ownerBalance < a) return 'TRANSFER_FROM_FAILED';
  return null;
}

export const PERMIT_TYPES = {
  PermitDetails: [
    { name: 'token', type: 'address' },
    { name: 'amount', type: 'uint160' },
    { name: 'expiration', type: 'uint48' },
    { name: 'nonce', type: 'uint48' },
  ],
  PermitSingle: [
    { name: 'details', type: 'PermitDetails' },
    { name: 'spender', type: 'address' },
    { name: 'sigDeadline', type: 'uint256' },
  ],
};

export function permitDomain(chainId, permit2Evm) {
  return { name: 'Permit2', chainId, verifyingContract: permit2Evm };
}

export function permitMessage({ token, amount, expiration, nonce, spender, sigDeadline }) {
  return {
    details: { token, amount: BigInt(amount), expiration: BigInt(expiration), nonce: BigInt(nonce) },
    spender,
    sigDeadline: BigInt(sigDeadline),
  };
}

export const permitTuple = (m) => [[m.details.token, m.details.amount, m.details.expiration, m.details.nonce], m.spender, m.sigDeadline];

// Flip the low bit of one byte of a 0x-prefixed signature; byteIndex counts from the start.
export function flipSignatureByte(signature, byteIndex) {
  const bytes = Buffer.from(signature.slice(2), 'hex');
  if (byteIndex < 0 || byteIndex >= bytes.length) throw Error('byteIndex out of range');
  bytes[byteIndex] ^= 1;
  return '0x' + bytes.toString('hex');
}

// Error(string) message, or the custom error name from `iface`, or the raw data when unknown.
export function decodeRevert(iface, dataHex) {
  const data = dataHex ? (dataHex.startsWith('0x') ? dataHex : '0x' + dataHex) : '0x';
  if (data === '0x') return 'no revert data';
  try {
    const e = iface.parseError(data);
    if (e) return e.name === 'Error' ? String(e.args[0]) : e.name;
  } catch { /* unknown selector */ }
  return data;
}
