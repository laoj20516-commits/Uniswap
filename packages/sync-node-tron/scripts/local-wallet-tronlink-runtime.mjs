// In-process unlock state for the TRONLINK key source (step 7). Startup stays locked: this module decrypts the
// imported keyring with the same master K recovered through password or a verified passkey wrapper.
// K remains in a wipeable memory buffer while unlocked; the password and plaintext keyring are dropped.
// Lock / logout / TTL / lease loss / config change / restart wipe K, disable signing, revoke sessions and call onLock;
// the lease and service. The password is never stored. Mainnet NOT APPROVED.
// Audit: each process records a service run (runId); each successful unlock gets an unlockId bound to the signer and
// recorded before the signer becomes usable; every lock closes it. Ids, versions and times only — no secrets.
import fs from 'node:fs';
import { randomBytes } from 'node:crypto';
import { LocalWalletSetupError } from './local-wallet-keyfile.mjs';
import { createLocalWalletSigner } from './local-wallet-signer.mjs';
import { parseTronlinkSnapshotText } from './local-wallet-tronlink-import.mjs';
import {
  TRONLINK_LIMITS,
  TRONLINK_UNLOCK_FAILED_MESSAGE,
  deriveTronlinkMasterKey,
  decryptKeyringWithMasterKey,
  ownerKeyFromKeyring,
} from './local-wallet-tronlink-source.mjs';

export const TRONLINK_UNLOCK_TTL_MS = 30 * 60_000;
export const TRONLINK_WATCH_INTERVAL_MS = 5_000;
export const TRONLINK_LOCKED_MESSAGE = '钱包已锁定：请用密码或已绑定的通行密钥解锁';
export const TRONLINK_OWNER_USERNAME = 'tronlink-owner';

const fail = (code, message) => { throw new LocalWalletSetupError(code, message); };

/**
 * @param {object} deps
 * @param {string} deps.keyringFile
 * @param {{ hex41: string, base58: string }} deps.owner
 * @param {ReturnType<import('./local-wallet-store.mjs').openLocalWalletStore>} deps.store
 * @param {{ issueSession: (userId: string, opts: { notAfterMs: number }) => { token: string, csrfToken: string, expiresAtMs: number, sessionId: string }, revokeAllSessionsForUser: (userId: string) => void }} deps.auth
 * @param {(hex41: string) => Promise<object>} deps.getAccount
 * @param {(raw: string, label?: string) => { hex41: string, base58: string }} deps.toAddress
 * @param {object} [deps.signerOptions]  forwarded to createLocalWalletSigner (store/holder/policy)
 * @param {() => number} [deps.nowMs]
 * @param {number} [deps.unlockTtlMs]
 * @param {(line: string) => void} [deps.log]  reason codes only — never passwords or keys
 * @param {(reason: string) => void} [deps.onLock]  every lock path (user, logout, TTL, lease, config, dispose) ends here
 * @param {() => string[]} [deps.configProbe]  [] while the boot-time config / snapshot bytes are unchanged
 * @param {string|null} [deps.expectedSourceVersion]  snapshot digest trusted at boot; unlock refuses another one
 * @param {number} [deps.watchIntervalMs]  while unlocked: how often expiry and config are re-checked
 * @param {string} [deps.runId]  this process's audit id (server-generated); random when omitted
 * @param {string} [deps.instanceId]
 * @param {string|null} [deps.configDigest]  sha256 of the instance config trusted at boot
 * @param {boolean} [deps.broadcastEnabled]
 */
