// Browser-only page script for the vault setup window (served by local-wallet-setup-vault-web.mjs as an ES module;
// the page has no inline script). The private key, PRF outputs, recovery key and the decrypted key used for the unlock
// proofs stay in this page; requests carry only A's address, WebAuthn responses without extension outputs, the
// envelope (ciphertext + public metadata) and signatures. Secrets are dropped on success, cancel, error and pagehide
// (best effort: JS strings such as the typed key cannot be zeroed).
import * as ethers from './ethers.min.js';
import {
  RECOVERY_KEY_BYTES,
  bytesToHex,
  createVault,
  envelopePrfInput,
  hexToBytes,
  newRecoveryKey,
  unlockWithPasskey,
  unlockWithRecovery,
  wipe,
} from './local-wallet-vault-browser.mjs';
import { buildPrfGetExtension, newPrfInput, prfOutputBytes } from './local-wallet-prf.mjs';
import { ownerOfPrivateKey, signSetupProofChecked } from './local-wallet-vault-setup-proof.mjs';

const CSRF_HEADER = 'x-csrf-token';
const SECP256K1_N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;
const PANELS = ['panel-boot', 'panel-key', 'panel-confirm', 'panel-passkey', 'panel-verify', 'panel-recovery', 'panel-recovery-check', 'panel-commit', 'panel-resume', 'panel-done'];
const $ = (id) => document.getElementById(id);

const state = {
  csrf: '', keyHex: null, owner: null, username: '', vaultId: '', rpId: '', credentialId: '', envelope: null, recoveryKey: null,
};

const fail = (code, message) => Object.assign(new Error(message), { code });
const setPhase = (t) => { $('phase').textContent = t; };
const setMsg = (t, cls) => { const el = $('msg'); el.textContent = t || ''; el.className = cls || 'note'; };
const show = (id) => { for (const p of PANELS) $(p).hidden = p !== id; };
const showError = (e) => setMsg((e?.code ? `[${e.code}] ` : '') + (e?.message || String(e)), 'err');

function clearInputs() {
  for (const id of ['key1', 'key2', 'recovery-input']) $(id).value = '';
  $('recovery-display').textContent = '';
}

function clearSecrets() {
  state.keyHex = null;
  if (state.recoveryKey) wipe(state.recoveryKey);
  state.recoveryKey = null;
  state.envelope = null;
  clearInputs();
}

async function api(path, body) {
  const r = await fetch(path, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json', [CSRF_HEADER]: state.csrf },
    body: JSON.stringify(body || {}),
  });
  const text = await r.text();
  let data = {};
  try { data = text ? JSON.parse(text) : {}; } catch { data = { message: text || r.statusText }; }
  if (!r.ok) throw fail(data.code || `HTTP_${r.status}`, data.message || `HTTP ${r.status}`);
  return data;
}

// ---------------------------------------------------------------- WebAuthn JSON <-> binary

