/**
 * Phone → SyncNode announce store for OpenMinis :8200 auto-discovery.
 * Windows watch reads the same file (or GET /api/ictrl/endpoint).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PORT = 8200;
const TTL_MS = 15 * 60 * 1000;

export function defaultAnnounceStorePath() {
  return process.env.SYNCNODE_ICTRL_ANNOUNCE_STORE
    || path.join(
      process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'),
      'SyncNode',
      'ictrl',
      'announcements.json',
    );
}

export function isAllowedIctrlHostIp(ip) {
  const s = String(ip || '').trim();
  if (!s) return false;
  // IPv4 only for product Windows probe (OpenMinis normalizeHost).
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(s);
  if (!m) return false;
  const o = m.slice(1).map(Number);
  if (o.some((n) => n > 255)) return false;
  const [a, b] = o;
  if (a === 10) return true;
  if (a === 192 && b === 168) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  // Tailscale CGNAT
  if (a === 100 && b >= 64 && b <= 127) return true;
  return false;
}

export function normalizeAnnounceHost(raw, { port = PORT } = {}) {
  let host = String(raw || '').trim();
  if (!host) return null;
  host = host.replace(/^https?:\/\//i, '').replace(/\/$/, '');
  if (host.includes('/')) return null;
  let ip = host;
  let p = port;
  if (host.includes(':')) {
    const [h, ps] = host.split(':');
    ip = h;
    p = Number(ps);
  }
  if (p !== PORT) return null;
  if (!isAllowedIctrlHostIp(ip)) return null;
  return `${ip}:${PORT}`;
}

function readAll(storePath) {
  try {
    const j = JSON.parse(fs.readFileSync(storePath, 'utf8'));
    return Array.isArray(j?.announcements) ? j.announcements : [];
  } catch {
    return [];
  }
}

function writeAll(storePath, list) {
  fs.mkdirSync(path.dirname(storePath), { recursive: true });
  fs.writeFileSync(storePath, `${JSON.stringify({
    updatedAt: new Date().toISOString(),
    announcements: list,
  }, null, 2)}\n`);
}

function stillFresh(row, now = Date.now()) {
  const t = Date.parse(row?.announcedAt || '') || 0;
  return t > 0 && (now - t) <= TTL_MS;
}

/**
 * @param {{ hosts?: string[], host?: string, source?: string, deviceHint?: string, userAgent?: string }} body
 */
export function announceIctrlHosts(body = {}, {
  storePath = defaultAnnounceStorePath(),
  now = Date.now(),
} = {}) {
  const rawList = [
    ...(Array.isArray(body.hosts) ? body.hosts : []),
    body.host,
  ].filter(Boolean);

  const hosts = [...new Set(rawList.map((h) => normalizeAnnounceHost(h)).filter(Boolean))];
  if (!hosts.length) {
    const err = new Error('No allowed LAN/Tailscale host:8200 in announce payload');
    err.code = 'ICTRL_ANNOUNCE_EMPTY';
    throw err;
  }

  const prev = readAll(storePath).filter((r) => stillFresh(r, now));
  const byHost = new Map(prev.map((r) => [r.host, r]));
  for (const host of hosts) {
    byHost.set(host, {
      host,
      announcedAt: new Date(now).toISOString(),
      source: String(body.source || 'pwa').slice(0, 64),
      deviceHint: body.deviceHint ? String(body.deviceHint).slice(0, 128) : null,
      userAgent: body.userAgent ? String(body.userAgent).slice(0, 180) : null,
    });
  }
  const next = [...byHost.values()].sort((a, b) => String(b.announcedAt).localeCompare(String(a.announcedAt)));
  writeAll(storePath, next);
  return {
    ok: true,
    accepted: hosts,
    count: next.length,
    ttlMs: TTL_MS,
    storePath,
  };
}

export function listIctrlAnnouncements({
  storePath = defaultAnnounceStorePath(),
  now = Date.now(),
} = {}) {
  const rows = readAll(storePath).filter((r) => stillFresh(r, now));
  if (rows.length !== readAll(storePath).length) writeAll(storePath, rows);
  return {
    ok: true,
    announcements: rows,
    latest: rows[0] || null,
    ttlMs: TTL_MS,
  };
}
