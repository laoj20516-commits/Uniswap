#!/usr/bin/env node
/**
 * Probe candidates for OpenMinis/iCTRL GET /schema on :8200.
 * Usage:
 *   node scripts/r545-ictrl-discover.mjs
 *   node scripts/r545-ictrl-discover.mjs 192.168.8.104 192.168.8.116
 */
import { fetchSchema, normalizeHost } from '../automation/r545/openminis/openminis-ictrl-client.mjs';

const PORT = 8200;
const explicit = process.argv.slice(2).filter(Boolean);

function lanGuesses() {
  // Common phone DHCP range on this Windows WLAN (192.168.8.151).
  const out = [];
  for (let i = 1; i <= 254; i += 1) {
    if (i === 151) continue;
    out.push(`192.168.8.${i}`);
  }
  return out;
}

const hosts = explicit.length
  ? explicit.map((h) => (h.includes(':') ? h : `${h}:${PORT}`))
  : [
      '127.0.0.1:8200',
      ...['192.168.8.104', '192.168.8.116', '192.168.8.188', '192.168.8.44', '192.168.8.10']
        .map((h) => `${h}:${PORT}`),
      // Full /24 only when SYNCNODE_ICTRL_SCAN=1 (slow).
      ...(process.env.SYNCNODE_ICTRL_SCAN === '1' ? lanGuesses().map((h) => `${h}:${PORT}`) : []),
    ];

const hits = [];
const errors = [];

await Promise.all(hosts.map(async (host) => {
  try {
    const h = normalizeHost(host);
    const schema = await fetchSchema(h, { timeoutMs: 1200 });
    hits.push({
      host: h,
      server_version: schema?.server_version || schema?.version || null,
      methods: Array.isArray(schema?.methods) ? schema.methods.length : null,
    });
  } catch (e) {
    if (explicit.length || process.env.SYNCNODE_ICTRL_SCAN === '1') {
      errors.push({ host, error: String(e.message || e).slice(0, 120) });
    }
  }
}));

console.log(JSON.stringify({
  ok: hits.length > 0,
  hits,
  probed: hosts.length,
  hint: hits.length
    ? `Set $env:SYNCNODE_ICTRL_BASE_URL='${hits[0].host}' then npm run r545:ictrl-pair`
    : 'No OpenMinis /schema on candidates. On iPhone: start iCTRLUITests-Runner, enable Remote Access, join same Wi‑Fi (or give Tailscale IP). Re-run with SYNCNODE_ICTRL_SCAN=1 or pass IP args.',
}, null, 2));
process.exit(hits.length ? 0 : 2);
