#!/usr/bin/env node
/**
 * Print WIFI: QR payload for the Windows current SSID (local only).
 * Phone Camera → join same Wi‑Fi. Password never goes to Funnel unless EXPOSE_WIFI_KEY=1.
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {
  readWindowsWifiSsid,
  readWindowsWifiKey,
  buildWifiQrPayload,
  buildIctrlNetworkHint,
} from '../automation/r545/ictrl-network-hint.mjs';

const ssid = readWindowsWifiSsid();
const key = readWindowsWifiKey(ssid);
const wifiQr = buildWifiQrPayload(ssid, key);
const hint = buildIctrlNetworkHint({ exposeWifiKey: false });
const outDir = path.join(
  process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'),
  'SyncNode',
  'ictrl',
);
fs.mkdirSync(outDir, { recursive: true });
const file = path.join(outDir, 'wifi-join.txt');
const body = [
  `SSID=${ssid || ''}`,
  `WIFI_QR=${wifiQr || ''}`,
  `TAILSCALE=${hint.tailscale?.dnsName || ''}`,
  `LOGIN_HINT=${hint.tailscale?.loginHint || ''}`,
  `SETUP_PAGE=https://${hint.tailscale?.dnsName || 'syncnode.tail99c1b6.ts.net'}/pwa/ictrl-setup.html`,
  '',
  'Scan WIFI_QR with iPhone Camera to join the same Wi‑Fi.',
  'Then open SETUP_PAGE → enable Runner Remote Access → announce.',
  '',
].join('\n');
fs.writeFileSync(file, body);
console.log(JSON.stringify({
  ok: Boolean(ssid && wifiQr),
  ssid,
  hasPassword: Boolean(key),
  wifiQr,
  file,
  setupPage: `https://${hint.tailscale?.dnsName || 'syncnode.tail99c1b6.ts.net'}/pwa/ictrl-setup.html`,
  tailscale: hint.tailscale,
  next: [
    'Show WIFI_QR to iPhone Camera (joins Wi‑Fi)',
    'Open /pwa/ictrl-setup.html on phone',
    'Start iCTRLUITests-Runner → Remote Access',
    'node scripts/r545-ictrl-session.mjs watch --pair',
  ],
}, null, 2));
if (!key) {
  console.error(JSON.stringify({
    warning: 'Wi‑Fi profile key not readable; join SSID manually or run elevated netsh',
  }));
}
