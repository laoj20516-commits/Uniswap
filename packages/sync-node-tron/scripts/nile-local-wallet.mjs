// Browser side of /local-wallet: passkey init / login only; each "确认转账" click then authorizes one transfer through
// POST /local-wallet/transfers (no WebAuthn per transfer) and the page polls the background run. Never sends a private
// key, calldata, fee_limit, token, Permission_id or an owner; the server holds A's key and signs only that plan.
// Virtual deposit addresses are resolved Nile-scoped (same table as A mode); the server re-resolves before building.
import { confirmTransfer, isFinalPlan, keepPolling, provenanceLines, reconfirmNotice, requestInputs, retireIfEnded } from '/local-wallet-page-core.mjs';
import { NILE_CHAIN_ID, VIRTUAL_DEPOSIT_ADDRESSES, resolveDepositAddress } from '/virtual-address-core.mjs';
import { receiverConfirmProblems, recipientNotice } from '/wallet-transfer-page-core.mjs';

const $ = (id) => document.getElementById(id);
const webauthn = globalThis.SimpleWebAuthnBrowser;
if (!webauthn?.startRegistration || !webauthn?.startAuthentication) {
  throw Error('SimpleWebAuthn browser bundle missing; open this page via the local server');
}

const state = { cfg: null, csrf: null, planId: null, requestId: null, busy: false, confirmedReceiver: null };
const BASE58 = /^T[1-9A-HJ-NP-Za-km-z]{33}$/;
/** Page-side normalize: exact table hits for this chainId, else Base58 shape only (server still validates). */
const normalizeRecipient = (s) => {
  const chainId = Number(state.cfg?.chainId ?? NILE_CHAIN_ID);
  const hit = VIRTUAL_DEPOSIT_ADDRESSES.find((e) => e.chainId === chainId && (e.virtual.base58 === s || e.receiver.base58 === s));
  if (hit) return hit.virtual.base58 === s ? { ...hit.virtual } : { ...hit.receiver };
  return BASE58.test(s) ? { base58: s, hex41: '41' + 'f'.repeat(40) } : null;
};
const resolveRecipient = (text) => resolveDepositAddress(text, normalizeRecipient, { chainId: Number(state.cfg?.chainId ?? NILE_CHAIN_ID) });

const setStatus = (text, isErr = false) => {
  const el = $('status');
  el.textContent = text;
  el.className = isErr ? 'err' : 'ok';
};
const setTask = (obj) => {
  $('task').textContent = obj == null ? '' : JSON.stringify(obj, null, 2);
  $('provenance').textContent = provenanceLines(obj?.plan).join(' · ');
};

async function api(path, body, { method = 'POST' } = {}) {
  if (method !== 'GET') sessionRefreshVersion += 1;
  const headers = { 'content-type': 'application/json' };
  if (method !== 'GET' && state.csrf) headers['x-csrf-token'] = state.csrf;
  const res = await fetch(path, {
    method,
    credentials: 'same-origin',
    headers: method === 'GET' ? undefined : headers,
    body: method === 'GET' ? undefined : JSON.stringify(body ?? {}),
  });
  const data = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
  if (method !== 'GET') sessionRefreshVersion += 1;
  if (!res.ok) throw Error(data.error ?? `HTTP ${res.status}`);
  if (data.csrfToken) state.csrf = data.csrfToken;
  return data;
}

function showPanels({ initOpen, authenticated, unlockable, locked }) {
  const needUnlock = !!unlockable && !!locked && !authenticated;
  $('panel-unlock').hidden = !needUnlock;
  $('panel-init').hidden = needUnlock || !initOpen || authenticated;
  $('panel-login').hidden = needUnlock || initOpen || authenticated || !!unlockable;
  $('panel-app').hidden = !authenticated;
  $('panel-manage').hidden = !!unlockable;
}