function b64urlToBytes(s) {
  const b64 = String(s).replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

function bytesToB64url(buf) {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function creationOptions(json) {
  return {
    ...json,
    challenge: b64urlToBytes(json.challenge),
    user: { ...json.user, id: b64urlToBytes(json.user.id) },
    excludeCredentials: (json.excludeCredentials || []).map((c) => ({ ...c, type: 'public-key', id: b64urlToBytes(c.id) })),
    extensions: { ...(json.extensions || {}), prf: {} },
  };
}

function requestOptions(json, prfInput) {
  return {
    challenge: b64urlToBytes(json.challenge),
    timeout: json.timeout,
    rpId: json.rpId,
    userVerification: json.userVerification,
    allowCredentials: (json.allowCredentials || []).map((c) => ({ type: 'public-key', id: b64urlToBytes(c.id), transports: c.transports })),
    extensions: buildPrfGetExtension(prfInput),
  };
}

/** Registration response as JSON; extension outputs are never posted. */
function registrationJSON(cred) {
  const r = cred.response;
  return {
    id: cred.id,
    rawId: bytesToB64url(cred.rawId),
    type: cred.type,
    response: {
      clientDataJSON: bytesToB64url(r.clientDataJSON),
      attestationObject: bytesToB64url(r.attestationObject),
      transports: typeof r.getTransports === 'function' ? r.getTransports() : [],
    },
    clientExtensionResults: {},
    authenticatorAttachment: cred.authenticatorAttachment || undefined,
  };
}

/** Assertion response as JSON; the PRF result stays in this page. */
function assertionJSON(cred) {
  const r = cred.response;
  return {
    id: cred.id,
    rawId: bytesToB64url(cred.rawId),
    type: cred.type,
    response: {
      clientDataJSON: bytesToB64url(r.clientDataJSON),
      authenticatorData: bytesToB64url(r.authenticatorData),
      signature: bytesToB64url(r.signature),
      userHandle: r.userHandle ? bytesToB64url(r.userHandle) : undefined,
    },
    clientExtensionResults: {},
    authenticatorAttachment: cred.authenticatorAttachment || undefined,
  };
}

const webauthnError = (e) => (e?.name === 'NotAllowedError' || e?.name === 'AbortError'
  ? fail('WEBAUTHN_CANCELLED', '通行密钥操作已取消或超时；可以重试这一步')
  : e);

/** get() with PRF on `prfInput` by the credential registered here; returns the 32-byte output and the stripped response. */
async function getWithPrf(optionsJSON, prfInput) {
  let cred;
  try {
    cred = await navigator.credentials.get({ publicKey: requestOptions(optionsJSON, prfInput) });
  } catch (e) {
    throw webauthnError(e);
  }
  if (!cred) throw fail('WEBAUTHN_CANCELLED', '通行密钥操作已取消');
  if (cred.id !== state.credentialId) throw fail('WRONG_CREDENTIAL', '使用的不是刚注册的通行密钥');
  const ext = cred.getClientExtensionResults();
  let prf;
  try {
    prf = prfOutputBytes(ext);
  } catch {
    throw fail('PRF_UNAVAILABLE', '该通行密钥没有返回 32 字节 PRF 结果；不能创建加密金库，也不会改用其它数据代替。未提交金库和配置；系统中可能已创建通行密钥（请在系统或密码管理器中自行删除）');
  } finally {
    const first = ext?.prf?.results?.first;
    if (first instanceof ArrayBuffer) new Uint8Array(first).fill(0);
    else if (ArrayBuffer.isView(first)) new Uint8Array(first.buffer, first.byteOffset, first.byteLength).fill(0);
  }
  return { prf, response: assertionJSON(cred) };
}

// ---------------------------------------------------------------- key / recovery key text

function normalizeKey(input) {
  const s = String(input ?? '').trim().replace(/^0x/i, '');
  if (!/^[0-9a-fA-F]{64}$/.test(s)) throw fail('KEY_FORMAT', '私钥格式不正确：需要 64 个十六进制字符（可带 0x 前缀）');
  const k = BigInt(`0x${s}`);
  if (k === 0n || k >= SECP256K1_N) throw fail('KEY_RANGE', '私钥数值不在 secp256k1 有效范围内');
  return s.toLowerCase();
}

const formatRecoveryKey = (bytes) => bytesToHex(bytes).match(/.{4}/g).join('-');

function parseRecoveryKey(text) {
  const s = String(text ?? '').replace(/[\s-]/g, '').toLowerCase();
  if (!new RegExp(`^[0-9a-f]{${RECOVERY_KEY_BYTES * 2}}$`).test(s)) throw fail('RECOVERY_FORMAT', `恢复密钥应为 ${RECOVERY_KEY_BYTES * 2} 个十六进制字符`);
  return hexToBytes(s);
}

const deriveOwner = (hex) => ownerOfPrivateKey(ethers, hex);
const unlockOpts = () => ({
  trusted: { vaultId: state.vaultId, rpId: state.rpId, credentialId: state.credentialId },
  deriveOwner,
  expectedOwner: state.owner,
});

// ---------------------------------------------------------------- steps

function step(button, phase, fn) {
  $(button).onclick = async () => {
    setMsg('');
    $(button).disabled = true;
    try {
      if (phase) setPhase(phase);
      await fn();
    } catch (e) {
      showError(e);
    } finally {
      $(button).disabled = false;
    }
  };
}

step('btn-derive', '核对地址', async () => {
  try {
    const first = normalizeKey($('key1').value);
    const second = normalizeKey($('key2').value);
    if (first !== second) throw fail('CONFIRM_MISMATCH', '两次输入的私钥不一致');
    state.username = $('username').value.trim();
    if (!/^[A-Za-z0-9_-]{3,32}$/.test(state.username)) throw fail('USERNAME_FORMAT', '用户名须为 3–32 位字母、数字、_ 或 -');
    state.keyHex = first;
    state.owner = deriveOwner(first);
  } finally {
    $('key1').value = '';
    $('key2').value = '';
  }
  $('confirm-addr').textContent = state.owner.base58;
  setPhase('确认钱包地址');
  show('panel-confirm');
});

$('btn-back').onclick = () => {
  clearSecrets();
  setMsg('已返回；请重新输入私钥。');
  setPhase('输入私钥');
  show('panel-key');
};

step('btn-owner', '核对 Nile 账户', async () => {
  const data = await api('/setup/vault/owner', { ownerHex41: state.owner.hex41, username: state.username });
  if (data.ownerBase58 !== state.owner.base58) throw fail('OWNER_MISMATCH', '服务端确认的地址与本页推导的地址不一致');
  state.vaultId = data.vaultId;
  state.rpId = data.rpId;
  setPhase('注册通行密钥');
  $('btn-encrypt').disabled = true;
  show('panel-passkey');
});

step('btn-register', '注册通行密钥', async () => {
  const { options } = await api('/setup/vault/register/options', {});
  let cred;
  try {
    cred = await navigator.credentials.create({ publicKey: creationOptions(options) });
  } catch (e) {
    throw webauthnError(e);
  }
  if (!cred) throw fail('WEBAUTHN_CANCELLED', '通行密钥注册已取消');
  const prfReported = cred.getClientExtensionResults()?.prf?.enabled;
  if (prfReported === false) {
    throw fail('PRF_UNSUPPORTED', '该通行密钥不支持 PRF；未提交金库和配置；系统中可能已创建通行密钥（请在系统或密码管理器中自行删除），再换用支持 PRF 的凭据提供方或安全密钥');
  }
  const data = await api('/setup/vault/register/verify', { response: registrationJSON(cred) });
  state.credentialId = data.credentialId;
  setMsg(prfReported === true
    ? '通行密钥已注册，并报告支持 PRF（尚未保存）。下一步实际求值 PRF 并加密私钥。'
    : '通行密钥已注册，但未报告是否支持 PRF（尚未保存）。下一步实际求值 PRF；取不到 32 字节结果即停止。', 'ok');
  setTimeout(() => { $('btn-encrypt').disabled = false; }, 0);
});

step('btn-encrypt', '加密私钥', async () => {
  if (!state.keyHex) throw fail('STEP_ORDER', '私钥已从本页清除；请取消后重新开始');
  if (state.recoveryKey) wipe(state.recoveryKey);
  state.recoveryKey = null;
  state.envelope = null;
  const { options } = await api('/setup/vault/assert/options', { purpose: 'PRF_CREATE' });
  const prfInput = newPrfInput();
  const { prf, response } = await getWithPrf(options, prfInput);
  try {
    await api('/setup/vault/assert/verify', { purpose: 'PRF_CREATE', response });
    const recoveryKey = newRecoveryKey();
    try {
      state.envelope = await createVault({
        privateKeyHex: state.keyHex, prfInput, prfOutput: prf, recoveryKey,
        vaultId: state.vaultId, rpId: state.rpId, credentialId: state.credentialId,
        deriveOwner, expectedOwner: state.owner,
      });
    } catch (e) {
      wipe(recoveryKey);
      throw e;
    }
    state.recoveryKey = recoveryKey;
  } finally {
    wipe(prf);
  }
  await api('/setup/vault/envelope', { envelope: state.envelope });
  state.keyHex = null;
  setPhase('验证解锁');
  show('panel-verify');
});

step('btn-verify-passkey', '验证通行密钥解锁', async () => {
  const { message, options } = await api('/setup/vault/proof/options', { kind: 'passkey' });
  const { prf, response } = await getWithPrf(options, envelopePrfInput(state.envelope));
  let signature;
  try {
    const { privateKeyHex } = await unlockWithPasskey(state.envelope, prf, unlockOpts());
    signature = signSetupProofChecked(ethers, privateKeyHex, message, { kind: 'passkey', origin: location.origin, nowMs: Date.now() });
  } finally {
    wipe(prf);
  }
  await api('/setup/vault/proof/verify', { kind: 'passkey', signature, response });
  $('recovery-display').textContent = formatRecoveryKey(state.recoveryKey);
  $('backup-saved').checked = false;
  $('btn-recovery-next').disabled = true;
  setPhase('保存恢复密钥');
  show('panel-recovery');
});

$('backup-saved').onchange = () => { $('btn-recovery-next').disabled = !$('backup-saved').checked; };
$('btn-recovery-next').onclick = () => {
  $('recovery-display').textContent = '';
  $('recovery-input').value = '';
  setMsg('');
  setPhase('核对恢复密钥');
  show('panel-recovery-check');
};
$('btn-recovery-show').onclick = () => {
  $('recovery-input').value = '';
  if (!state.recoveryKey) return;
  $('recovery-display').textContent = formatRecoveryKey(state.recoveryKey);
  $('backup-saved').checked = false;
  $('btn-recovery-next').disabled = true;
  setPhase('保存恢复密钥');
  show('panel-recovery');
};

step('btn-verify-recovery', '核对恢复密钥', async () => {
  let typed;
  try {
    typed = parseRecoveryKey($('recovery-input').value);
  } finally {
    $('recovery-input').value = '';
  }
  try {
    const { message } = await api('/setup/vault/proof/options', { kind: 'recovery' });
    let signature;
    try {
      const { privateKeyHex } = await unlockWithRecovery(state.envelope, typed, unlockOpts());
      signature = signSetupProofChecked(ethers, privateKeyHex, message, { kind: 'recovery', origin: location.origin, nowMs: Date.now() });
    } catch (e) {
      throw e?.code === 'DECRYPT_FAILED' ? fail('RECOVERY_MISMATCH', '恢复密钥不正确；请核对抄写内容，或重新显示后再抄一遍') : e;
    }
    await api('/setup/vault/proof/verify', { kind: 'recovery', signature });
  } finally {
    wipe(typed);
  }
  wipe(state.recoveryKey);
  state.recoveryKey = null;
  $('backup-confirm').checked = false;
  $('btn-commit').disabled = true;
  setPhase('保存设置');
  show('panel-commit');
});

$('backup-confirm').onchange = () => { $('btn-commit').disabled = !$('backup-confirm').checked; };

const finish = (data, text) => {
  clearSecrets();
  setPhase('设置完成');
  $('done-text').textContent = text(data);
  show('panel-done');
  setTimeout(() => api('/setup/shutdown', {}).catch(() => {}), 800);
};

step('btn-commit', '保存设置', async () => {
  const data = await api('/setup/vault/commit', { backupConfirmed: $('backup-confirm').checked === true });
  finish(data, (d) => `已为 ${d.owner} 创建加密金库（${d.status}）。服务保持锁定。`);
});

step('btn-resume', '继续保存', async () => {
  const data = await api('/setup/vault/resume', {});
  finish(data, (d) => `已完成 ${d.owner} 的金库设置（${d.status}）。服务保持锁定。`);
});

async function cancel() {
  clearSecrets();
  setPhase('已取消');
  setMsg('已取消。保存前不会写入金库文件、数据库或 .env；已在设备上创建的通行密钥可在系统设置中删除。');
  show('panel-boot');
  try { await api('/setup/cancel', {}); } catch { /* closing */ }
}
for (const b of document.querySelectorAll('.btn-cancel')) b.onclick = cancel;
addEventListener('pagehide', clearSecrets);

async function boot() {
  try {
    if (location.hostname !== 'localhost' && location.protocol !== 'https:') {
      throw fail('WRONG_HOST', '请用终端给出的完整链接打开（http://localhost:端口，或配置的 https 域名）');
    }
    if (!window.PublicKeyCredential || !globalThis.crypto?.subtle) throw fail('UNSUPPORTED', '此浏览器不支持通行密钥或 WebCrypto');
    const params = new URLSearchParams(String(location.hash || '').replace(/^#/, ''));
    const token = params.get('token') || '';
    history.replaceState(null, '', location.pathname + location.search);
    if (!token) throw fail('NO_TOKEN', '地址里没有一次性设置凭证。请复制终端里包含 #token= 的完整链接重新打开');
    const data = await api('/setup/session', { token });
    state.csrf = data.csrfToken;
    state.rpId = data.rpId;
    if (location.hostname !== data.rpId && !location.hostname.endsWith(`.${data.rpId}`)) {
      throw fail('WRONG_HOST', `通行密钥绑定 ${data.rpId}；请用终端给出的完整链接打开`);
    }
    if (data.mode === 'RESUME') {
      $('resume-addr').textContent = `${data.resume.ownerBase58}（用户 ${data.resume.username}，金库 ${data.resume.vaultId}）`;
      setPhase('继续未完成的设置');
      show('panel-resume');
    } else {
      setPhase('输入私钥');
      show('panel-key');
    }
  } catch (e) {
    setPhase('无法开始');
    showError(e);
    show('panel-boot');
  }
}

boot();
