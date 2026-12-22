/**
 * W01 — Crypto Runtime (Web Crypto subtle under secure context).
 * Does not invent algorithms; probes the browser/Node host.
 */

export function getCrypto() {
  const c = globalThis.crypto;
  if (!c || typeof c.getRandomValues !== 'function') {
    throw Object.assign(new Error('Web Crypto CSPRNG unavailable'), { code: 'CRYPTO_RUNTIME_MISSING' });
  }
  if (!c.subtle) {
    throw Object.assign(new Error('Web Crypto SubtleCrypto unavailable (requires secure context)'), {
      code: 'CRYPTO_SUBTLE_MISSING',
    });
  }
  return c;
}

/** GWC01 / GWC02 probe — real detection, no hardcoded PASS. */
export function probeCryptoRuntime(opts = {}) {
  const protocol = opts.protocol
    ?? (typeof location !== 'undefined' ? location.protocol : 'node:');
  let isSecureContext;
  if (typeof opts.isSecureContext === 'boolean') {
    isSecureContext = opts.isSecureContext;
  } else if (typeof globalThis.isSecureContext === 'boolean') {
    isSecureContext = globalThis.isSecureContext;
  } else if (typeof process !== 'undefined' && process.versions?.node) {
    isSecureContext = true; // Node WebCrypto host for W10 regression
  } else {
    isSecureContext = protocol === 'https:';
  }
  const c = globalThis.crypto;
  const hasGetRandomValues = Boolean(c && typeof c.getRandomValues === 'function');
  const hasSubtle = Boolean(c && c.subtle
    && typeof c.subtle.generateKey === 'function'
    && typeof c.subtle.sign === 'function'
    && typeof c.subtle.encrypt === 'function'
    && typeof c.subtle.digest === 'function');
  return {
    module: 'W01',
    hasGetRandomValues,
    hasSubtle,
    isSecureContext: isSecureContext === true,
    protocol,
    ok: hasGetRandomValues && hasSubtle && isSecureContext === true,
    PRODUCTION_E2E_SUCCESS: false,
  };
}