let sessionRefreshVersion = 0;
async function refreshSession() {
  const version = ++sessionRefreshVersion;
  const res = await fetch('/auth/session', { credentials: 'same-origin', cache: 'no-store' });
  const s = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
  if (version !== sessionRefreshVersion) return s;
  if (res.status === 503) {
    state.csrf = null;
    state.cfg = null;
    $('panel-init').hidden = true;
    $('panel-login').hidden = true;
    $('panel-unlock').hidden = true;
    $('panel-app').hidden = true;
    const reasons = s.disabled?.reasons ?? [];
    $('cfg').textContent = s.disabled
      ? `本地钱包已停用［${s.disabled.code}］：${reasons.join('；')}（其他页面不受影响；修复后运行 yarn tron:local-wallet-admin check 并重启服务）`
      : '本服务未配置本地钱包：在本机运行 node scripts/local-wallet-admin.mjs setup-web 导入 A，然后重启服务';
    return s;
  }
  if (!res.ok) throw Error(s.error ?? `HTTP ${res.status}`);
  state.cfg = s;
  state.csrf = s.authenticated ? (s.csrfToken ?? null) : null;
  if (!s.authenticated) { $('control-code').value=''; $('control-pair').hidden=true; }
  const st = s.states ?? {};
  const runtime = s.runtimeProblems ?? [];
  const locked = s.locked === true || st.unlockable && !st.keyLoaded;
  const cfgLine = [
    `网络 ${s.network ?? 'Nile'}`,
    `A ${s.owner ?? s.user?.owner ?? '—'}`,
    s.keySource === 'TRONLINK' ? '密钥来源：TronLink 密文' : '',
    s.tronlinkPasskey?.originalExtensionReuse?.status === 'BLOCKED' ? 'TronLink 原凭据：当前网页路径尚无授权桥接' : '',
    locked ? '钱包：锁定' : (st.keyLoaded ? '密钥已加载' : ''),
    s.signer?.ready === false ? `Owner 未就绪：${(s.signer?.problems ?? []).join('；')}` : (s.signer?.ready ? 'Owner 校验通过' : ''),
    st.userInitialized === false && !st.unlockable ? '管理用户未初始化' : '',
    runtime.length ? `签名停止：${runtime.join('；')}` : '',
    s.signingPaused ? '签名已暂停' : '',
    st.signingEnabled ? '签名可用' : '',
    s.broadcastEnabled ? '当前服务：广播已启用（确认转账会签名并发送）' : '当前服务：广播未启用（确认转账会被拒绝，不创建计划；启动时加 --enable-broadcast）',
  ].filter(Boolean).join(' · ');
  $('cfg').textContent = `${cfgLine}（读取于 ${new Date().toLocaleTimeString()}）`;
  showPanels({
    initOpen: !!s.initOpen,
    authenticated: !!s.authenticated,
    unlockable: !!st.unlockable || s.keySource === 'TRONLINK',
    locked,
  });
  $('btn-control-pair').hidden = !s.authenticated || s.keySource !== 'TRONLINK' || !s.instance;
  $('btn-passkey-unlock').hidden = !s.tronlinkPasskey?.enabled;
  $('btn-original-native-unlock').hidden = !s.originalNative?.configured || !s.originalNative?.platformSupported;
  $('panel-tronlink-passkey').hidden = !s.authenticated || s.keySource !== 'TRONLINK' || s.passwordOnly === true;
  $('passkey-unlock-note').hidden = s.passwordOnly === true;
  $('btn-passkey-enable').disabled = !!s.tronlinkPasskey?.enabled || s.tronlink?.unlockMethod !== 'PASSWORD' || !!s.tronlinkPasskey?.problem;
  $('btn-passkey-enable').textContent = s.tronlinkPasskey?.enabled ? '已启用通行密钥解锁' : '启用通行密钥解锁';
  if (s.authenticated) {
    $('who').textContent = `已登录：${s.user.displayName}（${s.user.username}）；从 A ${s.user.owner} 转出`;
    renderSummary();
  }
  return s;
}

// The service can be restarted with a different broadcast mode while this tab stays open.
function refreshModeQuietly() {
  return refreshSession().catch((e) => {
    state.csrf = null;
    $('panel-app').hidden = true;
    $('cfg').textContent = `无法读取当前服务状态：${e?.message ?? String(e)}`;
  });
}

// A plan's result can predate the current service mode, so it names the plan and its chain evidence.
function planResultLine(out) {
  const p = out?.plan;
  if (!p) return '—';
  const label = p.progress?.businessLabel ?? p.progress?.label ?? p.state ?? '—';
  const block = out.task?.settlement?.business?.blockNumber ?? out.task?.receipt?.blockNumber;
  const paid = p.to ? `到 ${p.to}${p.virtualTo ? `（由虚拟收款地址 ${p.virtualTo} 解析）` : ''}` : '';
  return [`计划 ${p.planId}：${label}`, paid, p.txID ? `txID ${p.txID}` : '', block ? `区块 ${block}` : ''].filter(Boolean).join('；');
}

