// SyncNode-owned passkey wrapping of the same TronLink master K. No PRF, new EOA, or extension credential reuse.
// Format fixes an otherwise underspecified encoding: W = lowercase hex SHA256(raw userHandle || raw 32-byte salt).
// The user handle is NOT a WebAuthn-standard secret. This is the requested TronLink-style mechanism, not PRF security.
import fs from 'node:fs';
import { originalCredentialReuseCapability } from './local-wallet-tronlink-original-envelope.mjs';
import path from 'node:path';
import { createHash, createCipheriv, randomBytes, pbkdf2Sync } from 'node:crypto';
import { createRequire } from 'node:module';
import { LocalWalletSetupError } from './local-wallet-keyfile.mjs';
import { parseKeyringValue, decryptKeyringWithMasterKey } from './local-wallet-tronlink-source.mjs';
import { writePrivateFileExclusive } from './local-wallet-setup-vault.mjs';
const require = createRequire(import.meta.url);
const defaultWebauthn = require('@simplewebauthn/server');
const fail = (code, message) => { throw new LocalWalletSetupError(code, message); };
const kind = 'syncnode-tronlink-passkey';
const encoding = 'sha256-raw-userHandle-raw-salt-hex-v1';
const b64 = (b) => Buffer.from(b).toString('base64url');
function decode(s, min = 1, max = 4096) {
  if (typeof s !== 'string' || !/^[A-Za-z0-9_-]+$/.test(s)) fail('PASSKEY_FORMAT', '通行密钥数据格式不正确');
  const b = Buffer.from(s, 'base64url');
  if (b64(b) !== s || b.length < min || b.length > max) fail('PASSKEY_FORMAT', '通行密钥数据长度不正确');
  return b;
}
function fields(value, names) {
  if (!value || Object.getPrototypeOf(value) !== Object.prototype || Object.keys(value).sort().join(',') !== [...names].sort().join(',')) {
    fail('PASSKEY_FORMAT', '通行密钥记录含有缺失或未知字段');
  }
}
export function deriveTronlinkWrappingKey(userHandle, salt) {
  if (!Buffer.isBuffer(userHandle) || userHandle.length !== 32 || !Buffer.isBuffer(salt) || salt.length !== 32) {
    fail('PASSKEY_FORMAT', '用户标识与随机盐必须为 32 字节');
  }
  return Buffer.from(createHash('sha256').update(userHandle).update(salt).digest('hex'), 'ascii');
}
export function wrapTronlinkMasterKey(k, handle, salt) {
  const w = deriveTronlinkWrappingKey(handle, salt);
  const iv = randomBytes(16), kdfSalt = randomBytes(32);
  let aes; let plain;
  try {
    if (!Buffer.isBuffer(k) || !/^[0-9a-f]{64}$/.test(k.toString('ascii'))) fail('MASTER_KEY_FORMAT', '主密钥格式不正确');
    aes = pbkdf2Sync(w, kdfSalt, 10000, 32, 'sha256');
    plain = Buffer.from(JSON.stringify(k.toString('ascii')), 'utf8');
    const cipher = createCipheriv('aes-256-gcm', aes, iv);
    const data = Buffer.concat([cipher.update(plain), cipher.final(), cipher.getAuthTag()]);
    return { data: data.toString('base64'), iv: iv.toString('base64'), salt: kdfSalt.toString('base64') };
  } finally { w.fill(0); aes?.fill(0); plain?.fill(0); }
}
export function unwrapTronlinkMasterKey(vault, handle, salt) {
  const w = deriveTronlinkWrappingKey(handle, salt);
  let plain;
  try {
    plain = decryptKeyringWithMasterKey(parseKeyringValue(JSON.stringify(vault)), w);
    let k;
    try { k = JSON.parse(plain.toString('utf8')); } catch { fail('PASSKEY_VAULT_INVALID', '通行密钥金库损坏'); }
    if (typeof k !== 'string' || !/^[0-9a-f]{64}$/.test(k)) fail('PASSKEY_VAULT_INVALID', '通行密钥金库损坏');
    return Buffer.from(k, 'ascii');
  } finally { w.fill(0); plain?.fill(0); }
}
function parseRecord(text, { ownerHex41, sourceVersion, rpID, origin }) {
  if (typeof text !== 'string' || Buffer.byteLength(text) > 16384) fail('PASSKEY_FORMAT', '通行密钥记录大小不正确');
  let r; try { r = JSON.parse(text); } catch { fail('PASSKEY_FORMAT', '通行密钥记录格式不正确'); }
  fields(r, ['kind','version','encoding','ownerHex41','sourceVersion','rpID','origin','credentialId','publicKey','counter','salt','passkey_vault']);
  if (r.kind !== kind || r.version !== 1 || r.encoding !== encoding) fail('PASSKEY_FORMAT', '通行密钥记录版本不支持');
  if (r.ownerHex41 !== ownerHex41 || r.sourceVersion !== sourceVersion || r.rpID !== rpID || r.origin !== origin) {
    fail('PASSKEY_BINDING', '通行密钥与钱包、来源版本或站点不匹配');
  }
  decode(r.credentialId); decode(r.publicKey); decode(r.salt, 32, 32);
  if (!Number.isSafeInteger(r.counter) || r.counter < 0) fail('PASSKEY_FORMAT', '通行密钥计数器格式不正确');
  fields(r.passkey_vault, ['data','iv','salt']); parseKeyringValue(JSON.stringify(r.passkey_vault));
  return r;
}

