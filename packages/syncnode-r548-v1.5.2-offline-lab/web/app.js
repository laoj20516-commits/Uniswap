const ACTIVE_KEY = 'syncnode.lab.activeRequest';
const POLL_MS = 400;
const $ = (id) => document.querySelector(`[data-testid="${id}"]`);

const HINTS = {
  OFFLINE: '持有人设备离线（无心跳）。请求仍有效，设备上线后可继续批准。',
  WAITING_UNDELIVERED: '请求尚未送达持有人设备。',
  WAITING_DELIVERED: '请求已送达，等待持有人明确批准。',
  CLIENT_WAIT_ELAPSED: '本页已停止等待，但请求仍在有效期内，可继续轮询，无需重新发起。',
  REJECTED: '持有人已拒绝。',
  EXPIRED: '请求已过期（持有人未在有效期内批准）。可重新发起。',
  COMM_ERROR: '中继暂不可用：批准状态未知（≠ 拒绝，≠ 超时）。将自动重试。',
  APPROVED: '持有人已批准。',
};

let pollTimer = null;
let inFlight = false;

class UiError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

async function api(path, init) {
  let res;
  try {
    res = await fetch(path, { ...init, headers: { 'content-type': 'application/json' } });
  } catch {
    throw new UiError('DEVICE_RELAY_UNAVAILABLE');
  }
  if (!(res.headers.get('content-type') || '').includes('application/json')) throw new UiError('NON_JSON_RESPONSE');
  const data = await res.json();
  if (!res.ok) throw new UiError(data.code || `HTTP_${res.status}`);
  return data;
}

function showError(code) {
  stopPolling();
  $('error-code').textContent = code;
  $('error-panel').hidden = false;
}

function render(diagnosis, request) {
  $('status-category').textContent = diagnosis.category;
  $('status-code').textContent = diagnosis.code;
  $('status-stage').textContent = diagnosis.stage;
  $('status-hint').textContent = HINTS[diagnosis.category] || '';
  if (request) $('request-id').textContent = request.id;
}

async function refreshGates() {
  const g = await api('/api/gates');
  $('gate-g3').textContent = g.G3.pass ? 'PASS' : g.G3.reason;
  $('gate-g4').textContent = g.G4.pass ? 'PASS' : g.G4.reason;
  $('gate-g5').textContent = g.G5.pass ? 'PASS' : g.G5.reason;
  $('bound-count').textContent = String(g.boundDeviceCount);
  $('vault-configured').textContent = String(g.vaultConfigured);
}

function stopPolling() {
  if (pollTimer) clearTimeout(pollTimer);
  pollTimer = null;
}

async function pollOnce(id) {
  try {
    const { diagnosis, request } = await api(`/api/approval/${id}/diagnose`);
    render(diagnosis, request);
    await refreshGates();
    if (diagnosis.terminal) {
      localStorage.removeItem(ACTIVE_KEY);
      $('btn-request').disabled = false;
      return;
    }
  } catch (e) {
    if (e.code === 'DEVICE_RELAY_UNAVAILABLE') {
      render({ category: 'COMM_ERROR', code: 'DEVICE_RELAY_UNAVAILABLE', stage: 'RELAY_UNAVAILABLE' });
    } else if (e.code === 'REQUEST_NOT_FOUND') {
      localStorage.removeItem(ACTIVE_KEY);
      $('btn-request').disabled = false;
      return;
    } else {
      showError(e.code || 'UNKNOWN');
      return;
    }
  }
  pollTimer = setTimeout(() => pollOnce(id), POLL_MS);
}

function startPolling(id) {
  stopPolling();
  $('btn-request').disabled = true;
  pollOnce(id);
}

async function requestApproval() {
  if (inFlight) return;
  inFlight = true;
  $('btn-request').disabled = true;
  try {
    const key = sessionStorage.getItem('syncnode.lab.idem') || crypto.randomUUID();
    sessionStorage.setItem('syncnode.lab.idem', key);
    const req = await api('/api/approval/request', { method: 'POST', body: JSON.stringify({ idempotencyKey: key }) });
    $('request-dedup').textContent = req.deduplicated ? '(复用已有请求)' : '';
    localStorage.setItem(ACTIVE_KEY, req.id);
    startPolling(req.id);
  } catch (e) {
    $('btn-request').disabled = false;
    if (e.code === 'DEVICE_RELAY_UNAVAILABLE') {
      render({ category: 'COMM_ERROR', code: 'DEVICE_RELAY_UNAVAILABLE', stage: 'RELAY_UNAVAILABLE' });
    } else showError(e.code || 'UNKNOWN');
  } finally {
    inFlight = false;
  }
}

async function boot() {
  $('error-panel').hidden = true;
  const { wallet } = await api('/api/session', { method: 'POST' });
  $('wallet-address').textContent = wallet.address;
  await refreshGates();
  const active = localStorage.getItem(ACTIVE_KEY);
  if (active) startPolling(active);
}

$('btn-request').addEventListener('click', () => {
  // Each explicit new request after a terminal state gets a fresh idempotency key.
  if (!localStorage.getItem(ACTIVE_KEY)) sessionStorage.removeItem('syncnode.lab.idem');
  requestApproval();
});
$('btn-vault').addEventListener('click', async () => {
  try {
    await api('/api/vault/init', { method: 'POST', body: JSON.stringify({ password: 'lab-only-passphrase' }) });
    await refreshGates();
  } catch (e) {
    showError(e.code || 'UNKNOWN');
  }
});
$('btn-recover').addEventListener('click', () => boot().catch((e) => showError(e.code || 'UNKNOWN')));

window.addEventListener('error', (ev) => showError(ev.error?.code || 'UNCAUGHT_ERROR'));
window.addEventListener('unhandledrejection', (ev) => showError(ev.reason?.code || 'UNHANDLED_REJECTION'));
window.addEventListener('pagehide', stopPolling);

window.__labForceBadJson = async () => {
  try {
    await api('/api/lab/bad-json');
  } catch (e) {
    showError(e.code);
  }
};

boot().catch((e) => showError(e.code || 'BOOT_FAILED'));