function loadRequest() {
  try { return JSON.parse(sessionStorage.getItem('lw-request') || 'null'); } catch { return null; }
}
function saveRequest(v) {
  if (!v) sessionStorage.removeItem('lw-request');
  else sessionStorage.setItem('lw-request', JSON.stringify(v));
}

function publishLocalBusy(){
  if(globalThis.parent&&globalThis.parent!==globalThis)globalThis.parent.postMessage({type:'syncnode-local-wallet-ui',busy:state.busy},globalThis.location.origin);
}
async function withBusy(fn) {
  if (state.busy) return;
  state.busy = true;
  publishLocalBusy();
  try { return await fn(); }
  catch (e) { setStatus(e?.message ?? String(e), true); throw e; }
  finally { state.busy = false; publishLocalBusy(); }
}

$('btn-unlock').onclick = () => withBusy(async () => {
  const password = $('unlock-password').value;
  $('unlock-password').value = '';
  if (!password) {
    setStatus('请输入密码', true);
    return;
  }
  const out = await api('/local-wallet/unlock', { password });
  setStatus(`解锁成功：密码解密通过，目标账户匹配${out.broadcastEnabled ? '' : '；当前禁广播，不能签署或准备资源'}`);
  await refreshSession();
});

// No PRF extension: the authenticator returns this SyncNode credential's userHandle on a UV assertion.
const withoutExtensions = (response) => ({ ...response, clientExtensionResults: {} });
$('btn-passkey-enable').onclick = () => withBusy(async () => {
  try {
    const { options } = await api('/local-wallet/passkey/register/options', {});
    const registration = await webauthn.startRegistration({ optionsJSON: options });
    const binding = await api('/local-wallet/passkey/register/verify', { response: withoutExtensions(registration) });
    const assertion = await webauthn.startAuthentication({ optionsJSON: binding.options });
    try { await api('/local-wallet/passkey/bind/verify', { response: withoutExtensions(assertion) }); }
    finally { if (assertion.response) assertion.response.userHandle = null; }
    setStatus('通行密钥已启用；可锁定钱包后验证解锁。尚未执行转账。');
  } catch (e) {
    await api('/local-wallet/passkey/cancel', {}).catch(() => {});
    throw e;
  } finally { await refreshSession(); }
});
$('btn-passkey-unlock').onclick = () => withBusy(async () => {
  const { options } = await api('/local-wallet/passkey/unlock/options', {});
  const response = await webauthn.startAuthentication({ optionsJSON: options });
  try {
    await api('/local-wallet/passkey/unlock/verify', { response: withoutExtensions(response) });
    setStatus('通行密钥解锁成功，原地址签名器已恢复；转账仍需另行确认。');
  } finally { if (response.response) response.response.userHandle = null; }
  await refreshSession();
});

$('btn-original-native-unlock').onclick = () => withBusy(async () => {
  setStatus('请在 SyncNode 本机窗口确认，再完成 Windows Hello 或安全密钥验证；本次只解锁钱包。');
  try {
    await api('/local-wallet/original-passkey/unlock', {});
    setStatus('原凭据授权与原封装解密通过；转账仍需另行确认。');
  } finally { await refreshSession(); }
});

$('btn-lock').onclick = () => withBusy(async () => {
  await api('/local-wallet/lock', {});
  state.csrf = null;
  setStatus('已锁定：内存签名器已释放');
  await refreshSession();
});

$('btn-init').onclick = () => withBusy(async () => {
  const initToken = $('init-token').value.trim();
  const username = $('init-username').value.trim();
  const displayName = $('init-display').value.trim() || username;
  const { options } = await api('/auth/register/options', { initToken, username, displayName });
  const response = await webauthn.startRegistration({ optionsJSON: options });
  const out = await api('/auth/register/verify', { response, label: 'primary' });
  state.csrf = out.session?.csrfToken ?? state.csrf;
  setStatus(`初始化完成：${out.user.username}`);
  $('init-token').value = '';
  await refreshSession();
});

$('btn-login').onclick = () => withBusy(async () => {
  const username = $('login-username').value.trim();
  const { options } = await api('/auth/login/options', { username: username || undefined });
  const response = await webauthn.startAuthentication({ optionsJSON: options });
  const out = await api('/auth/login/verify', { response });
  state.csrf = out.session?.csrfToken ?? state.csrf;
  setStatus(`已登录：${out.user.username}`);
  await refreshSession();
});

