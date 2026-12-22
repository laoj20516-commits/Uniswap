import assert from 'node:assert/strict';
import test from 'node:test';
import { buildWifiQrPayload, buildIctrlNetworkHint } from '../ictrl-network-hint.mjs';

test('should build WIFI QR payload with escaped SSID', () => {
  assert.equal(buildWifiQrPayload('Home', 'secret'), 'WIFI:S:Home;T:WPA;P:secret;;');
  assert.match(buildWifiQrPayload('A;B', 'x'), /S:A\\;B/);
});

test('should expose network hint without requiring phone', () => {
  const hint = buildIctrlNetworkHint({ exposeWifiKey: false });
  assert.equal(hint.ok, true);
  assert.equal(hint.wifi.passwordExposed, false);
  assert.equal(hint.wifi.wifiQr, null);
  assert.equal(hint.runner.remoteAccessAutomatable, false);
  assert.ok(Array.isArray(hint.checklist));
  assert.ok(hint.tailscale.appStoreIos.includes('tailscale'));
});
