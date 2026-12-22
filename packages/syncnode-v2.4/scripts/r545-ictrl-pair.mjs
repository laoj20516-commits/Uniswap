#!/usr/bin/env node
/**
 * Pair Windows client with OpenMinis/iCTRL Runner on the phone.
 * Blocks until you long-press the runner notification → Allow.
 *
 *   $env:SYNCNODE_ICTRL_BASE_URL='192.168.1.20:8200'
 *   npm run r545:ictrl-pair
 */
import { pairOpenminis, fetchSchema, fetchWhoami, normalizeHost } from '../automation/r545/openminis/openminis-ictrl-client.mjs';

const host = process.env.SYNCNODE_ICTRL_BASE_URL;
if (!host) {
  console.error(JSON.stringify({
    ok: false,
    code: 'ICTRL_BASE_URL_MISSING',
    hint: 'Set SYNCNODE_ICTRL_BASE_URL to <phone-ip>:8200 (Remote Access on)',
  }, null, 2));
  process.exit(2);
}

try {
  const h = normalizeHost(host);
  const schema = await fetchSchema(h);
  const who = await fetchWhoami(h);
  console.error(JSON.stringify({
    phase: 'PAIR_START',
    host: h,
    server_version: schema?.server_version || schema?.version || null,
    device_id: who?.device_id || null,
    hint: 'Approve pairing on iPhone (long-press runner notification → Allow). Fingerprint must match.',
  }, null, 2));

  const out = await pairOpenminis(h, {
    clientName: process.env.SYNCNODE_ICTRL_CLIENT_NAME || 'syncnode-r545',
  });

  console.log(JSON.stringify({
    ok: true,
    phase: 'PAIRED',
    host: out.host,
    deviceId: out.deviceId,
    fingerprint: out.fingerprint,
    storeKey: out.storeKey,
    next: [
      '$env:SYNCNODE_R545_FAIL_CLOSED=1',
      'npm run r545:ictrl-preflight',
      'npm run r545:nav-only',
    ],
  }, null, 2));
  process.exit(0);
} catch (e) {
  console.error(JSON.stringify({
    ok: false,
    code: e.code || 'ICTRL_PAIR_FAILED',
    error: String(e.message || e),
  }, null, 2));
  process.exit(2);
}
