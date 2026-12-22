// Virtual Deposit Address Resolution. A payment entered through SyncNode to a virtual deposit address is built, shown,
// signed and verified against its mapped on-chain receiver. Only SyncNode pages and services resolve: a transfer sent to
// the virtual address from TronLink or any other wallet still lands on the virtual address itself.
// Lookups are scoped by chainId — a Nile mapping never applies on mainnet / Shasta. No Node built-ins (the page imports
// this module too); callers pass their address normalizer in.
//
// V3.2/V3.3 binding: V = TCbZ… is an EXTERNAL_REFERENCE business identifier only (ownershipVerified=false,
// depositEnabled=false). Route B deposits are indexed against the mapped vault C, never against V.
// On-chain, a redeployed SyncNodeMultiSigVault pins the same V via immutable virtualAddress + VirtualAddressRegistered —
// that proves C *declared* the link, not that V's owner authorized it.

const HEX41 = /^41[0-9a-f]{40}$/;

/** Nile (java-tron / TronLink). Same number as gov-core NILE.chainId; kept here so the browser module stays free of Node. */
export const NILE_CHAIN_ID = 3448148188;

/** Nile SyncNodeMultiSigVault C from nile-v33-vault-manifest (TEST-USDT rehearsals). Redeploy → update this pin. */
export const NILE_VAULT_C = Object.freeze({
  base58: 'TD8UGAfL4q4fUn3WJmHELTHFqtLX48E9Vs',
  hex41: '4122a8dc1d52cd587b4e6e54da89068dd51937582e',
});

/** Fixed SyncNode business id V (not a funds controller unless also seated as a vault owner). */
export const NILE_VIRTUAL_V = Object.freeze({
  base58: 'TCbZ6avoQM3isTbw1AbyU5598aze5aibwd',
  hex41: '411cd0003aa1d04336de69f4adbb6d25e043211dda',
});

/** Keyed by (chainId, hex41) so Base58 / 41-hex / 0x forms of the same address resolve alike, only on that network. */
export const VIRTUAL_DEPOSIT_ADDRESSES = Object.freeze([
  Object.freeze({
    chainId: NILE_CHAIN_ID,
    network: 'nile',
    virtualAddressType: 'EXTERNAL_REFERENCE',
    role: 'EXTERNAL_BUSINESS_IDENTIFIER',
    ownershipVerified: false,
    /** V itself must never be treated as an on-chain deposit destination. */
    depositEnabled: false,
    directDepositEnabled: false,
    settlementEnabled: true,
    /** V occupies owners[0] on Nile C; on-chain isVirtualMultisigMember() is true. */
    multisigMember: true,
    virtual: Object.freeze({ base58: NILE_VIRTUAL_V.base58, hex41: NILE_VIRTUAL_V.hex41 }),
    /** Actual TRC20 receiver = vault C (route B). Alias: depositAddress. */
    receiver: Object.freeze({ base58: NILE_VAULT_C.base58, hex41: NILE_VAULT_C.hex41 }),
    depositAddress: Object.freeze({ base58: NILE_VAULT_C.base58, hex41: NILE_VAULT_C.hex41 }),
    disclaimer:
      'V is an unverified business reference. Vault C may declare virtualAddress=V on chain; that is not proof of V ownership or V-authorized collection.',
  }),
]);

/**
 * Registry row for a virtual hex41 on `chainId`, or null.
 * Missing / non-integer `chainId`, a bad hex41, or a mapping for another network → null (never falls back).
 */
export function virtualEntryOf(hex41, { table = VIRTUAL_DEPOSIT_ADDRESSES, chainId } = {}) {
  if (typeof hex41 !== 'string' || !HEX41.test(hex41)) return null;
  if (!Number.isSafeInteger(chainId)) return null;
  return table.find((e) => e.chainId === chainId && e.virtual.hex41 === hex41) ?? null;
}

/**
 * The mapped on-chain receiver for a virtual deposit address on `chainId`, or null.
 */
export function virtualReceiverOf(hex41, { table = VIRTUAL_DEPOSIT_ADDRESSES, chainId } = {}) {
  return virtualEntryOf(hex41, { table, chainId })?.receiver ?? null;
}

/**
 * Hex41 addresses the deposit indexer must watch (route B: Transfer.to == vault C).
 * Only entries with `settlementEnabled !== false` contribute their receiver. Virtual addresses with
 * `depositEnabled === false` are never included — indexing V would mis-book funds that never reach C.
 */
