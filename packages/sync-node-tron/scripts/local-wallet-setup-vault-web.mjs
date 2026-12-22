// One-time local window that creates the encrypted key vault for A at http://localhost:<port>/setup (loopback only), or
// at one configured https origin served to this loopback listener by a local TLS proxy (passkey rpId = that domain).
// The private key is typed into this page only; deriving A, the PRF ceremonies, building the envelope and both unlock
// checks run in the browser (local-wallet-setup-vault-page.mjs). This server receives A's address, WebAuthn responses
// with the extension outputs stripped, the envelope (ciphertext + public metadata) and signatures made with the key the
// browser decrypted — never the private key, PRF output, DEK, KEK or recovery key. Any extra request field is refused.
//
// Order: lease → one-time session → A confirmed (Nile read-only check) → passkey registered (server-verified) → PRF
// assertion verified → envelope received and bound → passkey unlock proof (fresh PRF on the stored prfInput) →
// recovery unlock proof (re-entered key) + backup confirmed → recoverable commit (local-wallet-setup-vault.mjs).
// Nothing is written before the commit; the service stays locked afterwards. Mainnet NOT APPROVED.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import {
  LOCAL_WALLET_RP_NAME,
  csrfTokenFor,
  newChallengeBytes,
  newOpaqueToken,
  parseCookieHeader,
  sessionCookieHeader,
  tokenHash,
} from './local-wallet-core.mjs';
import {
  LocalWalletSetupError,
  VAULT_FILE_NAME,
  VAULT_STAGING_FILE_NAME,
  addressBytes,
  base58FromHex41,
  removeStaleKeyTemps,
} from './local-wallet-keyfile.mjs';
import {
  LEASE_RENEW_MS,
  LEASE_TTL_MS,
  assertNoPendingTransfers,
  assertOwnerBindingAllows,
  readOnlyNileChecks,
} from './local-wallet-setup.mjs';
import { removeStaleEnvTemps } from './local-wallet-config.mjs';
import { SETUP_CSRF_HEADER, SETUP_SESSION_COOKIE, json, readBody } from './local-wallet-setup-web.mjs';
import {
  VAULT_USERNAME_RE,
  assessVaultSetupGate,
  buildVaultStaging,
  commitVaultSetup,
  envelopeSetupProblems,
  envelopeSha256,
  newVaultId,
} from './local-wallet-setup-vault.mjs';
import { LOCAL_WALLET_RP_ID } from './local-wallet-vault-startup.mjs';
import { isHex41 } from './local-wallet-vault-format.mjs';
import { SETUP_PROOF_KINDS, buildSetupProofMessage, recoverSetupProofSigner } from './local-wallet-vault-setup-proof.mjs';

const require = createRequire(import.meta.url);
const { ethers } = require('ethers');
const simpleWebAuthn = require('@simplewebauthn/server');

export const VAULT_SETUP_TTL_MS = 15 * 60_000;
export const VAULT_SETUP_MAX_BODY = 16 * 1024;
const CEREMONY_TTL_MS = 5 * 60_000;

const fail = (code, message) => { throw new LocalWalletSetupError(code, message); };

const HERE = path.dirname(fileURLToPath(import.meta.url));
/** Browser modules served under /setup/assets/<name>; relative imports between them resolve to the same folder. */
export const VAULT_SETUP_ASSETS = Object.freeze({
  'local-wallet-setup-vault-page.mjs': path.join(HERE, 'local-wallet-setup-vault-page.mjs'),
  'local-wallet-vault-browser.mjs': path.join(HERE, 'local-wallet-vault-browser.mjs'),
  'local-wallet-vault-format.mjs': path.join(HERE, 'local-wallet-vault-format.mjs'),
  'local-wallet-prf.mjs': path.join(HERE, 'local-wallet-prf.mjs'),
  'local-wallet-vault-setup-proof.mjs': path.join(HERE, 'local-wallet-vault-setup-proof.mjs'),
  'ethers.min.js': path.join(path.dirname(require.resolve('ethers')), '..', 'dist', 'ethers.min.js'),
});

const PAGE_CSP = "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; img-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

/** Refuse any body field that is not expected (a stray prfOutput / recoveryKey / privateKey is rejected, not ignored). */
function onlyFields(body, allowed) {
  for (const k of Object.keys(body ?? {})) {
    if (k !== 'csrfToken' && !allowed.includes(k)) fail('UNEXPECTED_FIELD', `请求含有不接受的字段 ${k.slice(0, 40)}`);
  }
  return body ?? {};
}

const RESPONSE_FIELDS = ['id', 'rawId', 'type', 'response', 'clientExtensionResults', 'authenticatorAttachment'];
const RESPONSE_INNER_FIELDS = ['clientDataJSON', 'attestationObject', 'transports', 'authenticatorData', 'signature', 'userHandle', 'publicKey', 'publicKeyAlgorithm'];