/** This manager is constructed only inside the local service for a trusted TRONLINK snapshot. */
export function createTronlinkPasskeyManager({ file, ownerHex41, sourceVersion, rpID, origin, runtime,
  acl, repoRoot = null, nowMs = () => Date.now(), webauthn = defaultWebauthn,
}) {
  let pending = null;
  let challengeTimer = null;
  let failures = [];
  let liveCounter = null;
  const expire = () => {
    if (pending && (pending.expiresAt <= nowMs() || pending.runId !== runtime.runId || pending.unlockId && pending.unlockId !== runtime.publicStatus().unlockId)) {
      cancel();
    }
  };
  const cancel = () => { clearTimeout(challengeTimer); challengeTimer = null; pending?.handle?.fill(0); pending = null; };
  function load() {
    const stat = fs.lstatSync(file);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 16384) fail('PASSKEY_FORMAT', '通行密钥文件不是普通受限文件');
    const problems = acl.inspect(file).problems;
    if (problems.length) fail('PASSKEY_ACL', '通行密钥文件访问权限不符合要求');
    return parseRecord(fs.readFileSync(file, 'utf8'), { ownerHex41, sourceVersion, rpID, origin });
  }
  function status() {
    expire();
    try { load(); return { enabled: true, mechanism: 'TRONLINK_K_WRAP', pending: !!pending, originalExtensionReuse: originalCredentialReuseCapability() }; }
    catch (e) { return { enabled: false, mechanism: 'TRONLINK_K_WRAP', problem: e.code === 'ENOENT' ? null : e.code ?? 'PASSKEY_FILE', pending: !!pending, originalExtensionReuse: originalCredentialReuseCapability() }; }
  }
  function rateLimit() {
    failures = failures.filter((at) => nowMs() - at < 60000);
    if (failures.length >= 5) fail('PASSKEY_RATE_LIMIT', '尝试过于频繁，请稍后重试');
  }
  function start(phase, extra = {}) {
    expire(); rateLimit();
    if (phase === 'UNLOCK' && pending?.phase === 'UNLOCK') cancel(); // retry after cancelling the browser dialog
    if (pending) fail('PASSKEY_BUSY', '已有通行密钥操作进行中，请完成或稍后重试');
    const unlockId = phase === 'REGISTER' ? runtime.publicStatus().unlockId : null;
    pending = { phase, generation: runtime.publicStatus().generation, runId: runtime.runId, unlockId, challenge: b64(randomBytes(32)), expiresAt: nowMs()+300000, ...extra };
    challengeTimer = setTimeout(cancel, 300000); challengeTimer.unref?.();
    return pending;
  }
  function consume(phase, response) {
    expire(); rateLimit();
    const p = pending;
    if (!p || p.phase !== phase) fail('PASSKEY_CHALLENGE', '通行密钥挑战已失效或用途不符');
    clearTimeout(challengeTimer); challengeTimer = null;
    pending = null; // consumed even for malformed responses; nothing gets serialized to DB or logs
    if (!response || typeof response.id !== 'string' || response.clientExtensionResults && Object.keys(response.clientExtensionResults).length) {
      p.handle?.fill(0); fail('PASSKEY_RESPONSE', '通行密钥响应不正确');
    }
    return p;
  }
  async function registerOptions() {
    if (!runtime.getSigner() || runtime.publicStatus().unlockMethod !== 'PASSWORD') fail('PASSWORD_REQUIRED', '请先用原钱包密码解锁，再启用通行密钥');
    if (fs.existsSync(file)) fail('PASSKEY_EXISTS', '已有通行密钥记录，不覆盖；损坏或更换需独立恢复流程');
    const p = start('REGISTER', { handle: randomBytes(32) });
    try {
      const options = await webauthn.generateRegistrationOptions({
        rpID, rpName: 'SyncNode Local Wallet', userID: p.handle,
        userName: ownerHex41, challenge: p.challenge, attestationType: 'none',
        authenticatorSelection: { residentKey: 'required', userVerification: 'required' }, supportedAlgorithmIDs: [-7],
      });
      p.challenge = options.challenge;
      return { options };
    } catch (e) { cancel(); throw e; }
  }
  async function registerVerify(response) {
    const p = consume('REGISTER', response);
    try {
      const result = await webauthn.verifyRegistrationResponse({ response, expectedChallenge: p.challenge,
        expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true, supportedAlgorithmIDs: [-7] });
      if (p.expiresAt <= nowMs()) fail('PASSKEY_CHALLENGE', '通行密钥挑战已过期');
      if (!result.verified || !result.registrationInfo?.credential) fail('PASSKEY_VERIFY', '通行密钥注册验证失败');
      if (!runtime.getSigner() || runtime.publicStatus().unlockId !== p.unlockId) fail('WALLET_LOCKED', '注册期间钱包已锁定');
      const cred = result.registrationInfo.credential;
      decode(cred.id); if (response.id !== cred.id) fail('PASSKEY_VERIFY', '凭据标识不一致');
      // Re-read the handle from a real UV assertion before wrapping K. Registration alone does not prove retrieval.
      const next = start('BIND', { handle: p.handle, credential: cred, unlockId: p.unlockId });
      return { options: { challenge: next.challenge, rpId: rpID, allowCredentials: [{ id: cred.id, type: 'public-key' }], userVerification: 'required', timeout: 60000 } };
    } catch (e) { p.handle.fill(0); failures.push(nowMs()); throw Error('通行密钥注册失败，请重新开始'); }
  }
  async function verifyAssertion(p, response, credential) {
    if (response.id !== credential.id) fail('PASSKEY_VERIFY', '通行密钥不匹配');
    const handle = decode(response.response?.userHandle, 32, 32);
    try {
      const result = await webauthn.verifyAuthenticationResponse({ response, expectedChallenge: p.challenge,
        expectedOrigin: origin, expectedRPID: rpID, credential, requireUserVerification: true });
      if (p.expiresAt <= nowMs()) fail('PASSKEY_CHALLENGE', '通行密钥挑战已过期');
      if (!result.verified) fail('PASSKEY_VERIFY', '通行密钥验证失败');
      return { handle: Buffer.from(handle), counter: result.authenticationInfo.newCounter };
    } finally { handle.fill(0); }
  }
  async function bindVerify(response) {
    const p = consume('BIND', response); let assertion;
    try {
      assertion = await verifyAssertion(p, response, p.credential);
      if (!assertion.handle.equals(p.handle)) fail('PASSKEY_HANDLE', '认证器返回的用户标识不匹配');
      if (!runtime.getSigner() || runtime.publicStatus().unlockId !== p.unlockId) fail('WALLET_LOCKED', '钱包已锁定');
      const salt = randomBytes(32);
      await runtime.withMasterKey(async (k) => {
        const passkey_vault = wrapTronlinkMasterKey(k, assertion.handle, salt);
        const check = unwrapTronlinkMasterKey(passkey_vault, assertion.handle, salt);
        try { if (!check.equals(k)) fail('PASSKEY_VERIFY', '金库自检失败'); } finally { check.fill(0); }
        const r = { kind, version: 1, encoding, ownerHex41, sourceVersion, rpID, origin,
          credentialId: p.credential.id, publicKey: b64(p.credential.publicKey), counter: assertion.counter,
          salt: b64(salt), passkey_vault };
        parseRecord(JSON.stringify(r), { ownerHex41, sourceVersion, rpID, origin });
        writePrivateFileExclusive({ dir: path.dirname(file), fileName: path.basename(file), text: JSON.stringify(r)+'\n', acl, repoRoot });
      });
      liveCounter = assertion.counter;
      return { ok: true, enabled: true };
    } catch { failures.push(nowMs()); throw Error('通行密钥启用失败，未获得新的解锁能力'); }
    finally { p.handle?.fill(0); assertion?.handle.fill(0); if (response?.response) response.response.userHandle = null; }
  }
  function unlockOptions() {
    const r = load(); const p = start('UNLOCK', { recordHash: createHash('sha256').update(JSON.stringify(r)).digest('hex') });
    return { options: { challenge: p.challenge, rpId: rpID, allowCredentials: [{ id: r.credentialId, type: 'public-key' }], userVerification: 'required', timeout: 60000 } };
  }
  async function unlockVerify(response) {
    const p = consume('UNLOCK', response); let assertion; let k;
    try {
      const r = load();
      if (createHash('sha256').update(JSON.stringify(r)).digest('hex') !== p.recordHash) fail('PASSKEY_CHANGED', '通行密钥记录已变化');
      assertion = await verifyAssertion(p, response, { id: r.credentialId, publicKey: decode(r.publicKey), counter: liveCounter ?? r.counter });
      if (runtime.publicStatus().generation !== p.generation) fail('UNLOCK_CANCELLED', '验证期间钱包已锁定');
      k = unwrapTronlinkMasterKey(r.passkey_vault, assertion.handle, decode(r.salt,32,32));
      const out = await runtime.unlockWithMasterKey(k, 'PASSKEY');
      liveCounter = assertion.counter;
      failures = [];
      return out;
    } catch { failures.push(nowMs()); throw Error('通行密钥解锁失败，请重试或使用原钱包密码'); }
    finally { k?.fill(0); assertion?.handle.fill(0); if (response?.response) response.response.userHandle = null; }
  }
  return { status, registerOptions, registerVerify, bindVerify, unlockOptions, unlockVerify, cancel };
}