$('btn-logout').onclick = () => withBusy(async () => {
  const out = await api('/auth/logout', {});
  state.csrf = null;
  state.planId = null;
  if (pollTimer) clearTimeout(pollTimer);
  lockTransfer(false);
  setTask(null);
  setStatus(out.stopping?.length ? `已退出；未签名的转账 ${out.stopping.join('、')} 将停止并回收资源` : '已退出');
  await refreshSession();
});

$('btn-estimate').onclick = () => withBusy(async () => {
  const out = await api('/local-wallet/estimate', { recipient: $('recipient').value.trim(), amount: $('amount').value.trim() });
  setTask(out);
  setStatus(`估算完成：余额 ${out.estimate.balanceText}；A 能量份额 ${out.estimate.energySplit?.callerNeedPoints ?? '—'} 点`);
});

const mintRequestId = async () => (await api('/local-wallet/new-request-id', {})).requestId;

function renderRecipient() {
  state.confirmedReceiver = null;
  $('confirm-resolved').checked = false;
  const text = $('recipient').value.trim();
  const resolution = text ? resolveRecipient(text) : null;
  $('confirm-resolved-row').hidden = !resolution?.virtual;
  $('recipient-resolved').textContent = !text ? '' : resolution ? recipientNotice(resolution) : '收款人 B 不是有效的 TRON 地址';
}

function onConfirmReceiver() {
  const resolution = resolveRecipient($('recipient').value.trim());
  state.confirmedReceiver = $('confirm-resolved').checked && resolution?.virtual ? resolution.receiver.hex41 : null;
}

/** The exact transfer the next click authorizes, shown next to the button. */
function renderSummary() {
  renderRecipient();
  const inputs = requestInputs($('recipient').value, $('amount').value);
  const from = state.cfg?.user?.owner ?? state.cfg?.owner ?? '—';
  const resolution = inputs.recipient ? resolveRecipient(inputs.recipient) : null;
  const to = resolution?.virtual ? `${resolution.receiver.base58}（由 ${resolution.entered.base58} 解析）` : (inputs.recipient || '（未填）');
  $('transfer-summary').textContent = `点击「确认转账」即授权：从 A ${from} → B ${to}，金额 ${inputs.amount || '（未填）'} USDT（${state.cfg?.network ?? 'Nile'}）。不再弹出通行密钥或 TronLink。`;
}
$('recipient').addEventListener('input', renderSummary);
$('amount').addEventListener('input', renderSummary);
$('confirm-resolved').addEventListener('change', onConfirmReceiver);

/** The button stays disabled while the server is working on the current transfer. */
function lockTransfer(locked) {
  $('btn-transfer').disabled = locked;
}

function showPlan(out) {
  setTask(out);
  const p = out?.plan;
  if (!p) return;
  state.planId = p.planId;
  saveRequest(retireIfEnded(loadRequest(), p));
  setStatus(planResultLine(out), ['FAILED', 'UNKNOWN', 'INTERRUPTED', 'EXPIRED'].includes(p.progress?.code));
  const busy = keepPolling(p);
  lockTransfer(busy && !isFinalPlan(p));
  if (busy) schedulePoll();
}

$('btn-transfer').onclick = () => withBusy(async () => {
  lockTransfer(true);
  setStatus('正在准备转账');
  try {
    const resolution = resolveRecipient($('recipient').value.trim());
    const unconfirmed = receiverConfirmProblems(resolution, state.confirmedReceiver);
    if (unconfirmed.length) throw Error(unconfirmed.join('；'));
    const out = await confirmTransfer({
      inputs: requestInputs($('recipient').value, $('amount').value),
      stored: loadRequest(),
      api,
      mintRequestId,
      save: saveRequest,
    });
    if (out.conflict) {
      state.planId = out.conflict.planId;
      setTask(out);
      setStatus(`${out.message}；可先查询或取消该笔`, true);
      lockTransfer(false);
      return;
    }
    if (out.conflictTask) {
      setTask(out);
      setStatus(out.message, true);
      lockTransfer(false);
      return;
    }
    if (out.reconfirm) {
      state.planId = out.planId;
      setTask(out);
      setStatus(reconfirmNotice(out), true);
      lockTransfer(false);
      return;
    }
    // Keep the entered B (virtual or real); show the paid address in the plan / notice.
    if (out.plan?.to && !out.plan?.virtualTo) $('recipient').value = out.plan.to;
    renderSummary();
    showPlan(out);
    if (out.resumed && out.plan.state === 'SUCCESS') {
      setStatus(`${planResultLine(out)}（该笔此前已成功，未重复执行；如需再转一笔，请点「开始下一笔」）`);
    } else if (out.message) {
      setStatus(`${planResultLine(out)}；${out.message}`, true);
    }
  } catch (e) {
    lockTransfer(false);
    throw e;
  } finally {
    await refreshModeQuietly();
  }
});