/** A WebAuthn response as JSON with extension outputs stripped: PRF results must never be posted here. */
export function sanitizedWebAuthnResponse(response) {
  if (!response || typeof response !== 'object' || Array.isArray(response)) fail('BAD_RESPONSE', '缺少通行密钥响应');
  for (const k of Object.keys(response)) if (!RESPONSE_FIELDS.includes(k)) fail('UNEXPECTED_FIELD', `通行密钥响应含有不接受的字段 ${k.slice(0, 40)}`);
  const ext = response.clientExtensionResults;
  if (ext != null && (typeof ext !== 'object' || Array.isArray(ext) || Object.keys(ext).length)) {
    fail('EXTENSION_OUTPUT_REFUSED', '通行密钥扩展结果（包括 PRF）只留在浏览器，不提交给设置服务');
  }
  const inner = response.response;
  if (!inner || typeof inner !== 'object') fail('BAD_RESPONSE', '通行密钥响应不完整');
  for (const k of Object.keys(inner)) if (!RESPONSE_INNER_FIELDS.includes(k)) fail('UNEXPECTED_FIELD', `通行密钥响应含有不接受的字段 ${k.slice(0, 40)}`);
  if (typeof response.id !== 'string' || !response.id || typeof inner.clientDataJSON !== 'string') fail('BAD_RESPONSE', '通行密钥响应不完整');
  return { ...response, clientExtensionResults: {} };
}

function challengeOf(response) {
  try {
    return JSON.parse(Buffer.from(response.response.clientDataJSON, 'base64url').toString('utf8')).challenge ?? null;
  } catch {
    return null;
  }
}

