import crypto from 'node:crypto';

// Synthetic stand-in for an authenticator's PRF: deterministic per credential secret and input, like hmac-secret.
export const syntheticPrf = (credentialSecret) => (input) => crypto.createHmac('sha256', credentialSecret).update(input).digest();

export const CRED_SECRET = Buffer.from('synthetic-credential-secret-0001', 'utf8');
export const OTHER_CRED_SECRET = Buffer.from('synthetic-credential-secret-0002', 'utf8');

// Deterministic synthetic owner derivation (no real wallet): same key -> same public address.
export const deriveOwner = (hex) => ({
  hex41: '41' + crypto.createHash('sha256').update(hex).digest('hex').slice(0, 40),
  base58: 'T' + crypto.createHash('sha256').update('b58:' + hex).digest('hex').slice(0, 33),
});

export const TRUSTED = Object.freeze({ vaultId: 'vault-1', rpId: 'localhost', credentialId: 'cred-abc' });

export function vaultParams(overrides = {}) {
  const privateKeyHex = overrides.privateKeyHex ?? crypto.randomBytes(32).toString('hex');
  const prf = syntheticPrf(overrides.credentialSecret ?? CRED_SECRET);
  const prfInput = overrides.prfInput ?? crypto.randomBytes(32);
  return {
    privateKeyHex,
    prfInput,
    prfOutput: prf(prfInput),
    recoveryKey: overrides.recoveryKey ?? crypto.randomBytes(32),
    ...TRUSTED,
    deriveOwner,
    expectedOwner: deriveOwner(privateKeyHex),
    prf,
  };
}

// Known-answer vector inputs for fixtures/local-wallet-vault-v1.kat.json: synthetic, derived from public labels.
const label32 = (label) => crypto.createHash('sha256').update(`synthetic-vault-kat:${label}`).digest();
export function KAT_INPUTS() {
  const privateKeyHex = label32('private-key').toString('hex');
  const prfInput = label32('prf-input');
  return {
    privateKeyHex,
    prfInput,
    prfOutput: syntheticPrf(CRED_SECRET)(prfInput),
    recoveryKey: label32('recovery-key'),
    vaultId: 'kat-vault-v1',
    rpId: 'localhost',
    credentialId: 'kat-credential',
    deriveOwner,
    expectedOwner: deriveOwner(privateKeyHex),
  };
}

export const clone = (o) => JSON.parse(JSON.stringify(o));

export function flipCt(box) {
  const ct = Buffer.from(box.ct, 'base64');
  ct[0] ^= 0xff;
  box.ct = ct.toString('base64');
}