$('btn-new').onclick = () => withBusy(async () => {
  saveRequest(null);
  state.planId = null;
  if (pollTimer) clearTimeout(pollTimer);
  lockTransfer(false);
  setTask(null);
  setStatus('可以填写下一笔；点击「确认转账」时会生成新的请求编号');
});

$('btn-status').onclick = () => withBusy(async () => {
  if (!state.planId) throw Error('没有进行中的转账');
  try {
    showPlan(await api('/local-wallet/status', { planId: state.planId }));
  } finally {
    await refreshModeQuietly();
  }
});

$('btn-cancel').onclick = () => withBusy(async () => {
  if (!state.planId) throw Error('没有进行中的转账');
  const out = await api('/local-wallet/cancel', { planId: state.planId, reason: 'cancelled from page' });
  showPlan(out);
  setStatus(out.message ?? out.plan?.progress?.businessLabel ?? '已取消（若此前已签名/广播，仍须按原 txID 查链）');
});

$('btn-add-key').onclick = () => withBusy(async () => {
  const { options } = await api('/auth/register/options', {});
  const response = await webauthn.startRegistration({ optionsJSON: options });
  const out = await api('/auth/register/verify', { response, label: 'additional' });
  setStatus(`已添加通行密钥 ${out.credentialId}`);
  await refreshSession();
});

let pollTimer = null;
function schedulePoll(round = 0) {
  if (pollTimer) clearTimeout(pollTimer);
  if (round > 90 || !state.planId) return;
  pollTimer = setTimeout(async () => {
    try {
      const out = await api('/local-wallet/status', { planId: state.planId });
      setTask(out);
      const p = out.plan;
      saveRequest(retireIfEnded(loadRequest(), p));
      setStatus(planResultLine(out), ['FAILED', 'UNKNOWN', 'INTERRUPTED', 'EXPIRED'].includes(p?.progress?.code));
      const keep = keepPolling(p);
      lockTransfer(keep && !isFinalPlan(p));
      if (keep) schedulePoll(round + 1);
    } catch (e) {
      setStatus(e?.message ?? String(e), true);
      lockTransfer(false);
    }
  }, round === 0 ? 1500 : 3000);
}

const stored = loadRequest();
if (stored?.planId) state.planId = stored.planId;
if (stored?.inputs) {
  $('recipient').value = stored.inputs.recipient;
  $('amount').value = stored.inputs.amount;
}

// After a refresh the original transfer is restored from the server; edited inputs never change a recorded plan.
refreshSession()
  .then(async (s) => {
    renderSummary();
    if (s?.authenticated && state.planId) showPlan(await api('/local-wallet/status', { planId: state.planId }));
  })
  .catch((e) => setStatus(e?.message ?? String(e), true));
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') refreshModeQuietly();
});

// Synchronize revocation/expiry/locks from the server without copying browser session credentials to scripts.
function scheduleSessionSync() {
  const timer = setTimeout(async () => {
    try {
      if (!state.busy && document.visibilityState !== 'hidden') await refreshModeQuietly();
    } finally { scheduleSessionSync(); }
  }, 2000);
  timer?.unref?.(); // Node fixture harness only; browser timers are numeric.
}
scheduleSessionSync();

$('btn-control-pair').onclick = () => withBusy(async () => {
  if (!globalThis.confirm('授权本机管理端取得独立登录会话：可查询、锁定，并在广播开启时按明确指令签名和广播转账。会话最长 10 分钟，锁定或退出会撤销。是否继续？')) return;
  const out = await api('/local-wallet/control/pair', {confirm:true});
  $('control-code').value = out.code;
  $('control-pair').hidden = false;
  setStatus('请在本机管理端输入一次性授权码；60 秒内有效，只能使用一次，不要发送到聊天。');
  setTimeout(() => { $('control-code').value=''; $('control-pair').hidden=true; }, Math.max(0,out.expiresAtMs-Date.now()));
});
