// One-time local window that checks the TronLink wallet password against a keyring snapshot that was already read
// (local-wallet-tronlink-source.mjs): http://localhost:<port>/verify, loopback only, one-time token in the URL fragment
// → HttpOnly session + CSRF; Host / Origin checked on every request. The password is posted only to this process,
// decrypts the snapshot in memory and is dropped; nothing is saved, signed or broadcast. Responses say only whether
// the password decrypted the keyring and whether A matched — never a key, mnemonic, keyring or fingerprint. Request
// bodies are never logged; the `log` callback receives reason codes only. Mainnet NOT APPROVED.
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { csrfTokenFor, newOpaqueToken, parseCookieHeader, sessionCookieHeader, tokenHash } from './local-wallet-core.mjs';
import { LocalWalletConfigError } from './local-wallet-config.mjs';
import { LocalWalletSetupError, base58FromHex41, maskAddress } from './local-wallet-keyfile.mjs';
import { json, readBody } from './local-wallet-setup-web.mjs';
import { TRONLINK_KEYRING_FORMAT, TRONLINK_LIMITS, TRONLINK_UNLOCK_FAILED_MESSAGE, verifyTronlinkUnlock } from './local-wallet-tronlink-source.mjs';
// importCommit (optional): after password+A match, the page may POST /verify/import to persist the ciphertext snapshot.

export const TRONLINK_VERIFY_TTL_MS = 10 * 60_000;
export const TRONLINK_VERIFY_MAX_ATTEMPTS = 5;
export const TRONLINK_VERIFY_COOKIE = 'lw_tronlink_verify_session';
export const TRONLINK_VERIFY_CSRF_HEADER = 'x-csrf-token';
const MAX_BODY = 4 * 1024;

const fail = (code, message) => { throw new LocalWalletSetupError(code, message); };

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const TRONLINK_VERIFY_ASSETS = Object.freeze({
  'local-wallet-tronlink-verify-page.mjs': path.join(HERE, 'local-wallet-tronlink-verify-page.mjs'),
});

const PAGE_CSP = "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; img-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const IMPORT_TEXT = {
  import: {
    title: '导入 TronLink 钱包密文',
    warn: '先用密码验证已读取的钱包密文副本并核对目标账户；通过后需你再次确认才会写入密文快照与可信 A 配置。不保存密码、不签名、不广播；导入后服务保持锁定。',
    button: '确认导入',
    done: '已导入密文快照。未保存密码；服务保持锁定；未签名、未广播。',
  },
  replace: {
    title: '重新导入 TronLink 钱包密文（替换现有快照）',
    warn: '用密码验证新读取的钱包密文并核对目标账户；通过后需你再次确认，才会用它替换本实例现有的密文快照（同一 A，旧快照被覆盖）。不保存密码、不签名、不广播。正在运行的服务会检测到变化并锁定，需重启后再解锁。',
    button: '确认替换',
    done: '已替换密文快照。未保存密码；未签名、未广播。正在运行的服务会锁定，请重启后用该密码解锁。',
  },
};

