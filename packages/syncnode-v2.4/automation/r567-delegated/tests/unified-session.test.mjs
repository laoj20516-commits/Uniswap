import test from 'node:test';
import assert from 'node:assert/strict';
import { createUnifiedAuthHub } from '../unified-session.mjs';
import { buildDelegatedConsole } from '../console.mjs';

const OWNER = 'TCbZ6avoQM3isTbw1AbyU5598aze5aibwd';
const PAIR = '7640fce8-1aeb-49a6-b656-bf33587cb129';

test('should sync phone WalletConnect into desktop snapshot', () => {
  const hub = createUnifiedAuthHub();
  const phone = hub.applyWalletConnect({
    pairId: PAIR,
    address: OWNER,
    status: 'connected',
    source: 'pwa',
  });
  assert.equal(phone.v24Relay, 'CONNECTED');
  assert.equal(phone.sessionSync, false);
  assert.equal(phone.v25Workflow, 'WAITING_OWNER_SESSION');

  const desktop = hub.observeDesktop({ pairId: PAIR });
  assert.equal(desktop.sessionSync, true);
  assert.equal(desktop.walletAddress, OWNER);
  assert.equal(desktop.connectionStatus, 'CONNECTED');
  assert.equal(desktop.PRODUCTION_E2E_SUCCESS, false);
});

test('should not let a new pairing QR clobber an established WalletConnect session', () => {
  const hub = createUnifiedAuthHub();
  hub.applyWalletConnect({ pairId: PAIR, address: OWNER, status: 'connected' });
  hub.observeDesktop({ pairId: PAIR, owner: OWNER });
  const next = hub.applyWalletConnect({
    pairId: 'aaaaaaaa-1aeb-49a6-b656-bf33587cb129',
    status: 'pairing',
    source: 'desktop-pipeline',
  });
  assert.equal(next.connectionStatus, 'CONNECTED');
  assert.equal(next.walletAddress, OWNER);
  assert.equal(next.sessionSync, true);
  assert.equal(next.v25Workflow, 'CONNECTED');
});

test('should treat matching V2.5 owner session as synced', () => {
  const hub = createUnifiedAuthHub();
  hub.applyWalletConnect({ pairId: PAIR, address: OWNER, status: 'connected' });
  const snap = hub.observeDesktop({ owner: OWNER });
  assert.equal(snap.sessionSync, true);
  assert.equal(snap.v25Workflow, 'CONNECTED');
});

test('should keep console targets distinct from current E2E flag', () => {
  const hub = createUnifiedAuthHub();
  hub.applyWalletConnect({ pairId: PAIR, address: OWNER, status: 'connected' });
  hub.observeDesktop({ pairId: PAIR });
  const console = buildDelegatedConsole({
    pwaReady: true,
    unified: hub.snapshot(),
    signerReady: true,
    nileOnline: true,
  });
  assert.equal(console.modules.sessionSync.current, 'SUCCESS');
  assert.equal(console.modules.sessionSync.target, 'SUCCESS');
  assert.equal(console.modules.PRODUCTION_E2E_SUCCESS.current, false);
  assert.equal(console.modules.PRODUCTION_E2E_SUCCESS.target, true);
  assert.equal(console.modules.PRODUCTION_E2E_SUCCESS.met, false);
  assert.equal(console.PRODUCTION_E2E_SUCCESS, false);
});

test('a mismatched owner cannot show a synced live pair and disconnect clears wallet state', () => {
  const hub = createUnifiedAuthHub();
  hub.applyWalletConnect({pairId:PAIR,address:OWNER,status:'connected'});
  assert.equal(hub.observeDesktop({pairId:PAIR,owner:'TR1AvmM1APDtN5TA4FegpbUp657QUVWVwi'}).sessionSync,false);
  assert.equal(hub.observeDesktop({pairId:PAIR,owner:OWNER}).sessionSync,true);
  const result=hub.disconnectPair(PAIR);
  assert.equal(result.walletAddress,null);
  assert.equal(result.sessionSync,false);
  assert.equal(result.v25Workflow,'OWNER_SESSION');
});
