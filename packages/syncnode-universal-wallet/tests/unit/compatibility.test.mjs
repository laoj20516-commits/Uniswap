import test from 'node:test';
import assert from 'node:assert/strict';
import { detectPlatform, detectBrowser, describeHost } from '../../packages/platform-detector/index.mjs';
import { identifyChain } from '../../packages/chain-registry/index.mjs';
import { listCatalog } from '../../packages/wallet-registry/index.mjs';
import { compatibilitySnapshot } from '../../packages/compatibility-status/index.mjs';
import { sessionStatus } from '../../packages/session-status/index.mjs';

test('iPhone Safari is a heuristic and does not enumerate installed apps', () => {
  const host = describeHost({
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
    platform: 'iPhone',
  });
  assert.equal(host.platform.id, 'ios');
  assert.equal(host.browser.id, 'safari');
  assert.equal(host.iosInstalledAppScan, 'UNSUPPORTED');
  assert.equal(host.platform.installedAppsEnumerated, false);
});

test('desktop iPadOS heuristic uses touch points and Windows Edge is separate from Chrome', () => {
  assert.equal(detectPlatform({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15)', platform: 'MacIntel', maxTouchPoints: 5 }).id, 'ios');
  assert.equal(detectBrowser({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0', platform: 'Win32' }).id, 'edge');
  assert.equal(detectBrowser({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36', platform: 'Win32' }).id, 'chrome');
});

test('catalog wallets are not reported as installed', () => {
  for (const row of listCatalog()) {
    assert.equal(row.installed, false);
    assert.equal(row.installationEvidence, 'NOT_CHECKED');
  }
});

test('chain identity accepts hex, CAIP-2 and TIP-950 decimal forms without authorizing', () => {
  assert.equal(identifyChain('tron:0xcd8690dc').network, 'Nile');
  assert.equal(identifyChain('3448148188').chainIdHex, '0xcd8690dc');
  assert.equal(identifyChain('0x2b6653dc').network, 'Mainnet');
  assert.equal(identifyChain('Nile').authorization, false);
  assert.equal(identifyChain('bitcoin').status, 'UNSUPPORTED_NETWORK');
});

test('QR display and connection stay separate from transaction authorization', () => {
  const qr = sessionStatus({ qrShown: true, connected: false });
  assert.equal(qr.connected, false);
  assert.equal(qr.transactionAuthorized, false);
  const connected = sessionStatus({
    connected: true,
    address: 'TLAB',
    expiresAt: Date.now() + 1000,
    holderApprovedConnect: true,
  });
  assert.equal(connected.connected, true);
  assert.equal(connected.transactionAuthorized, false);
});

test('an announced TronLink provider does not mark other catalog wallets installed', () => {
  const snap = compatibilitySnapshot({
    host: { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1', platform: 'iPhone' },
    announcements: [{ name: 'TronLink', rdns: 'org.tronlink.www' }],
    network: 'Nile',
    session: { qrShown: true, connected: false },
  });
  const tronlink = snap.catalog.find((row) => row.id === 'tronlink');
  const imtoken = snap.catalog.find((row) => row.id === 'imtoken');
  assert.equal(tronlink.announced, true);
  assert.equal(tronlink.installedClaim, false);
  assert.equal(imtoken.announced, false);
  assert.equal(imtoken.installedClaim, false);
  assert.equal(snap.session.connected, false);
  assert.equal(snap.productionReady, false);
  assert.ok(snap.notes.some((note) => note.code === 'QR_IS_NOT_CONNECTION'));
  assert.ok(snap.notes.some((note) => note.code === 'IOS_APP_ENUMERATION_UNSUPPORTED'));
});