function buildVaultSetupHtml() {
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="referrer" content="no-referrer">
  <title>本机设置 · 创建加密金库</title>
  <style>
    :root { font-family: system-ui, sans-serif; color: #111; background: #fafafa; }
    body { max-width: 38rem; margin: 1.5rem auto; padding: 0 1rem; line-height: 1.45; }
    h1 { font-size: 1.25rem; margin-bottom: 0.35rem; }
    h2 { font-size: 1.05rem; margin-top: 0.25rem; }
    .note { color: #444; font-size: 0.92rem; }
    .warn { color: #6a4b00; background: #fff8e6; border: 1px solid #e6d5a0; padding: 0.65rem 0.8rem; border-radius: 6px; }
    .err { color: #a00; white-space: pre-wrap; }
    .ok { color: #060; white-space: pre-wrap; }
    .panel { border: 1px solid #ddd; border-radius: 8px; padding: 0.9rem 1rem; margin-top: 1rem; background: #fff; }
    label { display: block; margin: 0.55rem 0 0.2rem; }
    input[type=password], input[type=text] { width: 100%; max-width: 30rem; padding: 0.45rem 0.55rem; box-sizing: border-box; }
    button { margin: 0.45rem 0.4rem 0.2rem 0; padding: 0.45rem 0.85rem; cursor: pointer; }
    button:disabled { opacity: 0.5; cursor: not-allowed; }
    .addr, .rk { font-family: ui-monospace, monospace; word-break: break-all; font-size: 0.95rem; }
    .rk { font-size: 1.05rem; background: #f3f3f3; padding: 0.6rem; border-radius: 6px; }
    #phase { font-weight: 600; }
    [hidden] { display: none !important; }
  </style>
</head>
<body>
  <h1>创建加密金库（钱包 A）</h1>
  <p class="warn">私钥只在本页面内使用：由浏览器用通行密钥（PRF）和恢复密钥加密后，本机服务只保存密文。设置完成后服务保持锁定，登录并解锁后才能签名。不会转账、激活账户或广播。</p>
  <p class="note">阶段：<span id="phase">建立会话</span></p>
  <p id="msg" class="note"></p>

  <section id="panel-boot" class="panel"><p class="note">正在建立本机设置会话…</p></section>

  <section id="panel-key" class="panel" hidden>
    <h2>1. 输入 A 的私钥</h2>
    <p class="note">私钥不会发送给设置服务，也不放入地址栏、浏览器存储或日志。</p>
    <label>私钥<input id="key1" type="password" autocomplete="off" spellcheck="false"></label>
    <label>再次输入私钥<input id="key2" type="password" autocomplete="off" spellcheck="false"></label>
    <label>管理员用户名（3–32 位字母、数字、_ 或 -）<input id="username" type="text" autocomplete="off" spellcheck="false" value="admin"></label>
    <button type="button" id="btn-derive">核对地址</button>
    <button type="button" class="btn-cancel">取消</button>
  </section>

  <section id="panel-confirm" class="panel" hidden>
    <h2>2. 确认钱包地址</h2>
    <p class="note">该私钥对应的钱包 A：</p>
    <p class="addr" id="confirm-addr"></p>
    <button type="button" id="btn-owner">确认是这个钱包</button>
    <button type="button" id="btn-back">返回修改</button>
    <button type="button" class="btn-cancel">取消</button>
  </section>

  <section id="panel-passkey" class="panel" hidden>
    <h2>3. 注册通行密钥并启用加密</h2>
    <p class="note">需要支持 PRF 的通行密钥。不支持时会停止，不会改用其它数据代替。</p>
    <button type="button" id="btn-register">注册通行密钥</button>
    <button type="button" id="btn-encrypt" disabled>用通行密钥加密私钥</button>
    <button type="button" class="btn-cancel">取消</button>
  </section>

  <section id="panel-verify" class="panel" hidden>
    <h2>4. 验证解锁</h2>
    <p class="note">再用通行密钥解锁一次刚生成的金库，确认能还原出同一个钱包 A。</p>
    <button type="button" id="btn-verify-passkey">验证通行密钥解锁</button>
    <button type="button" class="btn-cancel">取消</button>
  </section>

  <section id="panel-recovery" class="panel" hidden>
    <h2>5. 离线保存恢复密钥</h2>
    <p class="warn">通行密钥丢失时只能用恢复密钥找回。只显示在本页，请抄写在纸上或离线介质中；不要截图、拍照、存入浏览器或云端。</p>
    <p class="rk" id="recovery-display"></p>
    <label><input id="backup-saved" type="checkbox"> 我已离线保存这串恢复密钥</label>
    <button type="button" id="btn-recovery-next" disabled>下一步：核对恢复密钥</button>
    <button type="button" class="btn-cancel">取消</button>
  </section>

  <section id="panel-recovery-check" class="panel" hidden>
    <h2>6. 核对恢复密钥</h2>
    <p class="note">输入刚才抄下的恢复密钥（可含空格或连字符）。浏览器会用它解锁一次金库。</p>
    <label>恢复密钥<input id="recovery-input" type="password" autocomplete="off" spellcheck="false"></label>
    <button type="button" id="btn-verify-recovery">核对恢复密钥</button>
    <button type="button" id="btn-recovery-show">重新显示恢复密钥</button>
    <button type="button" class="btn-cancel">取消</button>
  </section>

  <section id="panel-commit" class="panel" hidden>
    <h2>7. 保存设置</h2>
    <p class="note">将保存：金库密文、通行密钥公钥与管理员账户、.env 中的金库位置。服务重启后保持锁定。</p>
    <label><input id="backup-confirm" type="checkbox"> 我确认恢复密钥已离线保存，且通行密钥与恢复密钥都已验证可以解锁</label>
    <button type="button" id="btn-commit" disabled>保存设置</button>
    <button type="button" class="btn-cancel">取消</button>
  </section>

  <section id="panel-resume" class="panel" hidden>
    <h2>继续未完成的设置</h2>
    <p class="note">上次已通过全部验证、但保存未完成。继续只会写入已暂存的密文与公开信息，不需要再次输入私钥或恢复密钥。</p>
    <p class="addr" id="resume-addr"></p>
    <button type="button" id="btn-resume">继续保存</button>
    <button type="button" class="btn-cancel">取消</button>
  </section>

  <section id="panel-done" class="panel" hidden>
    <h2>设置完成</h2>
    <p class="ok" id="done-text"></p>
    <p class="note">尚未发送任何链上交易。重新启动业务服务后，本地钱包处于锁定状态。</p>
  </section>

  <script type="module" src="/setup/assets/local-wallet-setup-vault-page.mjs"></script>
</body>
</html>`;
}

/**
 * The single https origin the window answers on when it sits behind a TLS-terminating proxy on this machine
 * (e.g. `tailscale serve`). Its host must be served by rpId, since the passkey is bound to rpId for good.
 */
export function vaultSetupPublicOrigin(value, rpId) {
  let url;
  try { url = new URL(String(value)); } catch { fail('PUBLIC_ORIGIN', '公开地址不是有效的 URL'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    fail('PUBLIC_ORIGIN', '公开地址必须是不带路径的 https://主机名[:端口]');
  }
  if (url.hostname !== rpId && !url.hostname.endsWith(`.${rpId}`)) fail('PUBLIC_ORIGIN', `公开地址的主机名不属于 rpId ${rpId}`);
  return url.origin;
}

/**
 * Start the vault setup window, listening on 127.0.0.1 only: http://localhost:<port> by default, or exactly one
 * `publicOrigin` (https, reached through a local TLS proxy) whose Host and Origin are then the only ones accepted.
 * `webauthn` is injectable for tests (soft authenticator); production uses @simplewebauthn/server.
 */
export async function startSetupVaultWeb({
  envFile, repoRoot, dbFile, progressFile, keyDir, chain, expectedChainId, acl, openStores,
  holder = `setup-vault:${process.pid}:${randomBytes(4).toString('hex')}`,
  pid = process.pid,
  ttlMs = VAULT_SETUP_TTL_MS,
  openBrowser = null,
  nowMs = () => Date.now(),
  rpId = LOCAL_WALLET_RP_ID,
  rpName = LOCAL_WALLET_RP_NAME,
  webauthn = simpleWebAuthn,
  publicOrigin = null,
  port = 0,
}) {
  const fixedOrigin = publicOrigin == null ? null : vaultSetupPublicOrigin(publicOrigin, rpId);
  const fixedHost = fixedOrigin ? new URL(fixedOrigin).host : null;
  if (!Number.isInteger(port) || port < 0 || port > 65535) fail('PORT', '端口必须是 0–65535 的整数');
  removeStaleEnvTemps(envFile);
  removeStaleKeyTemps(keyDir, VAULT_FILE_NAME);
  removeStaleKeyTemps(keyDir, VAULT_STAGING_FILE_NAME);

  const readEnv = () => (fs.existsSync(envFile) ? fs.readFileSync(envFile, 'utf8') : '');
  const gateNow = () => assessVaultSetupGate({ envText: readEnv(), keyDir, dbFile, progressFile, rpId });
  const gate = gateNow();
  if (gate.mode === 'ALREADY_CONFIGURED') fail('ALREADY_CONFIGURED', gate.message);
  if (gate.mode === 'BLOCKED') fail(gate.code, gate.message);
  const assets = Object.fromEntries(Object.entries(VAULT_SETUP_ASSETS).map(([name, file]) => [name, fs.readFileSync(file)]));

  const stores = openStores(dbFile);
  const lw = stores.lw;
  try {
    assertNoPendingTransfers(lw);
  } catch (e) {
    stores.close();
    throw e;
  }
  const lease = lw.acquireLease({ holder, purpose: 'SETUP', pid, ttlMs: LEASE_TTL_MS.SETUP });
  if (!lease.ok) {
    stores.close();
    fail('LEASE_HELD', `签名身份正被 ${lease.lease.purpose}（PID ${lease.lease.pid ?? '—'}）占用；请先停止或暂停对应服务，再运行 setup-vault（不会自动终止未知进程）`);
  }

  const resume = gate.mode === 'RESUME' ? gate.staging : null;
  const setupToken = newOpaqueToken(24);
  const setupTokenHash = tokenHash(setupToken);
  const expiresAtMs = nowMs() + ttlMs;
  const sessionSecret = newOpaqueToken(32);
  /** @type {{ id: string, csrf: string, expiresAtMs: number } | null} */
  let session = null;
  let flow = null;
  let completed = null;
  let leaseLost = false;
  let closed = false;
  let finishResult = null;
  let resolveDone;
  const done = new Promise((resolve) => { resolveDone = resolve; });

  const newFlow = () => ({
    setupSessionId: newOpaqueToken(16),
    owner: null, username: null, vaultId: null,
    ceremonies: new Map(), credential: null, prfCreateVerified: false,
    envelope: null, envelopeSha256: null,
    proofs: { passkey: null, recovery: null },
  });
  const resetFrom = (step) => {
    if (!flow) return;
    const order = ['owner', 'credential', 'prf', 'envelope', 'proofs'];
    const i = order.indexOf(step);
    if (i <= 0) { flow.owner = null; flow.username = null; flow.vaultId = null; }
    if (i <= 1) { flow.credential = null; flow.ceremonies.clear(); }
    if (i <= 2) flow.prfCreateVerified = false;
    if (i <= 3) { flow.envelope = null; flow.envelopeSha256 = null; }
    flow.proofs = { passkey: null, recovery: null };
  };

  const renewTimer = setInterval(() => {
    try {
      if (!lw.renewLease({ holder, ttlMs: LEASE_TTL_MS.SETUP }).ok) leaseLost = true;
    } catch { leaseLost = true; }
  }, LEASE_RENEW_MS.SETUP);
  renewTimer.unref?.();

  const assertLive = () => {
    if (closed) fail('SETUP_CLOSED', '设置窗口已关闭');
    if (nowMs() >= expiresAtMs) fail('SETUP_EXPIRED', '设置期限已到；请重新运行 setup-vault');
    if (leaseLost || !lw.leaseHeldBy(holder)) fail('LEASE_LOST', 'setup-vault 已失去身份租约；未继续写入');
    assertNoPendingTransfers(lw);
  };

  let server;
  const shutdown = async (result) => {
    if (closed) return finishResult;
    closed = true;
    flow = null;
    session = null;
    clearInterval(renewTimer);
    try { lw.releaseLease(holder); } catch { /* ttl */ }
    try { stores.close(); } catch { /* closed */ }
    await new Promise((resolve) => {
      try { server.close(() => resolve()); } catch { resolve(); }
    });
    finishResult = result ?? { status: 'CLOSED' };
    resolveDone(finishResult);
    return finishResult;
  };

  let boundOrigin = '';
  let boundPort = 0;
  const requireLocal = (req) => {
    const host = String(req.headers.host || '').toLowerCase();
    const origin = req.headers.origin;
    if (fixedOrigin) {
      if (host !== fixedHost) fail('BAD_HOST', '仅接受配置的公开主机名');
      if (origin != null && origin !== '' && origin !== fixedOrigin) fail('BAD_ORIGIN', 'Origin 不被接受');
      return;
    }
    if (host !== `localhost:${boundPort}` && host !== `127.0.0.1:${boundPort}`) fail('BAD_HOST', '仅接受本机 Host');
    if (origin != null && origin !== '' && origin !== boundOrigin && origin !== `http://127.0.0.1:${boundPort}`) {
      fail('BAD_ORIGIN', 'Origin 不被接受');
    }
  };
  const requireSession = (req, body) => {
    requireLocal(req);
    if (!session) fail('NO_SESSION', '尚未建立设置会话');
    if (nowMs() >= session.expiresAtMs || nowMs() >= expiresAtMs) fail('SETUP_EXPIRED', '设置会话已过期');
    const raw = parseCookieHeader(req.headers.cookie)[SETUP_SESSION_COOKIE];
    if (!raw || tokenHash(raw) !== tokenHash(session.id)) fail('NO_SESSION', '设置会话无效');
    const csrf = req.headers[SETUP_CSRF_HEADER] ?? body?.csrfToken;
    if (!csrf || csrf !== session.csrf) fail('CSRF', 'CSRF 校验失败');
  };
  const requireFlow = (needs) => {
    if (resume) fail('RESUME_MODE', '当前是续跑模式；只能继续保存已暂存的设置');
    if (!flow) fail('NO_SESSION', '尚未建立设置会话');
    if (needs.includes('owner') && !flow.owner) fail('STEP_ORDER', '请先确认钱包地址');
    if (needs.includes('credential') && !flow.credential) fail('STEP_ORDER', '请先注册通行密钥');
    if (needs.includes('prf') && !flow.prfCreateVerified) fail('STEP_ORDER', '请先用通行密钥完成加密验证');
    if (needs.includes('envelope') && !flow.envelope) fail('STEP_ORDER', '浏览器尚未提交金库信封');
    return flow;
  };

  const newCeremony = (purpose, challenge) => {
    flow.ceremonies.set(purpose, { challenge, expiresAtMs: nowMs() + CEREMONY_TTL_MS });
  };
  const takeCeremony = (purpose, response) => {
    const pending = flow.ceremonies.get(purpose);
    flow.ceremonies.delete(purpose);
    if (!pending) fail('CHALLENGE_MISSING', '没有待完成的通行密钥操作；请重新开始这一步');
    if (nowMs() >= pending.expiresAtMs) fail('CHALLENGE_EXPIRED', '通行密钥操作已过期；请重新开始这一步');
    if (challengeOf(response) !== pending.challenge) fail('CHALLENGE_MISMATCH', '通行密钥响应与本次请求不一致');
    return pending.challenge;
  };
  const authenticationOptions = async (purpose) => {
    const options = await webauthn.generateAuthenticationOptions({
      rpID: rpId,
      challenge: newChallengeBytes(32),
      userVerification: 'required',
      allowCredentials: [{ id: flow.credential.credentialId, transports: flow.credential.transports }],
    });
    newCeremony(purpose, options.challenge);
    return options;
  };
  /** Verify an assertion by the credential registered in this window, against its registered public key. */
  const verifyAssertion = async (purpose, rawResponse) => {
    const response = sanitizedWebAuthnResponse(rawResponse);
    const expectedChallenge = takeCeremony(purpose, response);
    if (response.id !== flow.credential.credentialId) fail('WRONG_CREDENTIAL', '使用的不是本次注册的通行密钥');
    const verified = await webauthn.verifyAuthenticationResponse({
      response,
      expectedChallenge,
      expectedOrigin: boundOrigin,
      expectedRPID: rpId,
      requireUserVerification: true,
      credential: {
        id: flow.credential.credentialId,
        publicKey: new Uint8Array(flow.credential.publicKey),
        counter: flow.credential.counter,
        transports: flow.credential.transports,
      },
    }).catch(() => ({ verified: false }));
    if (!verified.verified) fail('WEBAUTHN_FAILED', '通行密钥验证未通过');
    flow.credential.counter = Number(verified.authenticationInfo?.newCounter ?? flow.credential.counter);
  };

  const proofMessage = (kind, expiresAtMs) => buildSetupProofMessage({
    kind,
    setupSession: flow.setupSessionId,
    origin: boundOrigin,
    ownerBase58: flow.owner.base58,
    vaultId: flow.vaultId,
    credentialId: flow.credential.credentialId,
    envelopeSha256: flow.envelopeSha256,
    nonce: newOpaqueToken(24),
    expiresAtMs,
  });

  const html = buildVaultSetupHtml();

  const routes = {
    async '/setup/vault/owner'(body) {
      const f = requireFlow([]);
      const { ownerHex41, username } = onlyFields(body, ['ownerHex41', 'username']);
      if (typeof ownerHex41 !== 'string' || !isHex41(ownerHex41) || ownerHex41 !== ownerHex41.toLowerCase()) fail('ADDRESS_FORMAT', 'A 的地址格式不正确');
      if (!VAULT_USERNAME_RE.test(String(username ?? ''))) fail('USERNAME_FORMAT', '用户名须为 3–32 位字母、数字、_ 或 -');
      resetFrom('owner');
      assertLive();
      const live = gateNow();
      if (live.mode !== 'FRESH') fail(live.code ?? live.mode, live.message ?? '设置状态已变化；请重新运行 setup-vault');
      if (live.cfg.owner && addressBytes(live.cfg.owner).toString('hex') !== ownerHex41) {
        fail('OWNER_CONFIG_MISMATCH', '.env 已配置的 A 与该私钥推导的地址不一致；不会覆盖');
      }
      assertOwnerBindingAllows(lw.getOwnerBinding(), ownerHex41);
      await readOnlyNileChecks(chain, ownerHex41, expectedChainId);
      f.owner = { hex41: ownerHex41, base58: base58FromHex41(ownerHex41) };
      f.username = username;
      f.vaultId = newVaultId();
      return { ownerBase58: f.owner.base58, vaultId: f.vaultId, rpId };
    },

    async '/setup/vault/register/options'(body) {
      const f = requireFlow(['owner']);
      onlyFields(body, []);
      assertLive();
      resetFrom('credential');
      const options = await webauthn.generateRegistrationOptions({
        rpName,
        rpID: rpId,
        userName: f.username,
        userDisplayName: f.username,
        userID: new Uint8Array(randomBytes(16)),
        challenge: newChallengeBytes(32),
        attestationType: 'none',
        excludeCredentials: [],
        authenticatorSelection: { residentKey: 'preferred', userVerification: 'required' },
        supportedAlgorithmIDs: [-7],
        extensions: { prf: {} },
      });
      newCeremony('REGISTER', options.challenge);
      return { options };
    },

    async '/setup/vault/register/verify'(body) {
      const f = requireFlow(['owner']);
      const response = sanitizedWebAuthnResponse(onlyFields(body, ['response']).response);
      const expectedChallenge = takeCeremony('REGISTER', response);
      const verified = await webauthn.verifyRegistrationResponse({
        response,
        expectedChallenge,
        expectedOrigin: boundOrigin,
        expectedRPID: rpId,
        requireUserVerification: true,
      }).catch(() => ({ verified: false }));
      if (!verified.verified || !verified.registrationInfo) fail('WEBAUTHN_FAILED', '通行密钥注册验证未通过');
      const info = verified.registrationInfo;
      f.credential = {
        credentialId: info.credential.id,
        publicKey: Buffer.from(info.credential.publicKey),
        counter: Number(info.credential.counter ?? 0),
        transports: response.response.transports ?? info.credential.transports ?? [],
        deviceType: info.credentialDeviceType ?? null,
        backedUp: !!info.credentialBackedUp,
      };
      return { credentialId: f.credential.credentialId };
    },

    async '/setup/vault/assert/options'(body) {
      requireFlow(['owner', 'credential']);
      const { purpose } = onlyFields(body, ['purpose']);
      if (purpose !== 'PRF_CREATE') fail('BAD_PURPOSE', '未知的验证用途');
      assertLive();
      resetFrom('prf');
      return { options: await authenticationOptions('PRF_CREATE') };
    },

    async '/setup/vault/assert/verify'(body) {
      const f = requireFlow(['owner', 'credential']);
      const { purpose, response } = onlyFields(body, ['purpose', 'response']);
      if (purpose !== 'PRF_CREATE') fail('BAD_PURPOSE', '未知的验证用途');
      await verifyAssertion('PRF_CREATE', response);
      f.prfCreateVerified = true;
      return { ok: true };
    },

    async '/setup/vault/envelope'(body) {
      const f = requireFlow(['owner', 'credential', 'prf']);
      const { envelope } = onlyFields(body, ['envelope']);
      resetFrom('envelope');
      const problems = envelopeSetupProblems(envelope, {
        vaultId: f.vaultId, rpId, credentialId: f.credential.credentialId, ownerHex41: f.owner.hex41,
      });
      if (problems.length) fail('ENVELOPE_REJECTED', `金库信封不被接受：${problems.join('；')}`);
      f.envelope = envelope;
      f.envelopeSha256 = envelopeSha256(envelope);
      return { envelopeSha256: f.envelopeSha256 };
    },

    async '/setup/vault/proof/options'(body) {
      const f = requireFlow(['owner', 'credential', 'prf', 'envelope']);
      const { kind } = onlyFields(body, ['kind']);
      if (!SETUP_PROOF_KINDS.includes(kind)) fail('BAD_PURPOSE', '未知的验证类型');
      assertLive();
      const proofExpiresAtMs = nowMs() + CEREMONY_TTL_MS;
      const message = proofMessage(kind, proofExpiresAtMs);
      f.proofs[kind] = { message, done: false, expiresAtMs: proofExpiresAtMs };
      return kind === 'passkey' ? { message, options: await authenticationOptions('PROOF_PASSKEY') } : { message };
    },

    async '/setup/vault/proof/verify'(body) {
      const f = requireFlow(['owner', 'credential', 'prf', 'envelope']);
      const { kind, signature, response } = onlyFields(body, ['kind', 'signature', 'response']);
      if (!SETUP_PROOF_KINDS.includes(kind)) fail('BAD_PURPOSE', '未知的验证类型');
      const pending = f.proofs[kind];
      if (!pending || pending.done) fail('CHALLENGE_MISSING', '没有待完成的解锁验证；请重新开始这一步');
      f.proofs[kind] = null;
      if (nowMs() >= pending.expiresAtMs) fail('CHALLENGE_EXPIRED', '解锁验证已过期；请重新开始这一步');
      if (kind === 'passkey') await verifyAssertion('PROOF_PASSKEY', response);
      else if (response !== undefined) fail('UNEXPECTED_FIELD', '恢复密钥验证不接受通行密钥响应');
      if (recoverSetupProofSigner(ethers, pending.message, signature) !== f.owner.hex41) {
        fail('PROOF_FAILED', kind === 'passkey' ? '通行密钥解锁结果不是钱包 A 的私钥' : '恢复密钥解锁结果不是钱包 A 的私钥');
      }
      f.proofs[kind] = { done: true };
      return { ok: true, kind };
    },

    async '/setup/vault/commit'(body) {
      const f = requireFlow(['owner', 'credential', 'prf', 'envelope']);
      const { backupConfirmed } = onlyFields(body, ['backupConfirmed']);
      if (!f.proofs.passkey?.done) fail('STEP_ORDER', '请先完成通行密钥解锁验证');
      if (!f.proofs.recovery?.done) fail('STEP_ORDER', '请先核对恢复密钥');
      if (backupConfirmed !== true) fail('BACKUP_NOT_CONFIRMED', '未确认恢复密钥已离线保存；不启用金库配置');
      assertLive();
      const live = gateNow();
      if (live.mode !== 'FRESH') fail(live.code ?? live.mode, live.message ?? '设置状态已变化；请重新运行 setup-vault');
      assertOwnerBindingAllows(lw.getOwnerBinding(), f.owner.hex41);
      const staging = buildVaultStaging({
        ownerHex41: f.owner.hex41, username: f.username, vaultId: f.vaultId, rpId, keyDir, credential: f.credential, envelope: f.envelope,
      });
      const saved = commitVaultSetup({ staging, envFile, keyDir, repoRoot, acl, progressFile, lw, assertReady: assertLive, rpId });
      flow = null;
      completed = { status: 'CREATED', owner: saved.owner, locked: true };
      return completed;
    },

    async '/setup/vault/resume'(body) {
      onlyFields(body, []);
      if (!resume) fail('NOT_RESUME', '没有未完成的金库设置');
      assertLive();
      const live = gateNow();
      if (live.mode !== 'RESUME' || live.staging.envelopeSha256 !== resume.envelopeSha256) {
        fail(live.code ?? 'STATE_CHANGED', live.message ?? '设置状态已变化；请重新运行 setup-vault');
      }
      const { publicKeyBytes, ...credential } = live.staging.credential;
      const saved = commitVaultSetup({
        staging: { ...live.staging, credential }, envFile, keyDir, repoRoot, acl, progressFile, lw, assertReady: assertLive, rpId,
      });
      completed = { status: 'RESUMED', owner: saved.owner, locked: true };
      return completed;
    },
  };

  server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', 'http://localhost');
      if (req.method === 'GET') {
        requireLocal(req);
        if (url.pathname === '/setup' || url.pathname === '/') {
          res.writeHead(200, {
            'content-type': 'text/html; charset=utf-8',
            'cache-control': 'no-store',
            'x-content-type-options': 'nosniff',
            'content-security-policy': PAGE_CSP,
          });
          res.end(html);
          return;
        }
        const name = url.pathname.startsWith('/setup/assets/') ? url.pathname.slice('/setup/assets/'.length) : null;
        if (name && Object.hasOwn(assets, name)) {
          res.writeHead(200, {
            'content-type': 'text/javascript; charset=utf-8',
            'cache-control': 'no-store',
            'x-content-type-options': 'nosniff',
          });
          res.end(assets[name]);
          return;
        }
        json(res, 404, { code: 'NOT_FOUND', message: '未知路径' });
        return;
      }
      if (req.method !== 'POST') {
        json(res, 405, { code: 'METHOD', message: '仅支持 GET 与 POST 接口' });
        return;
      }

      const raw = await readBody(req, VAULT_SETUP_MAX_BODY);
      let body = {};
      if (raw) {
        try { body = JSON.parse(raw); } catch { fail('BAD_JSON', '请求体不是 JSON'); }
      }
      if (!body || typeof body !== 'object' || Array.isArray(body)) fail('BAD_JSON', '请求体必须是 JSON 对象');

      if (url.pathname === '/setup/session') {
        requireLocal(req);
        assertLive();
        const { token } = onlyFields(body, ['token']);
        if (!token || tokenHash(String(token)) !== setupTokenHash) fail('BAD_TOKEN', '设置凭证无效');
        const id = newOpaqueToken(32);
        session = { id, csrf: csrfTokenFor(id, sessionSecret), expiresAtMs: Math.min(expiresAtMs, nowMs() + ttlMs) };
        flow = resume ? null : newFlow();
        json(res, 200, {
          ok: true,
          csrfToken: session.csrf,
          expiresAtMs: session.expiresAtMs,
          mode: resume ? 'RESUME' : 'FRESH',
          rpId,
          resume: resume ? { ownerBase58: resume.owner.base58, username: resume.username, vaultId: resume.vaultId } : null,
          completed,
        }, { 'set-cookie': sessionCookieHeader(SETUP_SESSION_COOKIE, id, { maxAgeSec: Math.ceil(ttlMs / 1000) }) });
        return;
      }

      if (url.pathname === '/setup/cancel' || url.pathname === '/setup/shutdown') {
        requireSession(req, body);
        onlyFields(body, []);
        const status = url.pathname === '/setup/shutdown' ? (completed?.status ?? 'DONE') : (completed?.status ?? 'CANCELLED');
        const result = { status, owner: completed?.owner ?? null };
        json(res, 200, { ok: true, ...result }, { 'set-cookie': sessionCookieHeader(SETUP_SESSION_COOKIE, '', { clear: true }) });
        await shutdown(result);
        return;
      }

      const handler = Object.hasOwn(routes, url.pathname) ? routes[url.pathname] : null;
      if (!handler) {
        json(res, 404, { code: 'NOT_FOUND', message: '未知路径' });
        return;
      }
      requireSession(req, body);
      if (completed) {
        json(res, 200, { ok: true, ...completed, idempotent: true });
        return;
      }
      const out = await handler(body);
      json(res, 200, { ok: true, ...out });
    } catch (e) {
      const code = e instanceof LocalWalletSetupError || typeof e?.code === 'string' ? e.code : 'ERROR';
      const forbidden = ['BAD_HOST', 'BAD_ORIGIN', 'CSRF', 'NO_SESSION', 'BAD_TOKEN'].includes(code);
      json(res, forbidden ? 403 : 400, { code, message: e?.message ?? String(e) });
      if (['LEASE_LOST', 'SETUP_EXPIRED', 'PENDING_TASKS'].includes(code)) await shutdown({ status: code }).catch(() => {});
    }
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => resolve());
  });
  boundPort = server.address().port;
  boundOrigin = fixedOrigin ?? `http://localhost:${boundPort}`;
  const url = `${boundOrigin}/setup#token=${setupToken}`;

  const expiryTimer = setTimeout(() => { shutdown({ status: 'SETUP_EXPIRED' }).catch(() => {}); }, ttlMs);
  expiryTimer.unref?.();
  done.finally(() => clearTimeout(expiryTimer));

  if (typeof openBrowser === 'function') {
    try { openBrowser(url); } catch { /* caller can open manually */ }
  }
  return { origin: boundOrigin, port: boundPort, url, token: setupToken, mode: gate.mode, close: () => shutdown({ status: 'CLOSED' }), done };
}