function buildHtml({ profile, ownerMasked, importEnabled, importMode = 'import' }) {
  const text = IMPORT_TEXT[importMode];
  const warn = importEnabled
    ? text.warn
    : '只做本机验证：用密码解开已读取的钱包密文副本，核对目标账户。不保存、不签名、不广播；密码只提交给本机服务，用后即丢弃。';
  const title = importEnabled ? text.title : '验证 TronLink 钱包解锁';
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="referrer" content="no-referrer">
  <title>本机${importEnabled ? '导入' : '验证'} · TronLink</title>
  <style>
    :root { font-family: system-ui, sans-serif; color: #111; background: #fafafa; }
    body { max-width: 36rem; margin: 1.5rem auto; padding: 0 1rem; line-height: 1.45; }
    h1 { font-size: 1.25rem; }
    .note { color: #444; font-size: 0.92rem; }
    .warn { color: #6a4b00; background: #fff8e6; border: 1px solid #e6d5a0; padding: 0.65rem 0.8rem; border-radius: 6px; }
    .err { color: #a00; white-space: pre-wrap; }
    .ok { color: #060; white-space: pre-wrap; }
    .panel { border: 1px solid #ddd; border-radius: 8px; padding: 0.9rem 1rem; margin-top: 1rem; background: #fff; }
    .addr { font-family: ui-monospace, monospace; word-break: break-all; }
    input[type=password] { width: 100%; max-width: 28rem; padding: 0.45rem 0.55rem; box-sizing: border-box; }
    button { margin: 0.45rem 0.4rem 0.2rem 0; padding: 0.45rem 0.85rem; cursor: pointer; }
    button:disabled { opacity: 0.5; cursor: not-allowed; }
    [hidden] { display: none !important; }
  </style>
</head>
<body>
  <h1>${escapeHtml(title)}</h1>
  <p class="warn">${escapeHtml(warn)}</p>
  <p>钱包来源：Chrome ${escapeHtml(profile)}<br>目标账户：<span class="addr">${escapeHtml(ownerMasked)}</span></p>
  <p id="msg" class="note">正在建立本机会话…</p>

  <section id="panel-password" class="panel" hidden>
    <label>请输入该 TronLink 钱包的解锁密码<br><input id="password" type="password" autocomplete="off" spellcheck="false"></label>
    <div>
      <button type="button" id="btn-verify">验证并解锁</button>
      <button type="button" id="btn-cancel">取消</button>
    </div>
  </section>

  <section id="panel-import" class="panel" hidden>
    <p class="ok" id="import-summary"></p>
    <p class="note">确认后将只保存密文快照与可信 A；密码与明文不会写入磁盘；导入后保持锁定。</p>
    <div>
      <button type="button" id="btn-import">${escapeHtml(text.button)}</button>
      <button type="button" id="btn-import-cancel">取消（不保存）</button>
    </div>
  </section>

  <section id="panel-result" class="panel" hidden>
    <p class="ok" id="result"></p>
  </section>

  <script type="module" src="/verify/assets/local-wallet-tronlink-verify-page.mjs"></script>
</body>
</html>`;
}

function onlyFields(body, allowed) {
  for (const k of Object.keys(body ?? {})) {
    if (!allowed.includes(k)) fail('UNEXPECTED_FIELD', `请求含有不接受的字段 ${k.slice(0, 40)}`);
  }
  return body ?? {};
}

/**
 * Start the verify window for an already-loaded snapshot (ciphertext + public metadata only). `log` gets reason codes.
 * When `importCommit` is a function, a successful unlock does not finish the flow: the page must POST /verify/import
 * (user confirmation) to persist the snapshot; until then cancel leaves nothing written.
 */
export async function startTronlinkVerifyWeb({
  snapshot, ownerHex41, profile,
  ttlMs = TRONLINK_VERIFY_TTL_MS,
  maxAttempts = TRONLINK_VERIFY_MAX_ATTEMPTS,
  nowMs = () => Date.now(),
  openBrowser = null,
  log = () => {},
  importCommit = null,
  importMode = 'import',
}) {
  if (snapshot?.format !== TRONLINK_KEYRING_FORMAT) fail('UNSUPPORTED_FORMAT', '不支持的钱包格式');
  if (!Object.hasOwn(IMPORT_TEXT, importMode)) fail('USAGE', '未知的导入方式');
  const importEnabled = typeof importCommit === 'function';
  const ownerBase58 = base58FromHex41(ownerHex41);
  const assets = Object.fromEntries(Object.entries(TRONLINK_VERIFY_ASSETS).map(([name, file]) => [name, fs.readFileSync(file)]));
  const html = buildHtml({ profile, ownerMasked: maskAddress(ownerBase58), importEnabled, importMode });

  const setupToken = newOpaqueToken(24);
  let setupTokenHash = tokenHash(setupToken);
  const expiresAtMs = nowMs() + ttlMs;
  const sessionSecret = newOpaqueToken(32);
  let session = null;
  let attempts = 0;
  let verified = null;
  let completed = null;
  let closed = false;
  let finishResult = null;
  let resolveDone;
  const done = new Promise((resolve) => { resolveDone = resolve; });
  let server;
  let boundPort = 0;
  let boundOrigin = '';

  const shutdown = async (result) => {
    if (closed) return finishResult;
    closed = true;
    session = null;
    await new Promise((resolve) => {
      try { server.close(() => resolve()); } catch { resolve(); }
    });
    finishResult = result ?? { status: 'CLOSED' };
    resolveDone(finishResult);
    return finishResult;
  };

  const requireLocal = (req) => {
    const host = String(req.headers.host || '').toLowerCase();
    if (host !== `localhost:${boundPort}` && host !== `127.0.0.1:${boundPort}`) fail('BAD_HOST', '仅接受本机 Host');
    const origin = req.headers.origin;
    if (origin != null && origin !== '' && origin !== boundOrigin && origin !== `http://127.0.0.1:${boundPort}`) fail('BAD_ORIGIN', 'Origin 不被接受');
  };
  const assertLive = () => {
    if (closed) fail('VERIFY_CLOSED', '验证窗口已关闭');
    if (nowMs() >= expiresAtMs) fail('VERIFY_EXPIRED', '验证期限已到；请重新运行命令');
  };
  const requireSession = (req) => {
    requireLocal(req);
    assertLive();
    if (!session) fail('NO_SESSION', '尚未建立本机会话');
    const raw = parseCookieHeader(req.headers.cookie)[TRONLINK_VERIFY_COOKIE];
    if (!raw || tokenHash(raw) !== tokenHash(session.id)) fail('NO_SESSION', '本机会话无效');
    const csrf = req.headers[TRONLINK_VERIFY_CSRF_HEADER];
    if (!csrf || csrf !== session.csrf) fail('CSRF', 'CSRF 校验失败');
  };

  const unlock = (body) => {
    const { password } = onlyFields(body, ['password']);
    if (typeof password !== 'string' || !password) fail('PASSWORD_FORMAT', '请输入密码');
    const bytes = Buffer.from(password, 'utf8');
    try {
      if (bytes.length > TRONLINK_LIMITS.passwordBytes) fail('PASSWORD_FORMAT', '密码长度不正确');
      attempts += 1;
      return verifyTronlinkUnlock(snapshot, bytes, { ownerHex41 });
    } finally {
      bytes.fill(0);
    }
  };

  server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', 'http://localhost');
      if (req.method === 'GET') {
        requireLocal(req);
        if (url.pathname === '/verify' || url.pathname === '/') {
          res.writeHead(200, {
            'content-type': 'text/html; charset=utf-8',
            'cache-control': 'no-store',
            'x-content-type-options': 'nosniff',
            'content-security-policy': PAGE_CSP,
          });
          res.end(html);
          return;
        }
        const name = url.pathname.startsWith('/verify/assets/') ? url.pathname.slice('/verify/assets/'.length) : null;
        if (name && Object.hasOwn(assets, name)) {
          res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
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
      const raw = await readBody(req, MAX_BODY);
      let body = {};
      if (raw) {
        try { body = JSON.parse(raw); } catch { fail('BAD_JSON', '请求体不是 JSON'); }
      }
      if (!body || typeof body !== 'object' || Array.isArray(body)) fail('BAD_JSON', '请求体必须是 JSON 对象');

      if (url.pathname === '/verify/session') {
        requireLocal(req);
        assertLive();
        const { token } = onlyFields(body, ['token']);
        if (!setupTokenHash) fail('TOKEN_USED', '验证凭证已使用；请重新运行命令');
        if (!token || tokenHash(String(token)) !== setupTokenHash) fail('BAD_TOKEN', '验证凭证无效');
        setupTokenHash = null;
        const id = newOpaqueToken(32);
        session = { id, csrf: csrfTokenFor(id, sessionSecret) };
        json(res, 200, {
          ok: true, csrfToken: session.csrf, expiresAtMs, attemptsLeft: maxAttempts - attempts, completed, importEnabled,
        }, { 'set-cookie': sessionCookieHeader(TRONLINK_VERIFY_COOKIE, id, { maxAgeSec: Math.ceil(ttlMs / 1000) }) });
        return;
      }
      if (url.pathname === '/verify/cancel' || url.pathname === '/verify/shutdown') {
        requireSession(req);
        onlyFields(body, []);
        const result = completed ?? { status: 'CANCELLED' };
        json(res, 200, { ok: true, ...result }, { 'set-cookie': sessionCookieHeader(TRONLINK_VERIFY_COOKIE, '', { clear: true }) });
        await shutdown(result);
        return;
      }
      if (url.pathname === '/verify/import') {
        requireSession(req);
        onlyFields(body, []);
        if (!importEnabled) fail('IMPORT_DISABLED', '本次未启用导入');
        if (completed?.status === 'IMPORTED') {
          json(res, 200, { ok: true, passwordDecrypt: 'PASS', targetAccount: 'MATCH', owner: completed.owner, locked: true, idempotent: true });
          return;
        }
        if (!verified) fail('NOT_VERIFIED', '请先用密码验证并通过目标账户核对');
        let written;
        try {
          written = importCommit();
        } catch (e) {
          const code = typeof e?.code === 'string' ? e.code : 'IMPORT_FAILED';
          log(`导入失败［${code}］`);
          throw e instanceof LocalWalletSetupError || e instanceof Error
            ? e
            : fail('IMPORT_FAILED', '导入失败');
        }
        completed = {
          status: 'IMPORTED',
          mode: importMode,
          owner: verified.owner,
          keyringFile: written?.keyringFile ?? null,
          unchanged: written?.unchanged === true,
          locked: true,
        };
        const message = completed.unchanged
          ? '新读取的密文与现有快照相同，未改动。未保存密码；未签名、未广播。'
          : IMPORT_TEXT[importMode].done;
        log(completed.unchanged ? '密文与现有快照相同，未改动' : importMode === 'replace' ? '已替换密文快照；未保存密码' : '已导入密文快照；未保存密码；服务保持锁定');
        json(res, 200, { ok: true, passwordDecrypt: 'PASS', targetAccount: 'MATCH', owner: verified.owner, locked: true, message });
        return;
      }
      if (url.pathname !== '/verify/unlock') {
        json(res, 404, { code: 'NOT_FOUND', message: '未知路径' });
        return;
      }
      requireSession(req);
      if (completed) {
        json(res, 200, { ok: true, ...completed, idempotent: true });
        return;
      }
      if (verified && importEnabled) {
        json(res, 200, { ok: true, ...verified, canImport: true, idempotent: true });
        return;
      }
      if (attempts >= maxAttempts) fail('TOO_MANY_ATTEMPTS', '尝试次数已用完；请重新运行命令');
      let result;
      try {
        result = unlock(body);
      } catch (e) {
        if (e?.code === 'DECRYPT_FAILED') {
          log(`解锁尝试 ${attempts}/${maxAttempts}：失败［DECRYPT_FAILED］`);
          const left = maxAttempts - attempts;
          json(res, 400, { code: 'DECRYPT_FAILED', message: TRONLINK_UNLOCK_FAILED_MESSAGE, attemptsLeft: left });
          if (left <= 0) await shutdown({ status: 'TOO_MANY_ATTEMPTS' });
          return;
        }
        if (['OWNER_NOT_FOUND', 'OWNER_CONFLICT', 'OWNER_KEY_INVALID', 'OWNER_KEY_MISMATCH', 'KEYRING_STRUCTURE'].includes(e?.code)) {
          log(`解锁尝试 ${attempts}/${maxAttempts}：密码解密通过，目标账户不匹配［${e.code}］`);
          json(res, 400, { code: e.code, message: e.message, passwordDecrypt: 'PASS', targetAccount: 'MISMATCH' });
          await shutdown({ status: e.code });
          return;
        }
        throw e;
      }
      log(`解锁尝试 ${attempts}/${maxAttempts}：密码解密通过，目标账户匹配`);
      if (importEnabled) {
        verified = { passwordDecrypt: 'PASS', targetAccount: 'MATCH', owner: result.owner };
        json(res, 200, { ok: true, ...verified, canImport: true });
        return;
      }
      completed = { status: 'VERIFIED', owner: result.owner };
      json(res, 200, { ok: true, ...result });
    } catch (e) {
      const code = typeof e?.code === 'string' ? e.code : 'ERROR';
      const forbidden = ['BAD_HOST', 'BAD_ORIGIN', 'CSRF', 'NO_SESSION', 'BAD_TOKEN', 'TOKEN_USED'].includes(code);
      const message = (e instanceof LocalWalletSetupError || e instanceof LocalWalletConfigError) ? e.message : '请求处理失败';
      json(res, forbidden ? 403 : 400, { code, message });
      if (code === 'VERIFY_EXPIRED') await shutdown({ status: code }).catch(() => {});
    }
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve());
  });
  boundPort = server.address().port;
  boundOrigin = `http://localhost:${boundPort}`;
  const url = `${boundOrigin}/verify#token=${setupToken}`;
  const expiryTimer = setTimeout(() => { shutdown({ status: 'VERIFY_EXPIRED' }).catch(() => {}); }, ttlMs);
  expiryTimer.unref?.();
  done.finally(() => clearTimeout(expiryTimer));
  if (typeof openBrowser === 'function') {
    try { openBrowser(url); } catch { /* caller can open manually */ }
  }
  return { origin: boundOrigin, port: boundPort, url, token: setupToken, close: () => shutdown({ status: 'CLOSED' }), done };
}