export function watchedDepositHex41s({ table = VIRTUAL_DEPOSIT_ADDRESSES, chainId } = {}) {
  if (!Number.isSafeInteger(chainId)) return [];
  const out = [];
  const seen = new Set();
  for (const e of table) {
    if (e.chainId !== chainId || e.settlementEnabled === false) continue;
    const h = e.receiver?.hex41;
    if (typeof h !== 'string' || !HEX41.test(h) || seen.has(h)) continue;
    // Refuse to watch V when depositEnabled is false (V ≠ C).
    if (e.depositEnabled === false && h === e.virtual.hex41) continue;
    seen.add(h);
    out.push(h);
  }
  return out;
}

/** `isWatched` predicate for `indexSolidBlocks` / `depositsOfReceipt` on one chain. */
export function isWatchedDepositTarget(hex41, opts) {
  return watchedDepositHex41s(opts).includes(hex41);
}

/**
 * Why a user must not send TRC20 directly to `entered` when it is a virtual business id with depositEnabled=false.
 * Null when direct send is fine (non-virtual, or an entry that explicitly enables deposits on the virtual itself).
 */
export function directDepositToVirtualProblem(hex41, { table = VIRTUAL_DEPOSIT_ADDRESSES, chainId } = {}) {
  const e = virtualEntryOf(hex41, { table, chainId });
  if (!e) return null;
  if (e.depositEnabled === false || e.directDepositEnabled === false) {
    return `virtual ${e.virtual.base58} has depositEnabled=false; send to mapped vault ${e.receiver.base58} instead`;
  }
  return null;
}

/**
 * Public query shape: what anyone can ask about a V↔C binding (off-chain registry + optional on-chain reads).
 * `onChain` is optional evidence from vault.virtualAddress() / isVirtualMultisigMember() / usedBatchIds.
 */
export function virtualAssociationView(hex41, { table = VIRTUAL_DEPOSIT_ADDRESSES, chainId, onChain = null } = {}) {
  const e = virtualEntryOf(hex41, { table, chainId });
  if (!e) return null;
  const declared =
    onChain && typeof onChain.virtualAddressHex41 === 'string'
      ? onChain.virtualAddressHex41.toLowerCase() === e.virtual.hex41
      : null;
  return {
    virtualAddress: e.virtual.base58,
    vaultAddress: e.receiver.base58,
    depositAddress: (e.depositAddress ?? e.receiver).base58,
    ownershipVerified: false,
    multisigMember: e.multisigMember === true,
    onChainDeclaresVirtual: declared,
    onChainVirtualIsOwner: onChain?.isVirtualMultisigMember === true ? true : onChain ? false : null,
    batchExecutedHint: 'Query vault BatchExecuted / usedBatchIds(batchId) on C; settlements are not stored under V.',
    disclaimer: e.disclaimer,
  };
}

/**
 * `normalize(text)` returns { base58, hex41 } or null. Null for an invalid address; otherwise the entered address and
 * the receiver the transfer must pay on chain. Options must include the service / page `chainId`.
 * When virtual, also returns the registry flags so the UI can show ownershipVerified / depositEnabled.
 */
export function resolveDepositAddress(input, normalize, { table = VIRTUAL_DEPOSIT_ADDRESSES, chainId } = {}) {
  if (typeof input !== 'string' || !input.trim()) return null;
  const entered = normalize(input.trim());
  if (!entered || !HEX41.test(entered.hex41 ?? '')) return null;
  const entry = virtualEntryOf(entered.hex41, { table, chainId });
  if (!entry) {
    return { entered: { base58: entered.base58, hex41: entered.hex41 }, receiver: { base58: entered.base58, hex41: entered.hex41 }, virtual: false, chainId };
  }
  return {
    entered: { base58: entered.base58, hex41: entered.hex41 },
    receiver: { base58: entry.receiver.base58, hex41: entry.receiver.hex41 },
    depositAddress: { base58: (entry.depositAddress ?? entry.receiver).base58, hex41: (entry.depositAddress ?? entry.receiver).hex41 },
    virtual: true,
    chainId,
    virtualAddressType: entry.virtualAddressType ?? 'EXTERNAL_REFERENCE',
    role: entry.role ?? null,
    ownershipVerified: false,
    depositEnabled: entry.depositEnabled === true,
    directDepositEnabled: entry.directDepositEnabled === true,
    settlementEnabled: entry.settlementEnabled !== false,
    multisigMember: entry.multisigMember === true,
    disclaimer: entry.disclaimer ?? null,
  };
}
