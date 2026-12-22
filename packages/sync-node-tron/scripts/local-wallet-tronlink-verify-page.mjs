// Browser-only page script for the TronLink unlock / import window (served by local-wallet-tronlink-verify-web.mjs; the
// page has no inline script). The password is posted once to this local process and the field is cleared right away;
// nothing is kept in the page, the address bar or browser storage. Import only happens after an explicit confirm click.
const CSRF_HEADER = 'x-csrf-token';
const $ = (id) => document.getElementById(id);
const state = { csrf: '', importEnabled: false };

const fail = (code, message) => Object.assign(new Error(message), { code });
const setMsg = (text, cls) => { const el = $('msg'); el.textContent = text || ''; el.className = cls || 'note'; };
const showError = (e) => setMsg((e?.code ? `[${e.code}] ` : '') + (e?.message || String(e)), 'err');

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
  if (!r.ok) throw Object.assign(fail(data.code || `HTTP_${r.status}`, data.message || `HTTP ${r.status}`), { data });
  return data;
}

const clearPassword = () => { $('password').value = ''; };

const showVerifyResult = (r) => {
  $('result').textContent = `密码解密：${r.passwordDecrypt === 'PASS' ? '通过' : '未通过'}\n目标账户：${r.targetAccount === 'MATCH' ? '匹配' : '不匹配'}\n钱包地址：${r.owner}`;
  $('panel-result').hidden = false;
};

$('btn-verify').onclick = async () => {
  const password = $('password').value;
  clearPassword();
  if (!password) {
    setMsg('请输入密码', 'err');
    return;
  }
  $('btn-verify').disabled = true;
  try {
    const r = await api('/verify/unlock', { password });
    $('panel-password').hidden = true;
    if (r.canImport && state.importEnabled) {
      $('import-summary').textContent = `密码解密：通过\n目标账户：匹配\n钱包地址：${r.owner}`;
      $('panel-import').hidden = false;
      setMsg('验证通过。点下方确认按钮才会写入密文；取消则不保存。', 'ok');
      return;
    }
    showVerifyResult(r);
    setMsg('验证完成。未保存、未签名、未广播。', 'ok');
    setTimeout(() => api('/verify/shutdown', {}).catch(() => {}), 800);
  } catch (e) {
    const d = e.data || {};
    if (d.passwordDecrypt === 'PASS') {
      $('panel-password').hidden = true;
      $('result').textContent = `密码解密：通过\n目标账户：不匹配［${e.code}］`;
      $('result').className = 'err';
      $('panel-result').hidden = false;
      setMsg('目标账户核对未通过；未保存、未签名、未广播。', 'err');
    } else {
      showError(e);
      if (typeof d.attemptsLeft === 'number') setMsg(`${e.message}（剩余尝试 ${d.attemptsLeft} 次）`, 'err');
      if (d.attemptsLeft === 0) $('panel-password').hidden = true;
    }
  } finally {
    $('btn-verify').disabled = false;
  }
};

$('btn-import').onclick = async () => {
  $('btn-import').disabled = true;
  $('btn-import-cancel').disabled = true;
  try {
    const r = await api('/verify/import', {});
    $('panel-import').hidden = true;
    showVerifyResult(r);
    setMsg(r.message || '已导入密文快照。未保存密码；服务保持锁定；未签名、未广播。', 'ok');
    setTimeout(() => api('/verify/shutdown', {}).catch(() => {}), 800);
  } catch (e) {
    showError(e);
    $('btn-import').disabled = false;
    $('btn-import-cancel').disabled = false;
  }
};

$('btn-import-cancel').onclick = async () => {
  clearPassword();
  $('panel-import').hidden = true;
  setMsg('已取消。未保存、未签名、未广播。');
  try { await api('/verify/cancel', {}); } catch { /* closing */ }
};

$('btn-cancel').onclick = async () => {
  clearPassword();
  $('panel-password').hidden = true;
  setMsg('已取消。未保存、未签名、未广播。');
  try { await api('/verify/cancel', {}); } catch { /* closing */ }
};

addEventListener('pagehide', clearPassword);

async function boot() {
  try {
    if (location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') throw fail('WRONG_HOST', '请用终端给出的本机链接打开');
    const params = new URLSearchParams(String(location.hash || '').replace(/^#/, ''));
    const token = params.get('token') || '';
    history.replaceState(null, '', location.pathname + location.search);
    if (!token) throw fail('NO_TOKEN', '地址里没有一次性验证凭证。请复制终端里包含 #token= 的完整链接重新打开（刷新页面会丢失凭证）');
    const data = await api('/verify/session', { token });
    state.csrf = data.csrfToken;
    state.importEnabled = !!data.importEnabled;
    setMsg(`剩余尝试 ${data.attemptsLeft} 次。`);
    $('panel-password').hidden = false;
    $('password').focus();
  } catch (e) {
    showError(e);
  }
}

boot();
