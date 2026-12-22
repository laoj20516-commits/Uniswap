/**
 * Collect phone LAN / Tailscale host IPs via WebRTC ICE, announce to SyncNode
 * so Windows `r545:ictrl-session watch` can probe OpenMinis :8200.
 */
const PORT = 8200;

function isPrivateOrTailscaleIp(ip) {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(String(ip || ''));
  if (!m) return false;
  const o = m.slice(1).map(Number);
  if (o.some((n) => n > 255)) return false;
  const [a, b] = o;
  if (a === 10) return true;
  if (a === 192 && b === 168) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return false;
}

function ipsFromIceCandidate(candidate) {
  const out = [];
  const c = candidate?.candidate || '';
  // host ... 192.168.8.20 ...
  const m = /\s(\d{1,3}(?:\.\d{1,3}){3})\s/.exec(c);
  if (m && isPrivateOrTailscaleIp(m[1])) out.push(m[1]);
  if (candidate?.address && isPrivateOrTailscaleIp(candidate.address)) out.push(candidate.address);
  return out;
}

export async function collectLocalHostIps({ timeoutMs = 2500 } = {}) {
  const ips = new Set();
  if (typeof RTCPeerConnection !== 'function') return [];

  const pc = new RTCPeerConnection({ iceServers: [] });
  try {
    pc.createDataChannel('syncnode-ictrl-announce');
    const done = new Promise((resolve) => {
      const timer = setTimeout(resolve, timeoutMs);
      pc.onicecandidate = (ev) => {
        if (!ev.candidate) {
          clearTimeout(timer);
          resolve();
          return;
        }
        for (const ip of ipsFromIceCandidate(ev.candidate)) ips.add(ip);
      };
    });
    await pc.setLocalDescription(await pc.createOffer());
    await done;
  } catch {
    /* Safari may restrict; return whatever we have */
  } finally {
    try { pc.close(); } catch { /* ignore */ }
  }
  return [...ips];
}

export async function announceIctrlHostsToServer({
  source = 'pwa',
  deviceHint = null,
  fetchImpl = globalThis.fetch,
} = {}) {
  const ips = await collectLocalHostIps();
  const hosts = ips.map((ip) => `${ip}:${PORT}`);
  if (!hosts.length) {
    return {
      ok: false,
      code: 'NO_LOCAL_IP',
      hosts: [],
      hint: 'Join Wi‑Fi or Tailscale so Safari can see a LAN/100.x address, then reload',
    };
  }
  const res = await fetchImpl('/api/ictrl/announce', {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ hosts, source, deviceHint }),
  });
  const json = await res.json().catch(() => ({}));
  return {
    ok: res.ok && json.ok !== false,
    status: res.status,
    hosts,
    ...json,
  };
}

/** Fire-and-forget for waiting pages. */
export function startIctrlAnnounceLoop({
  intervalMs = 20000,
  source = 'migration-ready',
  onResult = null,
} = {}) {
  let stopped = false;
  const tick = async () => {
    if (stopped) return;
    try {
      const out = await announceIctrlHostsToServer({ source });
      if (typeof onResult === 'function') onResult(out);
    } catch (e) {
      if (typeof onResult === 'function') onResult({ ok: false, error: String(e.message || e) });
    }
    if (!stopped) setTimeout(tick, intervalMs);
  };
  void tick();
  return () => { stopped = true; };
}
