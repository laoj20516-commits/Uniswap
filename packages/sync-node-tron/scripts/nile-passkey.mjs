// Browser side of the Nile passkey page: creates the passkey and signs the digests the local server prepares.
// Only the public key, credential id and assertions leave the page; nothing here can send a transaction.
// Section 9 (direct allowance): one click “开通长期授权” / one click “确认转账”; TronLink’s own approve UI is unchanged.
import {
  assertionReadyToRelay,
  formatDirectTransferSuccess,
  interpretDirectApproveConfirm,
  interpretDirectBroadcast,
  isWalletRejection,
  nextDirectAction,
  sponsorStageText,
  unresolvedDirectApproveTip,
  unresolvedDirectTransferTip,
} from './direct-flow-core.mjs';

const $ = (id) => document.getElementById(id);
const state = { cfg: null, busy: false, signed: {}, executePlanId: null, executeAction: null, platformAuthenticator: null, directInputsLocked: false };

const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64url = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
const fromHex = (hex) => Uint8Array.from(hex.replace(/^0x/, '').match(/../g), (h) => parseInt(h, 16));
const errorText = (e) => {
  if (typeof e === 'string') return e;
  const msg = e?.message ?? (e ? JSON.stringify(e) : 'unknown error');
  if (/network\s*error/i.test(msg) || msg === 'Failed to fetch') {
    return `${msg}：本地服务或 TronLink 的 Nile 节点暂时连不上。请确认地址栏是 http://localhost:8792/（不要用 127.0.0.1），TronLink 已解锁并点过本页连接，再重试。`;
  }
  return msg;
};

const AUTHENTICATOR_HELP = '可用的认证方式：Windows Hello（设置 → 账户 → 登录选项 → PIN）；手机 passkey（弹窗里选“使用手机或平板电脑”，扫码，电脑和手机都要开蓝牙）；或插入 USB 安全密钥。';

function webauthnError(e, operation) {
  const raw = `${e?.name ?? 'Error'}: ${e?.message ?? e}`;
  switch (e?.name) {
    case 'NotAllowedError':
      return Error(`${operation}被取消、超时，或没有可用的认证器。${state.platformAuthenticator === false ? '本机未检测到 Windows Hello。' : ''}${AUTHENTICATOR_HELP}（${raw}）`);
    case 'InvalidStateError':
      return Error(`这个认证器里已经有本站（localhost）的同一凭据，或凭据状态不允许${operation}。可换一个认证器，或先在系统 / 浏览器的 passkey 管理里删除旧的 localhost 凭据。（${raw}）`);
    case 'SecurityError':
      return Error(`页面来源与 rpId 不匹配：必须用 ${state.cfg?.origin ?? 'http://localhost:8792'} 打开本页。（${raw}）`);
    case 'NotSupportedError':
      return Error(`认证器不支持 ES256（P-256）算法，账户合约只接受 P-256 passkey。（${raw}）`);
    case 'AbortError':
      return Error(`${operation}被中止。（${raw}）`);
    default:
      return Error(`${operation}失败：${raw}`);
  }
}

async function detectAuthenticators() {
  if (!window.PublicKeyCredential) {
    state.platformAuthenticator = false;
    return '这个浏览器不支持 WebAuthn。';
  }
  state.platformAuthenticator = await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable().catch(() => false);
  const caps = typeof PublicKeyCredential.getClientCapabilities === 'function'
    ? await PublicKeyCredential.getClientCapabilities().catch(() => ({}))
    : {};
  const hybrid = caps.hybridTransport === true ? '可用' : caps.hybridTransport === false ? '不可用' : '未知（浏览器未报告）';
  return state.platformAuthenticator
    ? `本机平台认证器（Windows Hello / Touch ID）：可用。手机扫码：${hybrid}。`
    : `本机平台认证器（Windows Hello / Touch ID）：不可用，点“创建 passkey”时请在弹窗里选手机或安全密钥。手机扫码：${hybrid}。${AUTHENTICATOR_HELP}`;
}
const show = (id, value) => {
  $(id).textContent = typeof value === 'string' ? value : JSON.stringify(value, null, 2);
};
function setStatus(text, isError = false) {
  $('status').textContent = text;
  $('status').className = isError ? 'error' : '';
}

