/**
 * R5.47 Safari PWA → R5.46 Start / Authorize / Status (same-origin).
 * Fail-closed: never opens a private-key paste path.
 */

function apiBase() {
  return '';
}

function authHeaders() {
  const token = sessionStorage.getItem('syncnode-shortcuts-token')
    || localStorage.getItem('syncnode-shortcuts-token')
    || '';
  const headers = { accept: 'application/json', 'content-type': 'application/json' };
  if (token) headers.authorization = `Bearer ${token}`;
  return headers;
}

async function readJson(res) {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw Object.assign(Error(data.error || data.code || `HTTP ${res.status}`), {
      code: data.code || 'SHORTCUTS_HTTP',
      status: res.status,
    });
  }
  return data;
}

export async function fetchWalletA() {
  const res = await fetch(`${apiBase()}/api/shortcuts/wallet-a`, { headers: authHeaders() });
  return readJson(res);
}

export async function fetchShortcutsHealth() {
  const res = await fetch(`${apiBase()}/api/shortcuts/health`, { headers: authHeaders() });
  return readJson(res);
}

export async function startMigration({ ownerAddress, deviceId = 'safari-pwa' } = {}) {
  const res = await fetch(`${apiBase()}/api/shortcuts/migration/start`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({
      ownerAddress,
      action: 'AUTHORIZE_MIGRATION',
      deviceId,
    }),
  });
  return readJson(res);
}

export async function authorizeMigration({ taskId, nonce, planHash, deviceId = 'safari-pwa' }) {
  const res = await fetch(`${apiBase()}/api/shortcuts/migration/authorize`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ taskId, nonce, planHash, deviceId }),
  });
  return readJson(res);
}

export async function migrationStatus(taskId) {
  const res = await fetch(`${apiBase()}/api/shortcuts/migration/${encodeURIComponent(taskId)}/status`, {
    headers: authHeaders(),
  });
  return readJson(res);
}

export async function markOpenedTronLink(taskId) {
  const res = await fetch(`${apiBase()}/api/shortcuts/migration/${encodeURIComponent(taskId)}/opened-tronlink`, {
    method: 'POST',
    headers: authHeaders(),
    body: '{}',
  });
  return readJson(res);
}

/**
 * Full R5.47 click path: start → authorize → OPEN_TRONLINK.
 * Does not paste keys; does not claim iCTRL nav.
 */
export async function runAuthorizeMigrateWalletFlow({
  ownerAddress,
  openTronLink,
  deviceId = 'safari-pwa',
} = {}) {
  if (!ownerAddress) {
    throw Object.assign(Error('钱包 A 未绑定'), { code: 'WALLET_A_UNBOUND' });
  }
  const started = await startMigration({ ownerAddress, deviceId });
  if (started.accepted !== true) {
    throw Object.assign(Error('migration/start 未接受'), { code: 'START_REJECTED', started });
  }
  const authorized = await authorizeMigration({
    taskId: started.taskId,
    nonce: started.nonce,
    planHash: started.planHash,
    deviceId,
  });
  if (authorized.nextAction !== 'OPEN_TRONLINK') {
    throw Object.assign(Error(`未得到 OPEN_TRONLINK（${authorized.status}）`), {
      code: 'NO_OPEN_TRONLINK',
      authorized,
    });
  }
  let launched = null;
  if (typeof openTronLink === 'function') {
    launched = openTronLink(authorized.tronLink || {});
  }
  try {
    await markOpenedTronLink(authorized.taskId);
  } catch {
    /* open record is best-effort */
  }
  return {
    ok: true,
    phase: 'R547_WAITING_ICTRL_OR_HOLDER',
    taskId: authorized.taskId,
    status: authorized.status,
    nextAction: authorized.nextAction,
    planHash: authorized.planHash,
    nonce: authorized.nonce,
    launched,
    claims: {
      pwaStartAuthorize: true,
      privateKeyPaste: false,
      ictrlNav: false,
      v3ExportSuccess: false,
    },
  };
}
