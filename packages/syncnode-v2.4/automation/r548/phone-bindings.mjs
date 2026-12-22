import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
const require = createRequire(new URL('../../../sync-node-tron/package.json', import.meta.url));
const { TronWeb } = require('tronweb');
const fail = code => { throw Object.assign(new Error(code), { code }); };

/** Per-flow routing bindings, not proof of ownership and never a global Owner setting. */
export function createPhoneBindings({ signer, now = Date.now, ttlMs = 600000 } = {}) {
  const bindings = new Map();
  function resolve(bindingId, address) {
    const binding = bindings.get(bindingId);
    if (!binding || binding.expiresAt <= now()) fail('BINDING_EXPIRED');
    if (binding.owner !== address) fail('WALLET_A_MISMATCH');
    return binding;
  }
  function bind({ address, chainId, previousBindingId } = {}) {
    if (String(chainId).toLowerCase() !== '0xcd8690dc') fail('NETWORK_NOT_NILE');
    if (typeof address !== 'string' || !TronWeb.isAddress(address) || !address.startsWith('T')) fail('INVALID_ADDRESS');
    if (address === signer) fail('SIGNER_MISMATCH');
    for (const [id, b] of bindings) if (b.expiresAt <= now()) bindings.delete(id);
    if (bindings.size >= 1000) fail('BINDING_LIMIT');
    if (previousBindingId) bindings.delete(previousBindingId);
    const binding = {
      bindingId: randomUUID(),
      owner: address,
      expiresAt: now() + ttlMs,
      ownershipVerified: false,
    };
    bindings.set(binding.bindingId, binding);
    return { ok: true, ...binding, ownerBase58: address, ownershipVerified: false, broadcastPerformed: false };
  }
  /**
   * Mark ownership only after V2.5 Owner login challenge succeeded for the same address.
   * Provider account read alone must never set this true.
   */
  function markOwnershipVerified({ bindingId, address } = {}) {
    const binding = resolve(bindingId, address);
    binding.ownershipVerified = true;
    return {
      ok: true,
      bindingId: binding.bindingId,
      ownerBase58: binding.owner,
      ownershipVerified: true,
      expiresAt: binding.expiresAt,
      broadcastPerformed: false,
    };
  }
  function get(bindingId) {
    return bindings.get(bindingId) || null;
  }
  return { bind, resolve, markOwnershipVerified, get };
}
