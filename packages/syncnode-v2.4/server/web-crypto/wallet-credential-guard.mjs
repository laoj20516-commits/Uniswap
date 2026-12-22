/**
 * GWC11 — refuse real wallet credential ingestion on lab / WebCrypto paths.
 * Web Crypto Integration must never accept privateKey / mnemonic / seed.
 */
const FORBIDDEN_KEYS = [
  'privateKey',
  'private_key',
  'mnemonic',
  'seed',
  'seedPhrase',
  'seed_phrase',
  'recoveryPhrase',
  'recovery_phrase',
  'walletPrivateKey',
  'hexPrivateKey',
];

export function rejectWalletCredentialPayload(payload) {
  if (payload == null || typeof payload !== 'object' || Array.isArray(payload)) {
    return { ok: true, rejected: false, code: 'GWC11' };
  }
  const found = collectForbidden(payload, []);
  if (found.length > 0) {
    return {
      ok: false,
      rejected: true,
      reason: 'REAL_WALLET_CREDENTIAL_REJECTED',
      code: 'GWC11',
      fields: found,
    };
  }
  return { ok: true, rejected: false, code: 'GWC11' };
}

function collectForbidden(obj, path, out = []) {
  for (const [k, v] of Object.entries(obj)) {
    const p = path.concat(k);
    if (FORBIDDEN_KEYS.includes(k)) {
      out.push(p.join('.'));
      continue;
    }
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      collectForbidden(v, p, out);
    }
  }
  return out;
}
