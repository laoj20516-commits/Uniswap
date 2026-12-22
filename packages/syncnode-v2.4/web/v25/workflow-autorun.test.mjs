import assert from 'node:assert/strict';
import { describe, it, beforeEach } from 'node:test';
import {
  buildWorkflowAutorunUrl,
  clearPresetWcPairId,
  consumeWorkflowAutorun,
  setPresetWcPairId,
  takePresetWcPairId,
} from './workflow-autorun.mjs';

function memoryStorage(seed = {}) {
  const map = new Map(Object.entries(seed));
  return {
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, value) {
      map.set(key, String(value));
    },
  };
}

describe('v25 workflow-autorun', () => {
  beforeEach(() => {
    clearPresetWcPairId();
  });

  it('should build tronlink|wc URLs with launch and started', () => {
    const now = 1_700_000_000_000;
    const href = buildWorkflowAutorunUrl('/workflow/', 'wc', {
      now,
      launchId: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
    });
    assert.equal(
      href,
      '/workflow/?autorun=wc&launch=aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee&started=1700000000000',
    );
    const withPair = buildWorkflowAutorunUrl('/workflow/', 'wc', {
      now,
      launchId: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
      pairId: '11111111-2222-3333-4444-555555555555',
    });
    assert.match(withPair, /wcPairId=11111111-2222-3333-4444-555555555555/);
    const abs = buildWorkflowAutorunUrl('https://example.test:8443/workflow/', 'tronlink', {
      now,
      launchId: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
    });
    assert.match(abs, /^https:\/\/example\.test:8443\/workflow\/\?autorun=tronlink&/);
  });

  it('should consume valid autorun once and strip query including wcPairId', () => {
    const storage = memoryStorage();
    const replaced = [];
    const href =
      'https://syncnode.test:8443/workflow/?autorun=tronlink&launch=11111111-2222-3333-4444-555555555555&started=1700000000000&keep=1';
    const consumed = consumeWorkflowAutorun({
      href,
      storage,
      replaceUrl: (next) => replaced.push(next),
      now: 1700000000000 + 1000,
    });
    assert.deepEqual(consumed, { mode: 'tronlink', pairId: null });
    assert.equal(replaced.length, 1);
    assert.equal(replaced[0], 'https://syncnode.test:8443/workflow/?keep=1');
    assert.equal(
      storage.getItem('syncnode-v25-workflow-autorun:11111111-2222-3333-4444-555555555555'),
      'tronlink',
    );

    const again = consumeWorkflowAutorun({
      href,
      storage,
      replaceUrl: () => {},
      now: 1700000000000 + 2000,
    });
    assert.equal(again, null);
  });

  it('should return wcPairId when consuming wc autorun and stage preset handoff', () => {
    const storage = memoryStorage();
    const pairId = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
    const href = buildWorkflowAutorunUrl('/workflow/', 'wc', {
      now: 1700000000000,
      launchId: '11111111-2222-3333-4444-555555555555',
      pairId,
    });
    const consumed = consumeWorkflowAutorun({
      href: `https://x.test${href}`,
      storage,
      replaceUrl: () => {},
      now: 1700000000000 + 1000,
    });
    assert.deepEqual(consumed, { mode: 'wc', pairId });
    assert.equal(takePresetWcPairId(), pairId);
    assert.equal(takePresetWcPairId(), null);
  });

  it('should not re-run after refresh once launch is consumed (URL stripped)', () => {
    const storage = memoryStorage();
    const launchId = '11111111-2222-3333-4444-555555555555';
    const pairId = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
    const now = 1700000000000;
    let currentHref = buildWorkflowAutorunUrl(
      'https://syncnode.test:8443/workflow/',
      'wc',
      { now, launchId, pairId },
    );
    const first = consumeWorkflowAutorun({
      href: currentHref,
      storage,
      replaceUrl: (next) => {
        currentHref = next;
      },
      now: now + 1000,
    });
    assert.equal(first?.mode, 'wc');
    assert.equal(first?.pairId, pairId);
    assert.equal(new URL(currentHref).searchParams.get('autorun'), null);
    assert.equal(new URL(currentHref).searchParams.get('wcPairId'), null);
    // Simulate refresh on cleaned URL — no autorun query left
    assert.equal(
      consumeWorkflowAutorun({
        href: currentHref,
        storage,
        replaceUrl: () => {},
        now: now + 2000,
      }),
      null,
    );
    // Even replaying the original query must not fire again (sessionStorage)
    assert.equal(
      consumeWorkflowAutorun({
        href: buildWorkflowAutorunUrl('https://syncnode.test:8443/workflow/', 'wc', {
          now,
          launchId,
          pairId,
        }),
        storage,
        replaceUrl: () => {},
        now: now + 3000,
      }),
      null,
    );
  });

  it('should set and take preset wcPairId once', () => {
    assert.equal(setPresetWcPairId('not-uuid'), null);
    assert.equal(
      setPresetWcPairId('11111111-2222-3333-4444-555555555555'),
      '11111111-2222-3333-4444-555555555555',
    );
    assert.equal(takePresetWcPairId(), '11111111-2222-3333-4444-555555555555');
    assert.equal(takePresetWcPairId(), null);
  });

  it('should reject expired, future, illegal mode, and bad launch', () => {
    const storage = memoryStorage();
    const now = 1700000000000;
    assert.equal(
      consumeWorkflowAutorun({
        href: '/workflow/?autorun=wc&launch=11111111-2222-3333-4444-555555555555&started=1000',
        storage,
        replaceUrl: () => {},
        now,
      }),
      null,
    );
    assert.equal(
      consumeWorkflowAutorun({
        href: `/workflow/?autorun=wc&launch=11111111-2222-3333-4444-555555555555&started=${now + 60_000}`,
        storage,
        replaceUrl: () => {},
        now,
      }),
      null,
    );
    assert.equal(
      consumeWorkflowAutorun({
        href: `/workflow/?autorun=nope&launch=11111111-2222-3333-4444-555555555555&started=${now}`,
        storage,
        replaceUrl: () => {},
        now,
      }),
      null,
    );
    assert.equal(
      consumeWorkflowAutorun({
        href: `/workflow/?autorun=wc&launch=not-a-uuid&started=${now}`,
        storage,
        replaceUrl: () => {},
        now,
      }),
      null,
    );
  });
});
