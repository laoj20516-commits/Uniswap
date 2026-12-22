// Setup proofs for the vault setup window. After the browser has unlocked the new envelope (with a fresh PRF evaluation
// on the stored prfInput, or with the re-entered recovery key), it signs a server-issued message with the decrypted A
// key. The server recovers the signer and compares it with A, so it learns that the unlock worked without receiving
// the PRF output, DEK, KEK, recovery key or private key. Platform-neutral: the caller passes its ethers v6 namespace
// (the browser bundle or the Node package), so the page and the server share one digest.
export const SETUP_PROOF_KINDS = Object.freeze(['passkey', 'recovery']);
export const SETUP_PROOF_TITLE = 'sync-node-tron local wallet vault setup proof v1';
export const SETUP_PROOF_PURPOSE = 'prove control of wallet A key during local vault setup; not a transaction; not valid for any transfer';
const TRON_MESSAGE_PREFIX = '\x19TRON Signed Message:\n';

const PROOF_FIELDS = Object.freeze([
  ['purpose', (v) => v === SETUP_PROOF_PURPOSE],
  ['kind', (v) => SETUP_PROOF_KINDS.includes(v)],
  ['setupSession', (v) => /^[A-Za-z0-9_-]{16,128}$/.test(v)],
  ['origin', (v) => /^(?:http:\/\/localhost:[0-9]{1,5}|https:\/\/(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}(?::[0-9]{1,5})?)$/.test(v)],
  ['owner', (v) => /^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(v)],
  ['vaultId', (v) => /^vault-[0-9a-f]{16}$/.test(v)],
  ['credentialId', (v) => /^[A-Za-z0-9_-]{16,1400}$/.test(v)],
  ['envelopeSha256', (v) => /^[0-9a-f]{64}$/.test(v)],
  ['nonce', (v) => /^[A-Za-z0-9_-]{16,128}$/.test(v)],
  ['expiresAt', (v) => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(v) && new Date(v).toISOString() === v],
]);

/**
 * The one-time setup proof message: bound to the setup session, origin, A, vault, credential, envelope, a random
 * nonce and an expiry, and stating that it is not a transaction.
 */
export function buildSetupProofMessage({ kind, setupSession, origin, ownerBase58, vaultId, credentialId, envelopeSha256, nonce, expiresAtMs }) {
  const values = {
    purpose: SETUP_PROOF_PURPOSE, kind, setupSession, origin, owner: ownerBase58, vaultId, credentialId, envelopeSha256, nonce,
    expiresAt: new Date(expiresAtMs).toISOString(),
  };
  const message = [SETUP_PROOF_TITLE, ...PROOF_FIELDS.map(([name]) => `${name}: ${values[name]}`)].join('\n');
  if (!parseSetupProofMessage(message)) throw new Error('setup proof message fields are malformed');
  return message;
}

/** Fields of a well-formed setup proof message (exact title, field order and formats), or null. */
export function parseSetupProofMessage(message) {
  if (typeof message !== 'string') return null;
  const lines = message.split('\n');
  if (lines.length !== PROOF_FIELDS.length + 1 || lines[0] !== SETUP_PROOF_TITLE) return null;
  const out = {};
  for (let i = 0; i < PROOF_FIELDS.length; i += 1) {
    const [name, valid] = PROOF_FIELDS[i];
    const prefix = `${name}: `;
    if (!lines[i + 1].startsWith(prefix)) return null;
    const value = lines[i + 1].slice(prefix.length);
    if (!valid(value)) return null;
    out[name] = value;
  }
  return out;
}

/**
 * Sign a setup proof only after checking the message is a setup proof for the key's own A, of the expected kind, for
 * this page's origin and not yet expired, so an unexpected server message is refused. This holds only while the page
 * code itself is trusted: the same server serves this module and could replace the check.
 */
export function signSetupProofChecked(ethers, privateKeyHex, message, { kind, origin, nowMs }) {
  const fields = parseSetupProofMessage(message);
  const reject = (why) => Object.assign(new Error(`拒绝签署：${why}`), { code: 'PROOF_MESSAGE_REJECTED' });
  if (!fields) throw reject('不是金库设置证明消息');
  if (fields.kind !== kind) throw reject('证明类型不符');
  if (fields.origin !== origin) throw reject('来源不符');
  if (fields.owner !== ownerOfPrivateKey(ethers, privateKeyHex).base58) throw reject('解锁得到的私钥不是消息中的钱包 A');
  if (!(Date.parse(fields.expiresAt) > nowMs)) throw reject('证明消息已过期');
  return signSetupProof(ethers, privateKeyHex, message);
}

/** TRON signMessageV2 digest: keccak256(prefix || byteLength || message). */
export function setupProofDigest(ethers, message) {
  const bytes = ethers.toUtf8Bytes(String(message));
  return ethers.keccak256(ethers.concat([ethers.toUtf8Bytes(`${TRON_MESSAGE_PREFIX}${bytes.length}`), bytes]));
}

export function signSetupProof(ethers, privateKeyHex, message) {
  return new ethers.SigningKey(`0x${String(privateKeyHex).replace(/^0x/i, '')}`).sign(setupProofDigest(ethers, message)).serialized;
}

/** The signer of `signature` over `message` as lowercase hex41, or null when the signature does not parse. */
export function recoverSetupProofSigner(ethers, message, signature) {
  if (typeof signature !== 'string' || !/^0x[0-9a-fA-F]{130}$/.test(signature)) return null;
  try {
    return `41${ethers.recoverAddress(setupProofDigest(ethers, message), signature).slice(2).toLowerCase()}`;
  } catch {
    return null;
  }
}

export function hex41ToBase58(ethers, hex41) {
  const body = ethers.getBytes(`0x${hex41}`);
  const check = ethers.getBytes(ethers.sha256(ethers.sha256(body))).slice(0, 4);
  return ethers.encodeBase58(ethers.concat([body, check]));
}

/** { hex41, base58 } of a 64-hex secp256k1 key (0x41 || keccak256(pubkey)[12:]). */
export function ownerOfPrivateKey(ethers, privateKeyHex) {
  const key = new ethers.SigningKey(`0x${String(privateKeyHex).replace(/^0x/i, '')}`);
  const hex41 = `41${ethers.computeAddress(key.publicKey).slice(2).toLowerCase()}`;
  return { hex41, base58: hex41ToBase58(ethers, hex41) };
}
