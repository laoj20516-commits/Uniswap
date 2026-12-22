// One-time local setup window at http://localhost:<port>/setup (listens on loopback 127.0.0.1 only, never the LAN).
// The page may accept A's private key once;
// daily /local-wallet routes and the business 8792 service never accept a private key. Mainnet NOT APPROVED.
import http from 'node:http';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  csrfTokenFor,
  newOpaqueToken,
  parseCookieHeader,
  sessionCookieHeader,
  tokenHash,
} from './local-wallet-core.mjs';
import {
  LocalWalletSetupError,
  base58FromHex41,
  deriveOwnerHex41,
  normalizePrivateKeyInput,
  pathSafetyProblems,
  removeStaleKeyTemps,
} from './local-wallet-keyfile.mjs';
import { loadOwnerPrivateKeyHex } from './local-wallet-signer.mjs';
import {
  LEASE_RENEW_MS,
  LEASE_TTL_MS,
  assertNoPendingTransfers,
  assertOwnerBindingAllows,
  assessSetupImportGate,
  persistImportedOwner,
  readOnlyNileChecks,
  validateKeyPairInputs,
} from './local-wallet-setup.mjs';
import { removeStaleEnvTemps } from './local-wallet-config.mjs';

export const SETUP_WEB_TTL_MS = 10 * 60_000;
export const SETUP_SESSION_COOKIE = 'lw_setup_session';
export const SETUP_CSRF_HEADER = 'x-csrf-token';
export const SETUP_MAX_BODY = 8 * 1024;
export const SETUP_IMPORT_TTL_MS = 5 * 60_000;

const fail = (code, message) => { throw new LocalWalletSetupError(code, message); };

