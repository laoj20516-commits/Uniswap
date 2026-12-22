/**
 * Windows network hints for phone iCTRL setup (same Wi‑Fi / same Tailscale).
 * Does NOT put Wi‑Fi password on the public Funnel API by default.
 */
import { spawnSync } from 'node:child_process';
import os from 'node:os';

function run(cmd, args, timeoutMs = 8000) {
  const r = spawnSync(cmd, args, {
    encoding: 'utf8',
    timeout: timeoutMs,
    windowsHide: true,
  });
  return {
    ok: r.status === 0,
    stdout: String(r.stdout || ''),
    stderr: String(r.stderr || ''),
  };
}

export function readWindowsWifiSsid() {
  if (process.platform !== 'win32') return null;
  const out = run('netsh', ['wlan', 'show', 'interfaces']);
  if (!out.ok) return null;
  const m = /(?:^\s*SSID\s*:\s*(.+)$)/im.exec(out.stdout);
  const ssid = m?.[1]?.trim();
  if (!ssid || /^ssid$/i.test(ssid)) return null;
  return ssid;
}

/** Local-only: read WPA key for WIFI: QR (never send over Funnel unless explicitly enabled). */
export function readWindowsWifiKey(ssid) {
  if (process.platform !== 'win32' || !ssid) return null;
  const out = run('netsh', ['wlan', 'show', 'profile', `name=${ssid}`, 'key=clear']);
  if (!out.ok) return null;
  const m = /Key Content\s*:\s*(.+)$/im.exec(out.stdout);
  const key = m?.[1]?.trim();
  return key || null;
}

export function buildWifiQrPayload(ssid, password) {
  if (!ssid) return null;
  const esc = (s) => String(s).replace(/([\\;,:"])/g, '\\$1');
  if (!password) return `WIFI:S:${esc(ssid)};T:nopass;P:;;`;
  return `WIFI:S:${esc(ssid)};T:WPA;P:${esc(password)};;`;
}

export function readTailscaleHint() {
  const out = run('tailscale', ['status', '--json']);
  if (!out.ok) {
    return {
      available: false,
      error: out.stderr || 'tailscale status failed',
    };
  }
  let j;
  try {
    j = JSON.parse(out.stdout);
  } catch {
    return { available: false, error: 'tailscale status JSON parse failed' };
  }
  const self = j.Self || {};
  const users = Object.values(j.User || {});
  const human = users.find((u) => u.LoginName && !String(u.LoginName).includes('tagged'));
  return {
    available: j.BackendState === 'Running',
    backendState: j.BackendState || null,
    magicDnsSuffix: j.MagicDNSSuffix || null,
    dnsName: self.DNSName ? String(self.DNSName).replace(/\.$/, '') : null,
    tailscaleIpv4: (self.TailscaleIPs || []).find((ip) => /^\d+\.\d+\.\d+\.\d+$/.test(ip)) || null,
    loginHint: human?.LoginName || null,
  };
}

export function buildIctrlNetworkHint({
  exposeWifiKey = process.env.SYNCNODE_ICTRL_EXPOSE_WIFI_KEY === '1',
} = {}) {
  const ssid = readWindowsWifiSsid();
  const wifiKey = exposeWifiKey ? readWindowsWifiKey(ssid) : null;
  const tailscale = readTailscaleHint();
  const lanIps = Object.values(os.networkInterfaces() || {})
    .flat()
    .filter((x) => x && x.family === 'IPv4' && !x.internal)
    .map((x) => x.address)
    .filter((ip) => /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[0-1])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/.test(ip));

  return {
    ok: true,
    role: 'ICTRL_NETWORK_HINT',
    wifi: {
      ssid,
      passwordExposed: Boolean(wifiKey),
      wifiQr: wifiKey ? buildWifiQrPayload(ssid, wifiKey) : null,
      note: wifiKey
        ? 'WIFI QR includes password (SYNCNODE_ICTRL_EXPOSE_WIFI_KEY=1)'
        : 'SSID only on API — scan local WIFI QR from Windows print script, or join manually',
    },
    windowsLanIps: lanIps,
    tailscale: {
      ...tailscale,
      appStoreIos: 'https://apps.apple.com/app/tailscale/id1470499037',
      openApp: 'https://login.tailscale.com/start',
      joinHint: tailscale.loginHint
        ? `Install Tailscale → sign in as ${tailscale.loginHint} (same account as Windows)`
        : 'Install Tailscale → sign in with the same account as the Windows SyncNode host',
    },
    runner: {
      requiredIpa: 'iCTRLUITests-Runner.ipa',
      upstream: 'https://github.com/OpenMinis/iCTRL',
      steps: [
        'Install/start iCTRLUITests-Runner on iPhone',
        'Allow notifications + local network',
        'Long-press Runner notification → enable Remote Access',
        'Keep screen on; Windows watch will pair after GET /schema on :8200',
      ],
      // No public URL scheme to flip Remote Access; human Allow required once.
      remoteAccessAutomatable: false,
    },
    checklist: [
      { id: 'same-wifi-or-tailscale', label: 'Phone on same Wi‑Fi or same Tailscale tailnet as Windows' },
      { id: 'runner', label: 'iCTRLUITests-Runner running' },
      { id: 'remote-access', label: 'Remote Access enabled (notification → Allow)' },
      { id: 'announce', label: 'PWA announced host:8200' },
      { id: 'windows-watch', label: 'Windows: npm run r545:ictrl-session -- watch --pair' },
    ],
  };
}
