#!/usr/bin/env node
/**
 * Validate SYNCNODE_ICTRL_VERIFIED_MANIFEST and print RealIctrlAdapter injection summary.
 * Does not claim production success — only that bindings load and status() responds.
 */
import { createRealIctrlAdapterFromManifest } from '../src/verified-bindings.mjs';

const path = process.env.SYNCNODE_ICTRL_VERIFIED_MANIFEST;
if (!path) {
  console.error(JSON.stringify({
    ok: false,
    code: 'ICTRL_MANIFEST_PATH',
    hint: 'Set SYNCNODE_ICTRL_VERIFIED_MANIFEST to a filled evidence JSON (not TEMPLATE)',
  }, null, 2));
  process.exit(2);
}

try {
  const injected = await createRealIctrlAdapterFromManifest(path);
  const deviceId = process.env.SYNCNODE_ICTRL_DEVICE_ID || injected.manifest.deviceId;
  if (!deviceId) throw Object.assign(Error('SYNCNODE_ICTRL_DEVICE_ID or manifest.deviceId required'), { code: 'ICTRL_DEVICE_ID' });
  const st = await injected.adapter.status(deviceId);
  console.log(JSON.stringify({
    ok: st?.ready === true && st.deviceId === deviceId,
    mode: injected.mode,
    realDeviceVerified: injected.realDeviceVerified,
    runnerId: injected.manifest.runnerId,
    bindings: injected.bindings,
    status: st,
    next: 'SYNCNODE_ICTRL_REQUIRE_REAL=1 npm start  — then point R5.45 SYNCNODE_ICTRL_BASE_URL at this Bridge',
  }, null, 2));
  process.exit(st?.ready === true && st.deviceId === deviceId ? 0 : 2);
} catch (e) {
  console.error(JSON.stringify({
    ok: false,
    code: e.code || 'ICTRL_INJECT_FAILED',
    error: String(e.message || e),
  }, null, 2));
  process.exit(2);
}