function buildSetupHtml() {
  const csrfHeader = SETUP_CSRF_HEADER;
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="referrer" content="no-referrer">
  <title>本机设置 · 导入钱包 A</title>
  <style>
    :root { font-family: system-ui, sans-serif; color: #111; background: #fafafa; }
    body { max-width: 36rem; margin: 1.5rem auto; padding: 0 1rem; line-height: 1.45; }
    h1 { font-size: 1.25rem; margin-bottom: 0.35rem; }
    h2 { font-size: 1.05rem; margin-top: 1.25rem; }
    .note { color: #444; font-size: 0.92rem; }
    .warn { color: #6a4b00; background: #fff8e6; border: 1px solid #e6d5a0; padding: 0.65rem 0.8rem; border-radius: 6px; }
    .err { color: #a00; white-space: pre-wrap; }
    .ok { color: #060; white-space: pre-wrap; }
    .panel { border: 1px solid #ddd; border-radius: 8px; padding: 0.9rem 1rem; margin-top: 1rem; background: #fff; }
    label { display: block; margin: 0.55rem 0 0.2rem; }
    input[type=password] { width: 100%; max-width: 28rem; padding: 0.45rem 0.55rem; box-sizing: border-box; }
    button { margin: 0.45rem 0.4rem 0.2rem 0; padding: 0.45rem 0.85rem; cursor: pointer; }
    button:disabled { opacity: 0.5; cursor: not-allowed; }
    .addr { font-family: ui-monospace, monospace; word-break: break-all; font-size: 0.95rem; }
    #phase { font-weight: 600; }
    [hidden] { display: none !important; }
  </style>
</head>
<body>
  <h1>导入已有钱包 A</h1>
  <p class="warn">私钥将保存到本机服务使用的密钥文件。以后本机服务可使用该私钥签署转账。不会自动转账、激活账户或广播。</p>
  <p class="note">阶段：<span id="phase">等待导入</span></p>
  <p id="msg" class="note"></p>

  <section id="panel-boot" class="panel">
    <p class="note">正在建立本机设置会话…</p>
  </section>

  <section id="panel-import" class="panel" hidden>
    <h2>输入私钥</h2>
    <p class="note">仅此一次性本机页面可导入；日常转账页面不接收私钥。不放入地址栏、浏览器存储或错误日志。</p>
    <label>私钥<input id="key1" type="password" autocomplete="off" spellcheck="false"></label>
    <label>再次输入私钥<input id="key2" type="password" autocomplete="off" spellcheck="false"></label>
    <button type="button" id="btn-validate">继续核对地址</button>
  </section>

  <section id="panel-resume" class="panel" hidden>
    <h2>配置待续跑</h2>
    <p class="note">发现已保存的密钥文件（上次未完成配置）。不会要求再次输入私钥，也不会覆盖该文件。</p>
    <p class="note">该私钥对应的钱包 A：</p>
    <p class="addr" id="resume-addr"></p>
    <p>这是你要导入的钱包吗？</p>
    <button type="button" id="btn-resume-confirm">确认导入</button>
    <button type="button" id="btn-cancel-resume">取消</button>
  </section>

  <section id="panel-confirm" class="panel" hidden>
    <h2>地址待确认</h2>
    <p class="note">该私钥对应的钱包 A：</p>
    <p class="addr" id="confirm-addr"></p>
    <p>这是你要导入的钱包吗？</p>
    <button type="button" id="btn-confirm">确认导入</button>
    <button type="button" id="btn-back">返回修改</button>
    <button type="button" id="btn-cancel">取消</button>
  </section>

  <section id="panel-done" class="panel" hidden>
    <h2>设置完成</h2>
    <p class="ok" id="done-text"></p>
    <p class="note">钱包 A 已配置。尚未发送任何链上交易。请重新启动业务服务，再用用户初始化凭证在 /local-wallet 注册管理员通行密钥。</p>
  </section>

  <script>
(function () {
  const CSRF_HEADER = ${JSON.stringify(csrfHeader)};
  const $ = (id) => document.getElementById(id);
  const setPhase = (t) => { $('phase').textContent = t; };
  const setMsg = (t, cls) => { const el = $('msg'); el.textContent = t || ''; el.className = cls || 'note'; };
  const clearKeys = () => { $('key1').value = ''; $('key2').value = ''; };
  let csrf = '';
  let importId = '';
  let closing = false;

  const show = (id) => {
    for (const p of ['panel-boot','panel-import','panel-resume','panel-confirm','panel-done']) $(p).hidden = p !== id;
  };

  async function api(path, body) {
    const headers = { 'content-type': 'application/json' };
    headers[CSRF_HEADER] = csrf;
    const r = await fetch(path, { method: 'POST', credentials: 'same-origin', headers, body: JSON.stringify(body || {}) });
    const text = await r.text();
    let data = {};
    try { data = text ? JSON.parse(text) : {}; } catch { data = { error: text || r.statusText }; }
    if (!r.ok) {
      const err = new Error(data.message || data.error || ('HTTP ' + r.status));
      err.code = data.code || ('HTTP_' + r.status);
      err.data = data;
      throw err;
    }
    return data;
  }

  function takeTokenFromHash() {
    const raw = String(location.hash || '').replace(/^#/, '');
    const params = new URLSearchParams(raw);
    const token = params.get('token') || '';
    history.replaceState(null, '', location.pathname + location.search);
    return token;
  }

  async function boot() {
    try {
      const token = takeTokenFromHash();
      if (!token) throw Object.assign(new Error('地址里没有一次性设置凭证（直接打开 /setup 或刷新页面都会这样）。请复制终端里包含 #token= 的完整链接重新打开；有效期内可重复使用'), { code: 'NO_TOKEN' });
      const data = await api('/setup/session', { token });
      csrf = data.csrfToken;
      setMsg('');
      if (data.mode === 'RESUME') {
        setPhase('配置待续跑');
        $('resume-addr').textContent = data.ownerBase58;
        show('panel-resume');
      } else {
        setPhase('等待导入');
        show('panel-import');
      }
    } catch (e) {
      setPhase('已取消／已过期');
      setMsg((e.code ? '[' + e.code + '] ' : '') + (e.message || String(e)), 'err');
      show('panel-boot');
    }
  }

  $('btn-validate').onclick = async () => {
    setMsg('');
    setPhase('地址待确认');
    try {
      const data = await api('/setup/import/validate', { first: $('key1').value, second: $('key2').value });
      clearKeys();
      importId = data.importId;
      $('confirm-addr').textContent = data.ownerBase58;
      show('panel-confirm');
    } catch (e) {
      clearKeys();
      importId = '';
      setPhase('等待导入');
      setMsg((e.code ? '[' + e.code + '] ' : '') + (e.message || String(e)), 'err');
    }
  };

  const confirmImport = async (id) => {
    setMsg('');
    setPhase('核对链上账户');
    try {
      const data = await api('/setup/import/confirm', { importId: id });
      importId = '';
      clearKeys();
      setPhase('设置完成');
      $('done-text').textContent = '已导入 ' + data.owner + '（' + data.status + '）。密钥与配置已保存。';
      show('panel-done');
      closing = true;
      setTimeout(() => api('/setup/shutdown', {}).catch(() => {}), 800);
    } catch (e) {
      setPhase(e.code === 'ENV_WRITE_FAILED_KEY_SAVED' ? '配置待续跑' : '地址待确认');
      setMsg((e.code ? '[' + e.code + '] ' : '') + (e.message || String(e)), 'err');
    }
  };

  $('btn-confirm').onclick = () => confirmImport(importId);
  $('btn-resume-confirm').onclick = () => confirmImport('resume');
  $('btn-back').onclick = () => {
    importId = '';
    clearKeys();
    setPhase('等待导入');
    setMsg('已返回；请重新输入私钥。', 'note');
    show('panel-import');
    api('/setup/import/invalidate', {}).catch(() => {});
  };
  const cancel = async () => {
    clearKeys();
    importId = '';
    setPhase('已取消／已过期');
    setMsg('已取消。未确认前不会查询节点；未保存前不会创建密钥文件或修改 .env。', 'note');
    show('panel-boot');
    try { await api('/setup/cancel', {}); } catch { /* closing */ }
  };
  $('btn-cancel').onclick = cancel;
  $('btn-cancel-resume').onclick = cancel;

  boot();
})();
  </script>
</body>
</html>`;
}

export function json(res, status, body, extraHeaders = {}) {
  const text = JSON.stringify(body);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    ...extraHeaders,
  });
  res.end(text);
}

export function readBody(req, limit = SETUP_MAX_BODY) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let settled = false;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) {
        if (!settled) {
          settled = true;
          reject(new LocalWalletSetupError('BODY_TOO_LARGE', '请求体过大'));
        }
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      if (!settled) {
        settled = true;
        resolve(Buffer.concat(chunks).toString('utf8'));
      }
    });
    req.on('error', (e) => {
      if (!settled) {
        settled = true;
        reject(e);
      }
    });
  });
}

/**
 * Start the one-time setup window, served as http://localhost:<port> while listening on 127.0.0.1 only.
 * @returns {Promise<{ origin: string, port: number, url: string, token: string, close: () => Promise<void>, done: Promise<object> }>}
 */
export async function startSetupWeb({
  envFile, repoRoot, dbFile, progressFile, keyDir, chain, expectedChainId, acl, openStores,
  holder = `setup-web:${process.pid}:${randomBytes(4).toString('hex')}`,
  pid = process.pid,
  ttlMs = SETUP_WEB_TTL_MS,
  openBrowser = null,
  nowMs = () => Date.now(),
}) {
  removeStaleEnvTemps(envFile);
  removeStaleKeyTemps(keyDir);

  const envBytes = fs.existsSync(envFile) ? fs.readFileSync(envFile) : Buffer.alloc(0);
  const envText = envBytes.toString('utf8');
  const gate = assessSetupImportGate({ envText, envFile, progressFile, keyDir });
  if (gate.mode === 'ALREADY_CONFIGURED') fail('ALREADY_CONFIGURED', gate.message);
  if (gate.mode === 'BLOCKED') fail(gate.code, gate.message);
  if (gate.mode === 'REPAIR_OWNER') {
    fail('USE_RECOVERY', '密钥来源已配置、仅缺 OWNER：请使用终端 setup 或独立恢复入口补齐，不经过网页首次导入');
  }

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
    fail('LEASE_HELD', `签名身份正被 ${lease.lease.purpose}（PID ${lease.lease.pid ?? '—'}）占用；请先停止或暂停对应服务，再运行 setup-web（不会自动终止未知进程）`);
  }

  const binding = lw.getOwnerBinding();
  let resumeOwner = null;
  if (gate.mode === 'RESUME') {
    const permProblems = [
      ...pathSafetyProblems(gate.keyFile, { repoRoot }).map((p) => p.message),
      ...acl.inspect(path.dirname(gate.keyFile)).problems,
      ...acl.inspect(gate.keyFile).problems,
    ];
    if (permProblems.length) {
      lw.releaseLease(holder);
      stores.close();
      fail('ACL_FAILED', `已保存的密钥文件位置或权限不符合要求：${permProblems.join('；')}`);
    }
    try {
      const derived = deriveOwnerHex41(normalizePrivateKeyInput(loadOwnerPrivateKeyHex({ keyFile: gate.keyFile })));
      assertOwnerBindingAllows(binding, derived);
      resumeOwner = { hex41: derived, base58: base58FromHex41(derived), keyFile: gate.keyFile };
    } catch (e) {
      lw.releaseLease(holder);
      stores.close();
      if (e instanceof LocalWalletSetupError) throw e;
      fail('KEY_FILE_UNREADABLE', '已保存的密钥文件无法读取或格式不正确');
    }
  }

  const setupToken = newOpaqueToken(24);
  const setupTokenHash = tokenHash(setupToken);
  const expiresAtMs = nowMs() + ttlMs;
  const sessionSecret = newOpaqueToken(32);
  /** @type {{ id: string, csrf: string, expiresAtMs: number } | null} */
  let session = null;
  /** @type {{ importId: string, keyHex: string, ownerHex41: string, ownerBase58: string, expiresAtMs: number } | null} */
  let pendingImport = null;
  /** Last successful persist — makes confirm idempotent if the page retries before shutdown. */
  let completed = null;
  let leaseLost = false;
  let closed = false;
  let finishResult = null;
  let resolveDone;
  const done = new Promise((resolve) => { resolveDone = resolve; });

  const clearImport = () => {
    if (pendingImport) pendingImport.keyHex = null;
    pendingImport = null;
  };

  const renewTimer = setInterval(() => {
    try {
      if (!lw.renewLease({ holder, ttlMs: LEASE_TTL_MS.SETUP }).ok) leaseLost = true;
    } catch { leaseLost = true; }
  }, LEASE_RENEW_MS.SETUP);
  renewTimer.unref?.();

  const assertLive = () => {
    if (closed) fail('SETUP_CLOSED', '设置窗口已关闭');
    if (nowMs() >= expiresAtMs) fail('SETUP_EXPIRED', '设置期限已到；请重新运行 setup-web');
    if (leaseLost || !lw.leaseHeldBy(holder)) fail('LEASE_LOST', 'setup 已失去身份租约；未继续写入');
    assertNoPendingTransfers(lw);
  };

  let server;
  const shutdown = async (result) => {
    if (closed) return finishResult;
    closed = true;
    clearImport();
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

  // localhost is the advertised name; 127.0.0.1 is the same loopback listener. Any other host or port is refused.
  const requireLocal = (req) => {
    const host = String(req.headers.host || '').toLowerCase();
    if (host !== `localhost:${boundPort}` && host !== `127.0.0.1:${boundPort}`) {
      fail('BAD_HOST', '仅接受本机 Host');
    }
    const origin = req.headers.origin;
    if (origin != null && origin !== '') {
      const ok = origin === boundOrigin || origin === `http://127.0.0.1:${boundPort}`;
      if (!ok) fail('BAD_ORIGIN', 'Origin 不被接受');
    }
  };

  const requireSession = (req, body) => {
    requireLocal(req);
    if (!session) fail('NO_SESSION', '尚未建立设置会话');
    if (nowMs() >= session.expiresAtMs || nowMs() >= expiresAtMs) fail('SETUP_EXPIRED', '设置会话已过期');
    const cookies = parseCookieHeader(req.headers.cookie);
    const raw = cookies[SETUP_SESSION_COOKIE];
    if (!raw || tokenHash(raw) !== tokenHash(session.id)) fail('NO_SESSION', '设置会话无效');
    const csrf = req.headers[SETUP_CSRF_HEADER] ?? body?.csrfToken;
    if (!csrf || csrf !== session.csrf) fail('CSRF', 'CSRF 校验失败');
  };

  const html = buildSetupHtml();

  server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', 'http://localhost');
      if (req.method === 'GET' && (url.pathname === '/setup' || url.pathname === '/')) {
        requireLocal(req);
        res.writeHead(200, {
          'content-type': 'text/html; charset=utf-8',
          'cache-control': 'no-store',
          'x-content-type-options': 'nosniff',
          'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'",
        });
        res.end(html);
        return;
      }

      if (req.method !== 'POST') {
        json(res, 405, { code: 'METHOD', message: '仅支持 GET /setup 与 POST 接口' });
        return;
      }

      const raw = await readBody(req);
      let body = {};
      if (raw) {
        try { body = JSON.parse(raw); } catch { fail('BAD_JSON', '请求体不是 JSON'); }
      }

      if (url.pathname === '/setup/session') {
        requireLocal(req);
        assertLive();
        const token = String(body.token ?? '');
        if (!token || tokenHash(token) !== setupTokenHash) fail('BAD_TOKEN', '设置凭证无效');
        const id = newOpaqueToken(32);
        session = { id, csrf: csrfTokenFor(id, sessionSecret), expiresAtMs: Math.min(expiresAtMs, nowMs() + ttlMs) };
        clearImport();
        json(res, 200, {
          ok: true,
          csrfToken: session.csrf,
          expiresAtMs: session.expiresAtMs,
          mode: resumeOwner ? 'RESUME' : 'FRESH',
          ownerBase58: resumeOwner?.base58 ?? null,
          phase: resumeOwner ? 'CONFIG_PENDING_RESUME' : 'WAITING_IMPORT',
        }, {
          'set-cookie': sessionCookieHeader(SETUP_SESSION_COOKIE, id, { maxAgeSec: Math.ceil(ttlMs / 1000) }),
        });
        return;
      }

      if (url.pathname === '/setup/import/validate') {
        requireSession(req, body);
        assertLive();
        if (resumeOwner) fail('RESUME_MODE', '当前是续跑模式；请直接确认已保存密钥对应的地址');
        clearImport();
        const derived = validateKeyPairInputs(body.first, body.second);
        assertOwnerBindingAllows(binding, derived.ownerHex41);
        const importId = newOpaqueToken(16);
        pendingImport = {
          importId,
          keyHex: derived.keyHex,
          ownerHex41: derived.ownerHex41,
          ownerBase58: derived.ownerBase58,
          expiresAtMs: nowMs() + SETUP_IMPORT_TTL_MS,
        };
        json(res, 200, {
          ok: true,
          allowed: true,
          ownerBase58: derived.ownerBase58,
          importId,
        });
        return;
      }

      if (url.pathname === '/setup/import/invalidate') {
        requireSession(req, body);
        clearImport();
        json(res, 200, { ok: true });
        return;
      }

      if (url.pathname === '/setup/import/confirm') {
        requireSession(req, body);
        if (completed) {
          json(res, 200, { ok: true, status: completed.status, owner: completed.owner, idempotent: true });
          return;
        }
        assertLive();
        const submitted = String(body.importId ?? '');
        let ownerHex41;
        let keyHex = null;
        let existingKeyFile = null;
        let status = 'IMPORTED';

        if (resumeOwner) {
          if (submitted !== 'resume') fail('IMPORT_ID', '续跑确认标识无效');
          ownerHex41 = resumeOwner.hex41;
          existingKeyFile = resumeOwner.keyFile;
          status = 'RESUMED';
        } else {
          if (!pendingImport || submitted !== pendingImport.importId) fail('IMPORT_ID', '导入标识无效或已失效');
          if (nowMs() >= pendingImport.expiresAtMs) {
            clearImport();
            fail('IMPORT_EXPIRED', '导入标识已过期；请重新核对私钥');
          }
          ownerHex41 = pendingImport.ownerHex41;
          keyHex = pendingImport.keyHex;
        }

        assertOwnerBindingAllows(binding, ownerHex41);
        await readOnlyNileChecks(chain, ownerHex41, expectedChainId);

        const liveBytes = fs.existsSync(envFile) ? fs.readFileSync(envFile) : Buffer.alloc(0);
        const liveText = liveBytes.toString('utf8');
        const liveGate = assessSetupImportGate({ envText: liveText, envFile, progressFile, keyDir });
        if (liveGate.mode === 'ALREADY_CONFIGURED') {
          clearImport();
          completed = { status: 'ALREADY_CONFIGURED', owner: base58FromHex41(ownerHex41) };
          json(res, 200, { ok: true, ...completed });
          return;
        }

        const saved = persistImportedOwner({
          envFile, envBytes: liveBytes, envText: liveText, progressFile, keyDir, repoRoot, acl,
          ownerHex41, keyHex, existingKeyFile, assertReady: assertLive,
        });
        clearImport();
        // Keep the temporary server up so a double-click confirm is idempotent and the page can call /setup/shutdown.
        completed = { status, owner: saved.owner };
        json(res, 200, { ok: true, ...completed });
        return;
      }

      if (url.pathname === '/setup/cancel' || url.pathname === '/setup/shutdown') {
        // Same session + CSRF as other writes: on localhost another port's page is same-site, so SameSite alone is not enough.
        requireSession(req, body);
        clearImport();
        const status = url.pathname === '/setup/shutdown'
          ? (completed?.status ?? finishResult?.status ?? 'DONE')
          : 'CANCELLED';
        const result = { status, owner: completed?.owner ?? finishResult?.owner ?? null };
        // Cookies on localhost are not port-scoped: clear the setup cookie so it is not sent to 8792 afterwards.
        json(res, 200, { ok: true, ...result }, { 'set-cookie': sessionCookieHeader(SETUP_SESSION_COOKIE, '', { clear: true }) });
        await shutdown(result);
        return;
      }

      json(res, 404, { code: 'NOT_FOUND', message: '未知路径' });
    } catch (e) {
      const code = e instanceof LocalWalletSetupError ? e.code : 'ERROR';
      const message = e?.message ?? String(e);
      const forbidden = ['BAD_HOST', 'BAD_ORIGIN', 'CSRF', 'NO_SESSION', 'BAD_TOKEN'].includes(code);
      json(res, forbidden ? 403 : 400, { code, message });
      if (['LEASE_LOST', 'SETUP_EXPIRED', 'PENDING_TASKS'].includes(code)) {
        clearImport();
        await shutdown({ status: code }).catch(() => {});
      }
    }
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address();
  boundPort = addr.port;
  boundOrigin = `http://localhost:${boundPort}`;
  const url = `${boundOrigin}/setup#token=${setupToken}`;

  const expiryTimer = setTimeout(() => {
    shutdown({ status: 'SETUP_EXPIRED' }).catch(() => {});
  }, ttlMs);
  expiryTimer.unref?.();
  done.finally(() => clearTimeout(expiryTimer));

  if (typeof openBrowser === 'function') {
    try { openBrowser(url); } catch { /* caller can open manually */ }
  }

  return {
    origin: boundOrigin,
    port: boundPort,
    url,
    token: setupToken,
    close: () => shutdown({ status: 'CLOSED' }),
    done,
  };
}

/** Open the default browser without waiting (Windows / macOS / Linux). */
export function openSystemBrowser(targetUrl) {
  if (process.platform === 'win32') spawn('cmd', ['/c', 'start', '', targetUrl], { detached: true, stdio: 'ignore' }).unref();
  else if (process.platform === 'darwin') spawn('open', [targetUrl], { detached: true, stdio: 'ignore' }).unref();
  else spawn('xdg-open', [targetUrl], { detached: true, stdio: 'ignore' }).unref();
}
