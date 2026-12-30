import test from 'node:test';
import assert from 'node:assert/strict';
import { discoverTronWallets } from '../../../sync-node-nile-orchestrator/src/wallet/discovery.mjs';
import { compatibilitySnapshot } from '../../packages/compatibility-status/index.mjs';

test('existing TIP-6963 discovery feeds the compatibility snapshot without requesting accounts', async () => {
  const listeners = new Map();
  const win = {
    Event,
    CustomEvent,
    addEventListener(type, fn) {
      const list = listeners.get(type) ?? [];
      list.push(fn);
      listeners.set(type, list);
    },
    removeEventListener(type, fn) {
      listeners.set(type, (listeners.get(type) ?? []).filter((item) => item !== fn));
    },
    dispatchEvent(event) {
      for (const fn of listeners.get(event.type) ?? []) fn(event);
      return true;
    },
  };
  let requestedAccounts = false;
  const provider = {
    request() {
      requestedAccounts = true;
      return Promise.resolve([]);
    },
  };
  win.addEventListener('TIP6963:requestProvider', () => {
    win.dispatchEvent(new CustomEvent('TIP6963:announceProvider', {
      detail: Object.freeze({
        info: { uuid: '22222222-2222-4222-8222-222222222222', name: 'TronLink', icon: null, rdns: 'org.tronlink.www' },
        provider,
      }),
    }));
  });
  const found = await discoverTronWallets({ window: win, timeoutMs: 20 });
  assert.equal(found.length, 1);
  assert.equal(found[0].source, 'tip6963');
  assert.equal(requestedAccounts, false);
  const snap = compatibilitySnapshot({
    announcements: found.map((row) => ({ name: row.info.name, rdns: row.info.rdns })),
    network: 'Nile',
  });
  assert.equal(snap.catalog.find((row) => row.id === 'tronlink').announced, true);
  assert.equal(snap.catalog.find((row) => row.id === 'tronlink').installedClaim, false);
});