export function createTronlinkUnlockRuntime({
  keyringFile,
  owner,
  store,
  auth,
  getAccount,
  toAddress,
  signerOptions = {},
  nowMs = () => Date.now(),
  unlockTtlMs = TRONLINK_UNLOCK_TTL_MS,
  log = () => {},
  onLock = () => {},
  configProbe = () => [],
  expectedSourceVersion = null,
  watchIntervalMs = TRONLINK_WATCH_INTERVAL_MS,
  runId = randomBytes(12).toString('hex'),
  instanceId = 'default',
  configDigest = null,
  broadcastEnabled = false,
}) {
  if (!keyringFile || !owner?.hex41) fail('TRONLINK_CONFIG_INCOMPLETE', 'TronLink 解锁缺少密文路径或 A');
  // A new process starts locked: sessions left by a previous process (killed before it could lock) must not log in.
  const stale = store.getUserByUsername(TRONLINK_OWNER_USERNAME);
  if (stale) auth.revokeAllSessionsForUser(stale.userId);
  const started = store.beginServiceRun({
    runId,
    instanceId,
    keySource: 'TRONLINK',
    ownerHex41: owner.hex41,
    configDigest,
    sourceVersion: expectedSourceVersion,
    broadcastEnabled,
    pid: process.pid,
  });
  if (started.interruptedUnlocks) log(`上一进程未正常锁定：${started.interruptedUnlocks} 条解锁记录标为进程中断（检测时间为本次启动）`);
  let signer = null;
  let masterKey = null;
  let unlockMethod = null;
  let epoch = 0;
  let unlockedUserId = null;
  let unlockExpiresAtMs = null;
  let timer = null;
  let watch = null;
  let sourceVersion = null;
  /** Immutable context of the current unlock (from the decrypt path); null while locked. */
  let current = null;

  const clearTimer = () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    if (watch) {
      clearInterval(watch);
      watch = null;
    }
  };

  const publicStatus = () => ({
    keySource: 'TRONLINK',
    locked: !signer,
    unlocked: !!signer,
    signerAvailable: !!signer,
    owner: owner.base58,
    unlockExpiresAtMs,
    sourceVersion,
    runId,
    unlockMethod,
    generation: epoch,
    unlockId: current?.unlockId ?? null,
  });

  /** Disable first; the audit write comes after and its failure never keeps the wallet unlocked. */
  function lock({ reason = 'LOCK' } = {}) {
    clearTimer();
    epoch += 1;
    masterKey?.fill(0);
    masterKey = null;
    unlockMethod = null;
    const had = signer;
    const closing = current;
    signer = null;
    current = null;
    unlockExpiresAtMs = null;
    had?.disable(reason);
    if (unlockedUserId) {
      try { auth.revokeAllSessionsForUser(unlockedUserId); } catch { /* best-effort */ }
    }
    unlockedUserId = null;
    if (closing) {
      try {
        store.closeUnlock(closing.unlockId, reason);
      } catch (e) {
        log(`锁定审计写入失败［${e?.code ?? 'ERROR'}］；签名器已停用`);
      }
    }
    if (had) {
      log(`TronLink 已锁定［${reason}］`);
      try { onLock(reason); } catch (e) { log(`锁定后释放失败［${e?.code ?? 'ERROR'}］`); }
    }
    return publicStatus();
  }

  function check() {
    if (!signer) return { problems: [TRONLINK_LOCKED_MESSAGE], reason: null };
    if (unlockExpiresAtMs == null || nowMs() >= unlockExpiresAtMs) {
      return { problems: ['解锁已到期：请重新验证密码或通行密钥'], reason: 'TTL' };
    }
    const changed = configProbe();
    if (changed.length) return { problems: [`配置已变化，钱包已锁定：${changed.join('；')}`], reason: 'CONFIG_CHANGED' };
    return { problems: [], reason: null };
  }

  /** Side-effect free (safe inside the signing claim transaction): [] only while unlocked, in time, config unchanged. */
  function signProblems() {
    return check().problems;
  }

  /** Same answer as signProblems, but locks first when the unlock has ended, so no live signer is left behind. */
  function unlockProblems() {
    const { problems, reason } = check();
    if (reason) lock({ reason });
    return problems;
  }

  function getSigner() {
    return unlockProblems().length ? null : signer;
  }

  /** Failed attempts are recorded by reason code only; they never create an unlockId. */
  async function unlock(passwordBytes) {
    const k = deriveTronlinkMasterKey(passwordBytes);
    try { return await unlockWithMasterKey(k, 'PASSWORD'); }
    finally { k.fill(0); }
  }

  // Internal process capability; only the dedicated, verified passkey handler calls this. Never an HTTP raw-K API.
  async function unlockWithMasterKey(k, method = 'PASSKEY') {
    try {
      return await unlockOnce(k, method);
    } catch (e) {
      try {
        store.recordUnlockFailure({ runId, reasonCode: e?.code ?? 'UNLOCK_ERROR' });
      } catch {
        log('解锁失败审计写入失败');
      }
      throw e;
    }
  }

  /**
   * checkData + setData: decrypt imported snapshot, extract A only, build memory signer bound to a new unlockId, ensure
   * owner user, issue session, record the unlock, and only then expose the signer. Wrong password → DECRYPT_FAILED.
   */
  async function unlockOnce(k, method) {
    const startingEpoch = epoch;
    unlockProblems();
    if (signer) {
      return {
        ...publicStatus(),
        keyringDecrypt: 'PASS',
        passwordDecrypt: method === 'PASSWORD' ? 'PASS' : undefined,
        targetAccount: 'MATCH',
        owner: owner.base58,
        idempotent: true,
        session: null,
      };
    }

    const changed = configProbe();
    if (changed.length) {
      log('解锁拒绝［CONFIG_CHANGED］');
      fail('CONFIG_CHANGED', `配置在服务启动后已变化：${changed.join('；')}；请重启服务以重新核对`);
    }
    let text;
    try {
      text = fs.readFileSync(keyringFile, 'utf8');
    } catch (e) {
      fail(e?.code === 'ENOENT' ? 'TRONLINK_FILE_MISSING' : 'TRONLINK_FILE_UNREADABLE', e?.code === 'ENOENT' ? 'TronLink 密文快照不存在' : 'TronLink 密文快照无法读取');
    }
    const snap = parseTronlinkSnapshotText(text);
    if (snap.owner.hex41 !== owner.hex41) fail('TRONLINK_OWNER_MISMATCH', '密文快照中的 A 与配置不一致');
    if (expectedSourceVersion && snap.ciphertextSha256 !== expectedSourceVersion) {
      log('解锁拒绝［TRONLINK_SOURCE_CHANGED］');
      fail('TRONLINK_SOURCE_CHANGED', '密文快照在服务启动后已变化；请重启服务以重新核对');
    }
    sourceVersion = snap.ciphertextSha256;

    let privateKeyHex;
    try {
      const plain = decryptKeyringWithMasterKey(snap, k);
      try { privateKeyHex = ownerKeyFromKeyring(plain, { ownerHex41: owner.hex41 }); }
      finally { plain.fill(0); }
    } catch (e) {
      if (e?.code === 'DECRYPT_FAILED') {
        log('解锁失败［DECRYPT_FAILED］');
        throw e;
      }
      if (['OWNER_NOT_FOUND', 'OWNER_CONFLICT', 'OWNER_KEY_INVALID', 'OWNER_KEY_MISMATCH', 'KEYRING_STRUCTURE'].includes(e?.code)) {
        log(`解锁失败［${e.code}］`);
        fail(e.code, e.message);
      }
      throw e;
    }

    const provenance = Object.freeze({
      keySource: 'TRONLINK',
      runId,
      unlockId: randomBytes(12).toString('hex'),
      ownerHex41: owner.hex41,
      configVersion: store.currentConfigVersion(),
      sourceVersion: snap.ciphertextSha256,
    });
    let built;
    try {
      built = createLocalWalletSigner({
        privateKeyHex,
        expectedOwner: owner,
        getAccount,
        toAddress,
        ...signerOptions,
        provenance,
      });
    } finally {
      // Wipe the hex string's buffer view when possible (immutable string content remains until GC).
      privateKeyHex = null;
    }

    let ensured;
    let session;
    let deadline;
    try {
      try {
        const account = await getAccount(owner.hex41);
        if (!account?.address) fail('OWNER_INACTIVE', 'A 在 Nile 上尚未激活');
        const live = await built.refreshOwnerPermission();
        if (!live.ok) fail('OWNER_PERMISSION', `A 的 owner 权限不符合本机签名条件：${live.problems.join('；')}`);
      } catch (e) {
        if (e instanceof LocalWalletSetupError) throw e;
        fail('OWNER_CHECK_FAILED', `无法核对 A：${e?.message ?? e}`);
      }
      if (epoch !== startingEpoch || configProbe().length) fail('UNLOCK_CANCELLED', '解锁期间已锁定或配置改变，请重试');
      ensured = store.ensureTronlinkOwnerUser({
        username: TRONLINK_OWNER_USERNAME,
        displayName: 'TronLink Owner',
        ownerHex41: owner.hex41,
      });
      if (!ensured.ok) fail('USER_RECORD_FAILED', `无法准备登录用户（${ensured.reason}）`);
      deadline = nowMs() + unlockTtlMs;
      session = auth.issueSession(ensured.user.userId, { notAfterMs: deadline });
    } catch (e) {
      built.disable('UNLOCK_FAILED');
      if (e?.code) log(`解锁失败［${e.code}］`);
      throw e;
    }
    try {
      store.recordUnlock({
        ...provenance,
        instanceId,
        userId: ensured.user.userId,
        sessionId: session.sessionId,
        expiresAtMs: deadline,
      });
    } catch {
      built.disable('AUDIT_WRITE_FAILED');
      try { store.revokeSession(session.sessionId); } catch { /* sessions of this user are revoked on the next lock / start */ }
      log('解锁失败［AUDIT_WRITE_FAILED］');
      fail('AUDIT_WRITE_FAILED', '解锁审计记录保存失败；钱包保持锁定，未启用签名器');
    }
    masterKey = Buffer.from(k);
    unlockMethod = method;
    signer = built;
    current = Object.freeze({ ...provenance, expiresAtMs: deadline });
    unlockedUserId = ensured.user.userId;
    unlockExpiresAtMs = deadline;
    clearTimer();
    timer = setTimeout(() => { lock({ reason: 'TTL' }); }, unlockTtlMs);
    timer.unref?.();
    watch = setInterval(() => { unlockProblems(); }, watchIntervalMs);
    watch.unref?.();
    log(`解锁成功［${method}］：密文解密通过，目标账户匹配；内存签名器已启用（有期限）`);
    return {
      ...publicStatus(),
      keyringDecrypt: 'PASS',
      passwordDecrypt: method === 'PASSWORD' ? 'PASS' : undefined,
      targetAccount: 'MATCH',
      owner: owner.base58,
      session,
    };
  }

  return {
    runId,
    publicStatus,
    getSigner,
    signProblems,
    unlockProblems,
    unlock,
    unlockWithMasterKey,
    // Internal callback only. The copy is always wiped, even if enrollment or file writing fails.
    withMasterKey: async (work) => {
      if (!getSigner() || !masterKey) fail('WALLET_LOCKED', '请先用密码解锁钱包');
      const copy = Buffer.from(masterKey);
      try { return await work(copy); } finally { copy.fill(0); }
    },
    lock,
    /** Immutable context of the current unlock (null while locked). */
    provenance: () => current,
    /** Wipe secrets on process shutdown, then close this run's record (after the lock, never instead of it). */
    dispose: () => {
      const out = lock({ reason: 'DISPOSE' });
      try { store.endServiceRun(runId); } catch { log('服务进程结束审计写入失败'); }
      return out;
    },
  };
}

export { TRONLINK_UNLOCK_FAILED_MESSAGE };
