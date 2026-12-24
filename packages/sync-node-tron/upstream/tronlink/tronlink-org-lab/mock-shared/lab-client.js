const TOKEN_KEY = 'syncnode.lab.session.token';
const META_KEY = 'syncnode.lab.session.meta';

export function getLabToken() {
  try {
    return sessionStorage.getItem(TOKEN_KEY) || localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setLabToken(token, meta) {
  try {
    if (token) {
      sessionStorage.setItem(TOKEN_KEY, token);
      localStorage.setItem(TOKEN_KEY, token);
      if (meta) {
        const raw = JSON.stringify(meta);
        sessionStorage.setItem(META_KEY, raw);
        localStorage.setItem(META_KEY, raw);
      }
    } else {
      sessionStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(TOKEN_KEY);
      sessionStorage.removeItem(META_KEY);
      localStorage.removeItem(META_KEY);
    }
  } catch {
    /* ignore */
  }
}

async function labFetch(path, { method = 'GET', body, token } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const auth = token ?? getLabToken();
  if (auth) headers.Authorization = `Bearer ${auth}`;
  // Resolve against this module so the lab also works when mounted under a path prefix (e.g. /tronlab/).
  const res = await fetch(new URL(`../api/lab${path}`, import.meta.url), {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: 'no-store',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || res.statusText);
    err.code = data.code;
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

export const labApi = {
  health: () => labFetch('/health'),
  accounts: () => labFetch('/accounts'),
  console: () => labFetch('/console'),
  login: (body) => labFetch('/login', { method: 'POST', body }),
  session: () => labFetch('/session'),
  logout: () => labFetch('/logout', { method: 'POST', body: {} }),
  connect: () => labFetch('/connect', { method: 'POST', body: {} }),
  disconnect: () => labFetch('/disconnect', { method: 'POST', body: {} }),
  deviceStatus: () => labFetch('/device/status'),
  bindDevice: (body) => labFetch('/device/bind', { method: 'POST', body }),
  revokeDevice: () => labFetch('/device/revoke', { method: 'POST', body: {} }),
  approval: (body) => labFetch('/approval', { method: 'POST', body }),
  permissions: () => labFetch('/permissions'),
  setPermission: (body) => labFetch('/permissions', { method: 'POST', body }),
  keyVault: () => labFetch('/keyvault'),
  simulate: (body) => labFetch('/simulate', { method: 'POST', body }),
  audit: () => labFetch('/audit'),
};