async function call(pathname, body) {
  let r;
  try {
    r = await fetch(pathname, body === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  } catch (e) {
    throw Error(`请求 ${pathname} 失败：${errorText(e)}`);
  }
  const out = await r.json().catch(() => ({ error: `HTTP ${r.status}` }));
  if (!r.ok) throw Error(out.error ?? `HTTP ${r.status}`);
  return out;
}

function updateButtons() {
  const s = state.cfg?.state;
  const idle = !state.busy && !!state.cfg;
  const steps = s?.steps ?? {};
  const done = (k) => steps[k]?.status === 'SUCCESS';
  const sending = (k) => !!steps[k]?.txID && !['FAILED', 'REFUSED'].includes(steps[k].status);
  const bc = !!state.cfg?.broadcastEnabled;
  const openExec = (s?.executions ?? []).find((x) => x.txID && !['SUCCESS', 'FAILED', 'REFUSED'].includes(x.status));
  const latestExec = (s?.executions ?? []).at(-1);
  $('register').disabled = !idle || !!s;
  $('reset').disabled = !idle || !s || Object.keys(steps).length > 0;
  $('sign-create').disabled = !idle || !s || sending('create');
  $('relay-create').disabled = !idle || !bc || !state.signed.create || sending('create');
  $('recheck-create').disabled = !idle || !steps.create?.txID;
  $('relay-fund').disabled = !idle || !bc || !done('create') || sending('fund');
  $('recheck-fund').disabled = !idle || !steps.fund?.txID;
  $('sign-permit').disabled = !idle || !done('fund') || sending('permit');
  $('relay-permit').disabled = !idle || !bc || !state.signed.permit || sending('permit');
  $('recheck-permit').disabled = !idle || !steps.permit?.txID;
  const ownerTransferActions = ['EXTERNAL_ALLOWANCE_TRANSFER', 'DIRECT_ALLOWANCE_TRANSFER'];
  const isAdminAction = (a) => !!a && a !== 'ALLOWANCE' && !ownerTransferActions.includes(a);
  const isAgentAction = (a) => !!a && String(a).startsWith('AGENT_');
  const signedPlan = (admin) => state.signed.execute && !!state.executePlanId && isAdminAction(state.executeAction) === admin && !isAgentAction(state.executeAction);
  const signedAgentPlan = () => state.signed.execute && !!state.executePlanId && isAgentAction(state.executeAction);
  for (const id of ['sign-execute', 'sign-add-signer', 'sign-remove-signer', 'sign-set-threshold', 'sign-external-transfer']) {
    $(id).disabled = !idle || !done('create') || !!openExec;
  }
  $('relay-execute').disabled = !idle || !bc || !signedPlan(false) || !!openExec || ownerTransferActions.includes(state.executeAction);
  $('relay-external-transfer').disabled = !idle || !bc || !signedPlan(false) || !!openExec || state.executeAction !== 'EXTERNAL_ALLOWANCE_TRANSFER';
  $('relay-admin').disabled = !idle || !bc || !signedPlan(true) || !!openExec;
  for (const id of ['recheck-execute', 'recheck-admin', 'recheck-external-transfer']) $(id).disabled = !idle || !(state.executePlanId || latestExec?.planId);
  for (const id of ['ext-status', 'ext-layer1-confirm', 'ext-permit-prepare', 'direct-query-status']) $(id).disabled = !idle || !done('create');
  for (const id of ['ext-layer1', 'enable-direct', 'direct-revoke', 'confirm-direct-transfer']) $(id).disabled = !idle || !bc || !done('create') || !!openExec;
  $('ext-permit-relay').disabled = !idle || !bc || !state.signed.externalPermit;
  $('refresh').disabled = !idle;
  for (const id of ['v11-refresh', 'v11-register-hello', 'v11-prove-hello', 'v11-clear', 'v11-adopt-refresh', 'agent-fill-draft']) {
    const el = $(id);
    if (el) el.disabled = !idle;
  }
  if ($('v11-adopt')) $('v11-adopt').disabled = !idle;
  const agentAccountReady = done('create') || state.cfg?.state?.accountSource === 'v11-instance' || state.cfg?.v11Adopt?.adopted;
  for (const id of ['sign-agent-grant', 'sign-agent-revoke', 'sign-agent-revoke-all']) {
    const el = $(id);
    if (el) el.disabled = !idle || !agentAccountReady || !!openExec;
  }
  if ($('relay-agent')) $('relay-agent').disabled = !idle || !bc || !signedAgentPlan() || !!openExec;
  if ($('recheck-agent')) $('recheck-agent').disabled = !idle || !(state.executePlanId || latestExec?.planId);
  const lock = state.directInputsLocked || !idle;
  for (const id of ['direct-owner', 'direct-recipient', 'direct-amount']) {
    const el = $(id);
    if (el) el.readOnly = lock;
  }
}

async function withBusy(fn) {
  if (state.busy) return;
  state.busy = true;
  updateButtons();
  try {
    await fn();
  } catch (e) {
    setStatus(errorText(e), true);
  } finally {
    state.busy = false;
    updateButtons();
  }
}

async function loadConfig() {
  state.cfg = await call('/config.json');
  show('config', {
    网络: `Nile（chainId ${state.cfg.chainId}）`, 页面来源: state.cfg.origin, rpId: state.cfg.rpId,
    工厂: state.cfg.factory, 账户实现: state.cfg.implementation, Permit2: state.cfg.permit2, 节点: state.cfg.node, USDT: state.cfg.usdt,
    中继账户: state.cfg.relayer, 每步金额: state.cfg.amount, 当前: state.cfg.state ?? '尚未创建 passkey',
  });
  if (!$('ext-owner').value && state.cfg.state?.externalOwner) $('ext-owner').value = state.cfg.state.externalOwner;
  if (!$('direct-owner').value && state.cfg.state?.directOwner) $('direct-owner').value = state.cfg.state.directOwner;
  $('mode').textContent = state.cfg.broadcastEnabled
    ? '本地服务已开启广播（--enable-broadcast）：点“中继广播”会由中继账户真实发送到 Nile。'
    : '本地服务未开启广播：可以创建 passkey、签名并在 Nile 模拟，不会发送任何交易。';
  if ($('v11-status')) refreshV11Status().catch(() => { /* status endpoint optional during early boot */ });
  if ($('v11-adopt-status')) refreshV11AdoptStatus().catch(() => { /* adopt endpoint optional during early boot */ });
}

async function refreshFacts() {
  const facts = await call('/facts');
  show('facts', facts);
  return facts;
}

async function register() {
  if (!window.PublicKeyCredential) throw Error('这个浏览器不支持 WebAuthn');
  const cred = await navigator.credentials.create({
    publicKey: {
      rp: { id: state.cfg.rpId, name: 'SyncAccount Nile' },
      user: { id: crypto.getRandomValues(new Uint8Array(16)), name: `syncaccount-nile-${new Date().toISOString().slice(0, 10)}`, displayName: 'SyncAccount Nile 测试' },
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
      authenticatorSelection: { userVerification: 'required', residentKey: 'preferred' },
      attestation: 'none',
      timeout: 120000,
    },
  }).catch((e) => { throw webauthnError(e, '创建 passkey '); });
  const response = cred.response;
  if (typeof response.getPublicKey !== 'function') throw Error('浏览器没有提供 getPublicKey()，请换用较新的 Chrome / Edge / Safari');
  const algorithm = response.getPublicKeyAlgorithm();
  if (algorithm !== -7) throw Error(`认证器返回的算法是 ${algorithm}，不是 ES256（P-256）`);
  await call('/register', { credentialId: b64url(cred.rawId), spki: b64url(response.getPublicKey()), algorithm, recovery: $('recovery').value.trim() || null });
  await loadConfig();
  await refreshFacts();
  setStatus(`passkey 已创建。反事实账户 ${state.cfg.state.account}（尚未部署）。`);
}

async function sign(step, extra = {}) {
  state.signed[step] = false;
  if (step === 'execute') {
    state.executePlanId = null;
    state.executeAction = null;
  }
  const prep = await call('/prepare', { step, ...extra });
  show('detail', { 即将用_passkey_签名: prep.summary });
  const cred = await navigator.credentials.get({
    publicKey: {
      challenge: fromHex(prep.challenge),
      rpId: state.cfg.rpId,
      allowCredentials: [{ type: 'public-key', id: fromB64url(state.cfg.state.passkey.credentialId) }],
      userVerification: 'required',
      timeout: 120000,
    },
  }).catch((e) => { throw webauthnError(e, 'passkey 签名'); });
  const r = cred.response;
  const out = await call('/assertion', {
    step, credentialId: b64url(cred.rawId), authenticatorData: b64url(r.authenticatorData), clientDataJSON: b64url(r.clientDataJSON), signature: b64url(r.signature),
  });
  state.signed[step] = true;
  const ready = assertionReadyToRelay(out, prep);
  if (step === 'execute') {
    state.executePlanId = ready.planId;
    state.executeAction = ready.action ?? 'ALLOWANCE';
  }
  show('detail', { 已签名: prep.summary, 断言与模拟: out, readyToRelay: ready.readyToRelay });
  setStatus(`断言通过本地校验，Nile 模拟成功（Energy ${out.energy}）${out.signatureWeight ? `，signatureWeight ${out.signatureWeight}/${out.threshold}` : ''}。${ready.readyToRelay && state.cfg.broadcastEnabled ? '可以中继广播。' : state.cfg.broadcastEnabled ? '' : '服务未开启广播，不会发送。'}`);
  return { planId: ready.planId, action: ready.action, readyToRelay: ready.readyToRelay, energy: out.energy, summary: prep.summary };
}

async function relayExecutePlan(planId) {
  const out = await call('/relay', { step: 'execute', planId });
  state.signed.execute = false;
  await loadConfig();
  show('detail', out);
  await refreshFacts();
  return out;
}

async function relay(step) {
  if (step === 'execute') {
    const out = await relayExecutePlan(state.executePlanId);
    const checks = out.checks ?? out.evidence ?? [];
    const failed = out.status !== 'SUCCESS' || checks.some((c) => !c.pass);
    setStatus(`execute${out.planId ? ` ${out.planId.slice(0, 8)}…` : ''}：${out.status}，txID ${out.txID}，Energy ${out.energy}`, failed);
    return out;
  }
  const out = await call('/relay', { step });
  state.signed[step] = false;
  await loadConfig();
  show('detail', out);
  await refreshFacts();
  const checks = out.checks ?? out.evidence ?? [];
  const failed = out.status !== 'SUCCESS' || checks.some((c) => !c.pass);
  setStatus(`${step}：${out.status}，txID ${out.txID}，Energy ${out.energy}`, failed);
  return out;
}

async function recheck(step) {
  const body = step === 'execute'
    ? { step, planId: state.executePlanId ?? state.cfg?.state?.executions?.at(-1)?.planId }
    : { step };
  const out = await call('/recheck', body);
  await loadConfig();
  show('detail', out);
  setStatus(`${step}：链上 ${out.chain}（txID ${out.txID}）`);
}

window.addEventListener('pagehide', () => {
  state.signed = {};
  state.pendingExternalPermitSig = null;
});
async function refreshV11Status() {
  const st = await call('/v11/register/status', {});
  show('v11-status', st);
  return st;
}

async function registerV11Slot(role, attachment) {
  if (!window.PublicKeyCredential) throw Error('这个浏览器不支持 WebAuthn');
  const cred = await navigator.credentials.create({
    publicKey: {
      rp: { id: state.cfg.rpId, name: 'SyncAccount Nile v1.1' },
      user: {
        id: crypto.getRandomValues(new Uint8Array(16)),
        name: `syncaccount-v11-${role}-${new Date().toISOString().slice(0, 10)}`,
        displayName: role === 'primary-windows-hello' ? '主 Passkey · Windows Hello' : '备用 Passkey · 安全密钥',
      },
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
      authenticatorSelection: {
        authenticatorAttachment: attachment,
        userVerification: 'required',
        residentKey: 'preferred',
        requireResidentKey: false,
      },
      attestation: 'none',
      timeout: 120000,
    },
  }).catch((e) => { throw webauthnError(e, `注册 ${role} `); });
  const response = cred.response;
  if (typeof response.getPublicKey !== 'function') throw Error('浏览器没有提供 getPublicKey()');
  const algorithm = response.getPublicKeyAlgorithm();
  if (algorithm !== -7) throw Error(`算法是 ${algorithm}，需要 ES256`);
  const out = await call('/v11/register/slot', {
    role,
    credentialId: b64url(cred.rawId),
    spki: b64url(response.getPublicKey()),
    algorithm,
    authenticatorAttachment: cred.authenticatorAttachment || attachment,
  });
  await refreshV11Status();
  await refreshV11AdoptStatus().catch(() => { /* adopt status optional */ });
  setStatus(`${role} 已登记公钥（signerId ${out.signerId}）。请再点「签名核对」完成一次本人验证。私钥未离开认证器。`);
}

async function proveV11Slot(role) {
  const prep = await call('/v11/register/prove-prepare', { role });
  const cred = await navigator.credentials.get({
    publicKey: {
      challenge: fromHex(prep.challenge),
      rpId: state.cfg.rpId,
      allowCredentials: [{ type: 'public-key', id: fromB64url(prep.credentialId) }],
      userVerification: 'required',
      timeout: 120000,
    },
  }).catch((e) => { throw webauthnError(e, `${role} 签名核对`); });
  const r = cred.response;
  const out = await call('/v11/register/prove-assert', {
    role,
    credentialId: b64url(cred.rawId),
    authenticatorData: b64url(r.authenticatorData),
    clientDataJSON: b64url(r.clientDataJSON),
    signature: b64url(r.signature),
  });
  await refreshV11Status();
  await refreshV11AdoptStatus().catch(() => { /* adopt status optional */ });
  setStatus(out.readyForCreate
    ? '主 Passkey 已注册并完成本人 UV 核对。A 是代理授权的恢复控制者。可运行：node scripts/nile-account-v11-create-draft.mjs --fill cache/nile-passkey-v11-registration.json'
    : `${role} 签名核对未达到创建门禁；请刷新主凭据状态。`);
}

$('register').addEventListener('click', () => withBusy(register));
$('reset').addEventListener('click', () => withBusy(async () => {
  await call('/reset', {});
  await loadConfig();
  setStatus('已放弃当前 passkey（本地状态已改名保留）。浏览器 / 系统里的 passkey 需要你自己删除。');
}));
$('v11-refresh').addEventListener('click', () => withBusy(refreshV11Status));
$('v11-register-hello').addEventListener('click', () => withBusy(() => registerV11Slot('primary-windows-hello', 'platform')));
$('v11-prove-hello').addEventListener('click', () => withBusy(() => proveV11Slot('primary-windows-hello')));
$('v11-clear').addEventListener('click', () => withBusy(async () => {
  await call('/v11/register/clear', {role:'primary-windows-hello'});
  await refreshV11Status();
  await refreshV11AdoptStatus().catch(() => { /* adopt status optional */ });
  setStatus('已清空主凭据的本地记录；历史备用记录保留，认证器内凭据未删除。');
}));

function renderV11CredentialWarning(st) {
  const el = $('v11-credential-warn');
  if (!el) return;
  if (st?.credentialsMismatch || st?.credentialsWarning) {
    el.hidden = false;
    el.textContent = st.credentialsWarning
      || '当前注册凭据与工作账户凭据不一致；签名使用工作账户凭据，不会自动替换。';
  } else {
    el.hidden = true;
    el.textContent = '';
  }
}

async function refreshV11AdoptStatus() {
  const st = await call('/v11/account/adopt-status', {});
  const view = {
    adopted: st.adopted,
    accountSource: st.accountSource,
    pinnedAccount: st.pinnedAccount,
    pinnedSignerId: st.pinnedSignerId,
    当前注册凭据: st.registrationCredential,
    工作账户凭据: st.workingCredential,
    credentialsAligned: st.credentialsAligned,
    credentialsMismatch: st.credentialsMismatch,
    credentialsWarning: st.credentialsWarning,
    feeLimitTrx: st.feeLimitTrx,
    feeLimitSun: st.feeLimitSun,
    instanceFile: st.instanceFile,
    factoryManifestFile: st.factoryManifestFile,
    note: st.note,
  };
  show('v11-adopt-status', view);
  renderV11CredentialWarning(st);
  if (st.credentialsMismatch) {
    setStatus(st.credentialsWarning || '注册凭据与工作账户凭据不一致', true);
  }
  return st;
}

async function adoptV11Account() {
  if (!window.confirm('确认接入已审阅 SyncAccount v1.1（TUXU…）？当前工作状态（含旧 TF2GG 账户）将归档保留，不会删除。此操作不签名、不广播 grant。')) {
    return;
  }
  const out = await call('/v11/account/adopt', { confirm: true });
  await refreshV11AdoptStatus();
  setStatus(out.message || (out.idempotent ? '已接入该 v1.1 账户' : '已接入 v1.1 账户'), false);
  await loadConfig();
  updateButtons();
}

async function fillAgentGrantDraft() {
  const draft = await call('/agent/grant-draft', {});
  if (draft.owner) $('agent-owner').value = draft.owner;
  if (draft.agentId) $('agent-id').value = draft.agentId;
  if (draft.recipient) $('agent-recipient').value = draft.recipient;
  if (draft.maxAmount) $('agent-max').value = draft.maxAmount;
  if (draft.validitySeconds) $('agent-validity').value = String(draft.validitySeconds);
  if (draft.expectedGrantId) $('agent-grant-id').value = String(draft.expectedGrantId);
  show('detail', {
    填入来源: draft.source,
    草稿状态: draft.status,
    原钱包A: draft.owner,
    agentId: draft.agentId,
    收款人B: draft.recipient,
    单笔上限: draft.maxAmount,
    有效秒数: draft.validitySeconds,
    epoch: draft.epoch,
    预期grantId: draft.expectedGrantId,
    代币: `${draft.token}（${draft.tokenHex41}）`,
    控制账户: draft.controller,
    费用上限: `${draft.feeLimitTrx} TRX（${draft.feeLimitSun} sun）`,
    说明: draft.note,
  });
  setStatus('已填入审阅稿固定参数；签名前请再核对完整摘要（含实际起止时间与 200 TRX 费用上限）', false);
}

$('v11-adopt-refresh')?.addEventListener('click', () => withBusy(refreshV11AdoptStatus));
$('v11-adopt')?.addEventListener('click', () => withBusy(adoptV11Account));
$('agent-fill-draft')?.addEventListener('click', () => withBusy(fillAgentGrantDraft));
$('sign-agent-grant').addEventListener('click', () => withBusy(() => sign('execute', {
  action: 'AGENT_GRANT',
  owner: $('agent-owner').value.trim(),
  agentId: $('agent-id').value.trim(),
  recipient: $('agent-recipient').value.trim(),
  maxAmount: $('agent-max').value.trim(),
  validitySeconds: Number($('agent-validity').value),
})));
$('sign-agent-revoke').addEventListener('click', () => withBusy(() => sign('execute', {
  action: 'AGENT_REVOKE',
  owner: $('agent-owner').value.trim(),
  grantId: $('agent-grant-id').value.trim(),
})));
$('sign-agent-revoke-all').addEventListener('click', () => withBusy(() => sign('execute', {
  action: 'AGENT_REVOKE_ALL',
  owner: $('agent-owner').value.trim(),
})));
$('relay-agent').addEventListener('click', () => withBusy(() => relay('execute')));
$('recheck-agent').addEventListener('click', () => withBusy(() => recheck('execute')));
for (const step of ['create', 'permit', 'execute']) $(`sign-${step}`).addEventListener('click', () => withBusy(() => sign(step)));
for (const step of ['create', 'fund', 'permit', 'execute']) {
  $(`relay-${step}`).addEventListener('click', () => withBusy(() => relay(step)));
  $(`recheck-${step}`).addEventListener('click', () => withBusy(() => recheck(step)));
}
const adminSigner = () => $('admin-signer').value.trim();
$('sign-add-signer').addEventListener('click', () => withBusy(() => sign('execute', { action: 'ADD_K1_SIGNER', signer: adminSigner(), weight: $('admin-weight').value })));
$('sign-remove-signer').addEventListener('click', () => withBusy(() => sign('execute', { action: 'REMOVE_K1_SIGNER', signer: adminSigner() })));
$('sign-set-threshold').addEventListener('click', () => withBusy(() => sign('execute', { action: 'SET_THRESHOLD', threshold: $('admin-threshold').value })));
$('relay-admin').addEventListener('click', () => withBusy(() => relay('execute')));
$('recheck-admin').addEventListener('click', () => withBusy(() => recheck('execute')));

async function ensureTronWeb() {
  // Already connected: do not call tron_requestAccounts again (TronLink would re-prompt every click).
  const existing = window.tronWeb;
  if (existing?.ready && existing.defaultAddress?.base58) return existing;
  setStatus('请在 TronLink 弹窗里连接本页（Wallet #3 / Nile）…');
  if (window.tronLink && typeof window.tronLink.request === 'function') {
    const r = await window.tronLink.request({ method: 'tron_requestAccounts' });
    if (r && r.code && r.code !== 200) throw Error('TronLink 未授权本页：' + (r.message ?? r.code));
  }
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    const tw = window.tronWeb;
    if (tw?.ready && tw.defaultAddress?.base58) return tw;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw Error('请先在 TronLink 解锁并授权本页（Nile）');
}

$('ext-status').addEventListener('click', () => withBusy(async () => {
  const out = await call('/external/status', { owner: $('ext-owner').value.trim() });
  if (out.owner) $('ext-owner').value = out.owner;
  if (out.owner) $('ext-transfer-owner').value = out.owner;
  show('detail', out);
  setStatus(`A=${out.owner}：第一层 ${out.layer1.allowance}；第二层 ${out.layer2.unlimited ? '无限' : out.layer2.amount}`);
  await refreshFacts();
}));

const unresolvedApproveTip = (txID, label, confirmButton) =>
  `${label}交易结果尚未确认。txID ${txID}：请按 txID 在 Nile 浏览器查链，出块后点「${confirmButton}」；结果确认前不要重新构建或再次发送`;

/**
 * A signs the server-built approve in TronLink; the server checks it and broadcasts it once. Returns the txID
 * only when the receipt is SUCCESS. UNKNOWN is never treated as failure: the user must look it up first.
 * The signed txID is shown immediately so a lost broadcast response still leaves a查链入口.
 */
async function signAndSendOwnerApprove(tw, next, broadcastPath, { label, confirmButton, rebuildButton }) {
  if (tw.defaultAddress.base58 !== next.callerMustBe) throw Error(`TronLink 当前地址是 ${tw.defaultAddress.base58}，需要原钱包 ${next.callerMustBe}`);
  if (!next.tx?.txID) throw Error(`${label}：服务没有返回未签名交易`);
  setStatus(next.sponsored
    ? `请在 TronLink 确认签名 ${next.display}（服务方已赞助资源；feeLimit 仍为执行上限）…`
    : `请在 TronLink 确认签名 ${next.display}（本地节点已构建好交易；Energy 为 0 会烧 TRX）…`);
  const unsigned = structuredClone(next.tx);
  delete unsigned.signature;
  const signed = await tw.trx.sign(unsigned);
  if (signed?.txID !== next.tx.txID || signed?.raw_data_hex !== next.tx.raw_data_hex) {
    throw Error('TronLink 返回的交易与准备的 approve 不一致，未广播');
  }
  if (!Array.isArray(signed.signature) || signed.signature.length !== 1) throw Error('TronLink 没有附带单签签名');
  const txID = signed.txID;
  show('detail', { prepared: next, txID, status: 'SIGNED_PENDING_BROADCAST' });
  setStatus(`已签名 txID ${txID}，正在经本地 Nile 节点广播 ${next.step}（等待出块可能要一分钟）…`);
  let sent;
  try {
    sent = await call(broadcastPath, { signed });
  } catch (e) {
    show('detail', { prepared: next, txID, status: 'BROADCAST_RESPONSE_LOST', error: errorText(e) });
    throw Error(`${unresolvedApproveTip(txID, label, confirmButton)}（${errorText(e)}）`);
  }
  const ret = sent.receipt?.status ?? 'UNKNOWN';
  show('detail', { prepared: next, txID: sent.txID ?? txID, receipt: sent.receipt });
  if (ret === 'UNKNOWN') throw Error(unresolvedApproveTip(sent.txID ?? txID, label, confirmButton) + (sent.receipt?.message ? `（${sent.receipt.message}）` : ''));
  if (ret !== 'SUCCESS') throw Error(`${label}交易已上链但执行失败（${ret}）。txID ${sent.txID ?? txID}；额度未改，可重新「${rebuildButton}」`);
  return sent.txID ?? txID;
}

$('ext-layer1').addEventListener('click', () => withBusy(async () => {
  // Connect wallet first. Build happens on our Nile host — TronLink only signs (its Nile node often returns Network Error).
  const tw = await ensureTronWeb();
  const prep = await call('/external/layer1-prepare', { owner: $('ext-owner').value.trim() });
  show('detail', prep);
  if (!prep.next) {
    setStatus(prep.message ?? '第一层已是最大值');
    return;
  }
  const txID = await signAndSendOwnerApprove(tw, prep.next, '/external/layer1-broadcast', {
    label: '第一层', confirmButton: '核对第一层链上额度', rebuildButton: '构建第一层 approve',
  });
  const out = await call('/external/layer1-confirm', { owner: $('ext-owner').value.trim() });
  show('detail', { txID, confirm: out });
  if (out.done) setStatus(`第一层已是 uint256.max（txID ${txID}）。可以准备第二层 PermitSingle。`);
  else if (out.next) setStatus(`第一层清零已上链。请再点一次「构建第一层 approve」设为 max。`);
  else setStatus(JSON.stringify(out));
  await refreshFacts();
}));

$('ext-layer1-confirm').addEventListener('click', () => withBusy(async () => {
  const out = await call('/external/layer1-confirm', { owner: $('ext-owner').value.trim() });
  show('detail', out);
  if (out.done) setStatus('第一层已是 uint256.max。');
  else if (out.next) setStatus(`第一层下一步：${out.next.display}。请再点“构建第一层 approve”。`);
  else setStatus(JSON.stringify(out));
  await refreshFacts();
}));

$('ext-permit-prepare').addEventListener('click', () => withBusy(async () => {
  const prep = await call('/external/permit-prepare', { owner: $('ext-owner').value.trim() });
  show('detail', prep);
  if (prep.done) {
    state.signed.externalPermit = false;
    setStatus(prep.message);
    return;
  }
  const tw = await ensureTronWeb();
  if (tw.defaultAddress.base58 !== prep.owner) throw Error(`TronLink 当前地址是 ${tw.defaultAddress.base58}，需要原钱包 ${prep.owner}`);
  const signFn = typeof tw.trx.signTypedData === 'function' ? 'signTypedData' : typeof tw.trx._signTypedData === 'function' ? '_signTypedData' : null;
  if (!signFn) throw Error('当前钱包没有 TIP-712 签名方法');
  setStatus('请在 TronLink 确认：授予 S 整个账户长期无限额度…');
  const signature = await tw.trx[signFn](prep.tron.domain, prep.tron.types, prep.tron.message);
  state.pendingExternalPermitSig = signature;
  state.signed.externalPermit = true;
  show('detail', { 已签名: prep.display, tron: prep.tron, signature });
  setStatus(`PermitSingle 已由 ${prep.owner} 签名。${state.cfg.broadcastEnabled ? '可以中继提交 permit。' : '服务未开启广播。'}`);
  updateButtons();
}));

$('ext-permit-relay').addEventListener('click', () => withBusy(async () => {
  if (!state.pendingExternalPermitSig) throw Error('先完成 PermitSingle 签名');
  const out = await call('/external/permit-relay', { signature: state.pendingExternalPermitSig });
  state.signed.externalPermit = false;
  state.pendingExternalPermitSig = null;
  show('detail', out);
  const failed = out.status !== 'SUCCESS' || (out.checks ?? []).some((c) => !c.pass);
  setStatus(`externalPermit：${out.status}，txID ${out.txID}，Energy ${out.energy}`, failed);
  await loadConfig();
  await refreshFacts();
}));

$('sign-external-transfer').addEventListener('click', () => withBusy(() => sign('execute', {
  action: 'EXTERNAL_ALLOWANCE_TRANSFER',
  owner: $('ext-transfer-owner').value.trim() || $('ext-owner').value.trim(),
  recipient: $('ext-recipient').value.trim(),
  amount: $('ext-amount').value.trim(),
})));
$('relay-external-transfer').addEventListener('click', () => withBusy(() => relay('execute')));
$('recheck-external-transfer').addEventListener('click', () => withBusy(() => recheck('execute')));

function setDirectAuthStatus(text, isError = false) {
  const el = $('direct-auth-status');
  if (el) {
    el.textContent = `授权状态：${text}`;
    el.className = isError ? 'error' : 'note';
  }
}

function setDirectTransferStatus(text, isError = false) {
  const el = $('direct-transfer-status');
  if (el) {
    el.textContent = `转账状态：${text}`;
    el.className = isError ? 'error' : 'note';
  }
}

function lockDirectInputs(on) {
  state.directInputsLocked = on;
  updateButtons();
}

async function refreshDirectAuthLabel() {
  try {
    const st = await call('/direct/status', { owner: $('direct-owner').value.trim() });
    if (st.owner) $('direct-owner').value = st.owner;
    setDirectAuthStatus(st.isMax ? `已开通（allowance = max；A 余额 ${st.ownerUsdt}）` : `未开通（allowance = ${st.allowance}；A 余额 ${st.ownerUsdt}）`);
    return st;
  } catch {
    setDirectAuthStatus('未能读取');
    return null;
  }
}

// One business request = one requestId, kept across reloads; the server returns the same task for it.
const SPONSOR_RECORD_KEY = 'nile-passkey.directSponsor';
const DIRECT_WAIT_MS = 5000;
const DIRECT_MAX_ROUNDS = 40;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function loadSponsorRecord() {
  try {
    const r = JSON.parse(localStorage.getItem(SPONSOR_RECORD_KEY) ?? 'null');
    return r && typeof r.requestId === 'string' && (r.mode === 'grant' || r.mode === 'revoke') ? r : null;
  } catch {
    return null;
  }
}
const saveSponsorRecord = (r) => localStorage.setItem(SPONSOR_RECORD_KEY, JSON.stringify(r));
const clearSponsorRecord = () => localStorage.removeItem(SPONSOR_RECORD_KEY);

function sponsorRecordFor(owner, mode) {
  const r = loadSponsorRecord();
  if (r && r.mode === mode && (!owner || !r.owner || r.owner === owner)) return r;
  const fresh = { owner, mode, requestId: crypto.randomUUID(), sponsorId: null };
  saveSponsorRecord(fresh);
  return fresh;
}

function showSponsorView(view, label) {
  if (!view) return;
  setDirectAuthStatus(sponsorStageText(view), view.approvalState === 'FAILED');
  show('detail', {
    阶段: sponsorStageText(view),
    授权状态: view.approvalState,
    资源状态: view.resourceState,
    资源是否满足: view.resourcesSufficient ?? null,
    带宽模式: view.bandwidthMode ?? null,
    任务保留至: view.holdExpiresAt ? new Date(view.holdExpiresAt).toLocaleString() : null,
    资源缺口: view.shortfall ?? view.resourceStatus?.shortfall ?? null,
    资源回收中: !!view.reclaiming,
    本次操作: view.next?.display ?? label ?? null,
    资源检查: view.resourceStatus ?? null,
    委托确认中: view.pending ?? null,
    费用: view.settlement ?? null,
    未使用免费带宽: view.settlement?.freeBandwidthUnused ?? null,
    sponsorId: view.sponsorId,
    交易: view.operations ?? [],
  });
}

/** A signs the recorded approve in TronLink (unchanged bytes, one signature). */
async function signOwnerApprove(tw, next) {
  if (tw.defaultAddress.base58 !== next.callerMustBe) throw Error(`TronLink 当前地址是 ${tw.defaultAddress.base58}，需要原钱包 ${next.callerMustBe}`);
  if (!next.tx?.txID) throw Error('服务没有返回未签名交易');
  const unsigned = structuredClone(next.tx);
  delete unsigned.signature;
  const signed = await tw.trx.sign(unsigned);
  if (signed?.txID !== next.tx.txID || signed?.raw_data_hex !== next.tx.raw_data_hex) throw Error('TronLink 返回的交易与准备的 approve 不一致，未广播');
  if (!Array.isArray(signed.signature) || signed.signature.length !== 1) throw Error('TronLink 没有附带单签签名');
  return signed;
}

/**
 * One click for grant (清零 → max when needed) or revoke: prepare with the stable requestId → R tops up A's
 * resources → TronLink signs → server stores and broadcasts once → confirm. A reload resumes the same task.
 */
async function runDirectApprove(mode) {
  const labels = mode === 'revoke'
    ? { done: '已撤销（allowance = 0）', button: '撤销长期授权' }
    : { done: '已开通', button: '服务方提供资源并开通长期授权' };
  lockDirectInputs(true);
  try {
    setDirectAuthStatus('连接 TronLink…');
    const tw = await ensureTronWeb();
    const owner = $('direct-owner').value.trim();
    let rec = sponsorRecordFor(owner, mode);
    for (let round = 0; round < DIRECT_MAX_ROUNDS; round += 1) {
      setDirectAuthStatus(sponsorStageText(null));
      setStatus(mode === 'revoke' ? '正在检查 A 的资源并准备撤销…' : '正在检查 A 的资源，服务方按需委托能量／带宽…');
      const view = await call('/direct/approve-prepare', { owner, mode, requestId: rec.requestId });
      if (view.owner) $('direct-owner').value = view.owner;
      if (view.sponsorId && view.sponsorId !== rec.sponsorId) saveSponsorRecord((rec = { ...rec, owner: view.owner ?? owner, sponsorId: view.sponsorId }));
      showSponsorView(view);
      const action = nextDirectAction(view);
      if (action.kind === 'conflict') {
        const c = action.conflict;
        if (c.mode === mode && c.requestId) {
          saveSponsorRecord((rec = { ...rec, requestId: c.requestId, sponsorId: c.sponsorId }));
          setStatus(`继续 A 未完成的任务 ${c.sponsorId.slice(0, 8)}…`);
          continue;
        }
        throw Error(action.message);
      }
      if (action.kind === 'done') {
        clearSponsorRecord();
        setDirectAuthStatus(sponsorStageText({ ...view, stage: 'COMPLETED', mode }));
        setStatus(view.message ?? (mode === 'revoke' ? '长期授权已撤销。' : '长期授权已开通，以后可直接使用 passkey 确认转账；日常资源由中继地址承担。'));
        await refreshFacts();
        return;
      }
      if (action.kind === 'new-request') {
        clearSponsorRecord();
        throw Error(`${action.message}；请再点「${labels.button}」重新发起`);
      }
      if (action.kind === 'waiting-capacity') {
        setStatus(action.message);
        return;
      }
      if (action.kind === 'wait') {
        setStatus(action.reason === 'activate'
          ? `服务方激活 A 确认中（${(action.pending ?? []).map((p) => p.txID).join(', ')}），按原 txID 查链，不会重复激活…`
          : action.reason === 'delegate'
            ? `服务方委托资源的交易确认中（${(action.pending ?? []).map((p) => p.txID).join(', ')}），按原 txID 查链，不会重复委托…`
            : '授权交易确认中，按原 txID 查链…');
        await sleep(DIRECT_WAIT_MS);
        continue;
      }
      if (action.kind === 'reprepare') continue;
      if (action.kind !== 'sign') throw Error(action.message);

      const next = action.next;
      let signed = null;
      if (!action.alreadySigned) {
        setDirectAuthStatus(`等待钱包签名：${next.display}`);
        setStatus(`请在 TronLink 勾选「信任该合约并授权默认值」后确认（${next.display}）…`);
        try {
          signed = await signOwnerApprove(tw, next);
        } catch (e) {
          if (isWalletRejection(e)) {
            const cancelled = await call('/direct/sponsor-cancel', { sponsorId: rec.sponsorId, reason: 'owner declined in TronLink' }).catch(() => null);
            clearSponsorRecord();
            if (cancelled) showSponsorView(cancelled);
            throw Error(`已在 TronLink 拒绝签名；任务已取消${cancelled?.reclaiming || cancelled?.resourceState === 'RECLAIMING' ? '，服务方正在回收资源' : ''}`);
          }
          throw e;
        }
        show('detail', { prepared: next, txID: signed.txID, status: 'SIGNED_PENDING_BROADCAST' });
      }
      setDirectAuthStatus('授权确认中');
      setStatus(`已签名 txID ${next.tx.txID}，正在复核资源并经本地 Nile 节点广播（等待出块可能要一分钟）…`);
      let sent;
      try {
        sent = await call('/direct/approve-broadcast', { sponsorId: rec.sponsorId, operationId: next.operationId, signed });
      } catch (e) {
        throw Error(`${unresolvedApproveTip(next.tx.txID, '直接授权', '查询交易状态')}（${errorText(e)}）`);
      }
      showSponsorView(sent);
      const outcome = interpretDirectBroadcast(sent);
      if (outcome.kind === 'resign') {
        setStatus(`${outcome.message ?? 'approve 未上链'}；重新构建后请再签名（资源复用）`);
        continue;
      }
      if (outcome.kind === 'waiting-capacity') {
        setStatus(outcome.message);
        return;
      }
      if (outcome.kind === 'wait-resources') {
        setStatus(outcome.message);
        await sleep(DIRECT_WAIT_MS);
        continue;
      }
      if (outcome.kind === 'unresolved') throw Error(unresolvedApproveTip(outcome.txID, '直接授权', '查询交易状态') + (outcome.message ? `（${outcome.message}）` : ''));
      if (outcome.kind === 'failed') throw Error(`直接授权交易已上链但执行失败。txID ${outcome.txID}；额度未改，可重新「${labels.button}」`);

      const confirmed = await call('/direct/approve-confirm', { sponsorId: rec.sponsorId });
      showSponsorView(confirmed);
      const step = interpretDirectApproveConfirm(confirmed);
      if (step.opened || step.revoked) {
        clearSponsorRecord();
        setDirectAuthStatus(sponsorStageText(confirmed));
        const burn = confirmed.burnProblem ? `（注意：${confirmed.burnProblem}）` : '';
        setStatus(`${mode === 'revoke' ? '长期授权已撤销。' : '长期授权已开通，以后可直接使用 passkey 确认转账；日常资源由中继地址承担。'}${burn}`);
        await refreshFacts();
        return;
      }
      if (step.continueLoop) continue;
      if (step.unresolved) throw Error(unresolvedDirectApproveTip(confirmed.last));
      throw Error(step.message ?? confirmed.message ?? `${labels.button}未完成`);
    }
    throw Error(`仍在确认中；稍后再点「${labels.button}」会继续同一任务（不会重复委托或重复广播）`);
  } finally {
    lockDirectInputs(false);
  }
}

const enableDirectAllowance = () => runDirectApprove('grant');
const revokeDirectAllowance = () => runDirectApprove('revoke');

async function queryDirectStatus() {
  setDirectAuthStatus('查询中…');
  const rec = loadSponsorRecord();
  try {
    const confirmed = await call('/direct/approve-confirm', rec?.sponsorId ? { sponsorId: rec.sponsorId } : {});
    if (confirmed.sponsorId) showSponsorView(confirmed);
    else show('detail', confirmed);
    const tip = unresolvedDirectApproveTip(confirmed.last);
    if (tip) {
      setDirectAuthStatus(`确认中（txID ${confirmed.last.txID}）`, true);
      setStatus(tip, true);
    } else {
      if (confirmed.done) clearSponsorRecord();
      const st = await refreshDirectAuthLabel();
      setStatus(confirmed.message ?? (st?.isMax ? '长期授权已开通。' : `额度 ${confirmed.allowance ?? st?.allowance}`));
    }
  } catch (e) {
    if (/no direct approve has been broadcast/i.test(e?.message ?? '')) {
      await refreshDirectAuthLabel();
      setStatus('尚无已广播的直接授权交易。');
      return;
    }
    throw e;
  }
  await refreshFacts();
}

/** Page load: resume the stored task by sponsorId (read only; the user clicks the same button to continue). */
async function restoreSponsorTask() {
  const rec = loadSponsorRecord();
  if (!rec?.sponsorId) return false;
  let view;
  try {
    view = await call('/direct/sponsor-status', { sponsorId: rec.sponsorId });
  } catch {
    clearSponsorRecord();
    return false;
  }
  showSponsorView(view);
  const action = nextDirectAction(view);
  if (action.kind === 'done' || action.kind === 'new-request') {
    clearSponsorRecord();
    if (view.reclaiming) setStatus(`上次任务${sponsorStageText(view)}`);
    return view.reclaiming;
  }
  const button = rec.mode === 'revoke' ? '撤销长期授权' : '服务方提供资源并开通长期授权';
  setStatus(`有未完成的任务（${sponsorStageText(view)}）：点「${button}」继续同一任务，不会重复委托或重复广播`);
  return true;
}

/** One-click transfer: one prepare+passkey+simulate plan, then relay that same planId. */
async function confirmDirectTransfer() {
  lockDirectInputs(true);
  const terms = {
    action: 'DIRECT_ALLOWANCE_TRANSFER',
    owner: $('direct-owner').value.trim(),
    recipient: $('direct-recipient').value.trim(),
    amount: $('direct-amount').value.trim(),
  };
  try {
    if (!terms.owner || !terms.recipient || !terms.amount) throw Error('请填写原钱包 A、收款人 B 和金额');
    setDirectTransferStatus('正在读取余额和额度、准备操作…');
    setStatus('正在准备 DIRECT_ALLOWANCE_TRANSFER…');
    setDirectTransferStatus('请完成 passkey 验证…');
    const signed = await sign('execute', terms);
    if (!signed?.readyToRelay || !signed.planId) throw Error('本次计划尚未完成签名和模拟，未广播');
    if (signed.action !== 'DIRECT_ALLOWANCE_TRANSFER') throw Error(`返回的计划类型不正确：${signed.action}`);
    setDirectTransferStatus('正在广播…');
    setStatus(`正在中继 planId ${signed.planId.slice(0, 8)}…`);
    const out = await relayExecutePlan(signed.planId);
    const checks = out.checks ?? out.evidence ?? [];
    if (out.status === 'UNKNOWN' || (out.txID && !['SUCCESS', 'FAILED', 'REFUSED'].includes(out.status))) {
      setDirectTransferStatus(`确认中（txID ${out.txID}）`, true);
      setStatus(`划转结果尚未确认。txID ${out.txID}：请查链，确认前不要重新签名或再次广播`, true);
      show('detail', out);
      return out;
    }
    const failed = out.status !== 'SUCCESS' || checks.some((c) => !c.pass);
    if (failed) {
      setDirectTransferStatus(`失败（${out.status}）`, true);
      setStatus(`划转 ${out.status}，txID ${out.txID}`, true);
      show('detail', out);
      return out;
    }
    const success = formatDirectTransferSuccess({
      amountText: out.amount ?? `${terms.amount}（最小单位）`,
      owner: out.owner ?? terms.owner,
      recipient: out.recipient ?? terms.recipient,
      txID: out.txID,
    });
    show('detail', { ...success, evidence: out.evidence });
    setDirectTransferStatus(`成功 · ${success.已转出} → ${success.收款人}`);
    setStatus(`已转出 ${success.已转出}；来源 ${success.来源}；收款人 ${success.收款人}；交易 ${success.交易}`);
    return out;
  } catch (e) {
    setDirectTransferStatus(errorText(e), true);
    throw e;
  } finally {
    lockDirectInputs(false);
  }
}

function applyDirectRecovery(facts) {
  const approveTip = unresolvedDirectApproveTip(facts?.directApproveTx ?? state.cfg?.state?.directApproveTx);
  if (approveTip) {
    setDirectAuthStatus(`确认中（txID ${facts.directApproveTx.txID}）`, true);
    setStatus(approveTip, true);
    show('detail', { lastApprove: facts.directApproveTx });
    return true;
  }
  const open = (facts?.executions ?? []).find(
    (x) => x.action === 'DIRECT_ALLOWANCE_TRANSFER' && x.txID && !['SUCCESS', 'FAILED', 'REFUSED'].includes(x.status),
  );
  const transferTip = unresolvedDirectTransferTip(open);
  if (transferTip) {
    setDirectTransferStatus(`确认中（txID ${open.txID}）`, true);
    setStatus(transferTip, true);
    show('detail', open);
    return true;
  }
  return false;
}

$('enable-direct').addEventListener('click', () => withBusy(enableDirectAllowance));
$('direct-revoke').addEventListener('click', () => withBusy(revokeDirectAllowance));
$('direct-query-status').addEventListener('click', () => withBusy(queryDirectStatus));
$('confirm-direct-transfer').addEventListener('click', () => withBusy(confirmDirectTransfer));
$('refresh').addEventListener('click', () => withBusy(async () => {
  const facts = await refreshFacts();
  await refreshDirectAuthLabel();
  if (!(await restoreSponsorTask()) && !applyDirectRecovery(facts)) setStatus('已重新读取。');
}));

(async () => {
  try {
    if (location.hostname !== 'localhost') throw Error(`请用 ${location.protocol}//localhost:${location.port}/ 打开本页（WebAuthn 不接受 IP 地址作为 rpId）`);
    $('authenticator').textContent = await detectAuthenticators();
    await loadConfig();
    const facts = await refreshFacts();
    await refreshDirectAuthLabel();
    if (!(await restoreSponsorTask()) && !applyDirectRecovery(facts)) setStatus('已读取。');
  } catch (e) {
    setStatus(errorText(e), true);
  }
  updateButtons();
})();
