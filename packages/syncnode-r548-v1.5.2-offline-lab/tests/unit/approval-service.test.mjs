import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApprovalService } from '../../src/approval-service.mjs';
import { createMockWallet, createMockHolder } from '../../src/mocks.mjs';
import { createSyntheticMaterial, sealVault } from '../../src/keyvault.mjs';
import { deriveGates } from '../../src/gstate.mjs';
import { LAB_NETWORK } from '../../src/guard.mjs';

function clock(start = 1_000_000) {
  let t = start;
  return { now: () => t, advance: (ms) => (t += ms) };
}

function tmpStore() {
  return path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'synclab-')), 'state.json');
}

function setup(opts = {}) {
  const c = clock();
  const svc = createApprovalService({ now: c.now, ttlMs: 10_000, ...opts });
  return { c, svc, wallet: createMockWallet(), holder: createMockHolder() };
}

test('should return the same pending request for a repeated submission', () => {
  const { svc, wallet, holder } = setup();
  const a = svc.requestApproval({ account: wallet, network: LAB_NETWORK, deviceId: holder.deviceId, idempotencyKey: 'k1' });
  const b = svc.requestApproval({ account: wallet, network: LAB_NETWORK, deviceId: holder.deviceId, idempotencyKey: 'k1' });
  assert.equal(a.deduplicated, false);
  assert.equal(b.deduplicated, true);
  assert.equal(b.id, a.id);
  assert.equal(Object.keys(svc.snapshot().requests).length, 1);
});

test('should stamp a delivery receipt when the holder fetches pending requests', () => {
  const { svc, wallet, holder } = setup();
  const r = svc.requestApproval({ account: wallet, network: LAB_NETWORK, deviceId: holder.deviceId });
  assert.equal(svc.getRequest(r.id).deliveredAt, null);
  svc.fetchPending(holder.deviceId);
  assert.equal(typeof svc.getRequest(r.id).deliveredAt, 'number');
  assert.equal(svc.diagnose(r.id).category, 'WAITING_DELIVERED');
});

test('should expire a pending request after the server window and reject late decisions', () => {
  const { c, svc, wallet, holder } = setup();
  const r = svc.requestApproval({ account: wallet, network: LAB_NETWORK, deviceId: holder.deviceId });
  svc.heartbeat(holder.deviceId);
  c.advance(10_000);
  assert.equal(svc.diagnose(r.id).code, 'DEVICE_APPROVAL_TIMEOUT');
  assert.throws(() => svc.decide({ id: r.id, deviceId: holder.deviceId, decision: 'approve' }), { code: 'DEVICE_BINDING_EXPIRED' });
  assert.equal(svc.boundDeviceCount(wallet.id), 0);
});

test('should only let the targeted holder decide (account and device isolation)', () => {
  const { svc, wallet, holder } = setup();
  const other = createMockHolder('other');
  const r = svc.requestApproval({ account: wallet, network: LAB_NETWORK, deviceId: holder.deviceId });
  assert.throws(() => svc.decide({ id: r.id, deviceId: other.deviceId, decision: 'approve' }), { code: 'DEVICE_MISMATCH' });
  assert.equal(svc.getRequest(r.id).status, 'pending');
});

test('should bind the device only on approval and refuse a second decision', () => {
  const { svc, wallet, holder } = setup();
  const r = svc.requestApproval({ account: wallet, network: LAB_NETWORK, deviceId: holder.deviceId });
  svc.decide({ id: r.id, deviceId: holder.deviceId, decision: 'approve' });
  assert.equal(svc.boundDeviceCount(wallet.id), 1);
  assert.throws(() => svc.decide({ id: r.id, deviceId: holder.deviceId, decision: 'reject' }), { code: 'REQUEST_ALREADY_DECIDED' });
});

test('should not bind on rejection', () => {
  const { svc, wallet, holder } = setup();
  const r = svc.requestApproval({ account: wallet, network: LAB_NETWORK, deviceId: holder.deviceId });
  svc.decide({ id: r.id, deviceId: holder.deviceId, decision: 'reject' });
  assert.equal(svc.boundDeviceCount(wallet.id), 0);
  assert.equal(svc.diagnose(r.id).code, 'DEVICE_APPROVAL_REJECTED');
});

test('should refuse requests outside the lab scope', () => {
  const { svc, holder } = setup();
  assert.throws(
    () => svc.requestApproval({ account: { address: 'TReal' }, network: 'nile', deviceId: holder.deviceId }),
    { code: 'LAB_NETWORK_REQUIRED' },
  );
  assert.throws(
    () => svc.requestApproval({ account: createMockWallet(), network: LAB_NETWORK, deviceId: 'not-hex' }),
    { code: 'DEVICE_ID_INVALID' },
  );
});

test('should resume a pending request after a restart from the persisted store', () => {
  const storePath = tmpStore();
  const c = clock();
  const wallet = createMockWallet();
  const holder = createMockHolder();
  const first = createApprovalService({ storePath, now: c.now, ttlMs: 10_000 });
  const r = first.requestApproval({ account: wallet, network: LAB_NETWORK, deviceId: holder.deviceId });
  const second = createApprovalService({ storePath, now: c.now, ttlMs: 10_000 });
  assert.equal(second.getRequest(r.id).status, 'pending');
  second.decide({ id: r.id, deviceId: holder.deviceId, decision: 'approve' });
  assert.equal(createApprovalService({ storePath, now: c.now }).boundDeviceCount(wallet.id), 1);
});

test('should log and start clean when the persisted store is corrupt', () => {
  const storePath = tmpStore();
  fs.writeFileSync(storePath, '{not json');
  const events = [];
  const svc = createApprovalService({ storePath, log: (e) => events.push(e.event) });
  assert.deepEqual(events, ['STORE_PARSE_FAILED']);
  assert.deepEqual(svc.snapshot().requests, {});
});

test('should derive G3/G4/G5 from one snapshot and keep production false', () => {
  const { svc, wallet, holder } = setup();
  let g = deriveGates(svc.snapshot(), wallet.id);
  assert.equal(g.G3.reason, 'DEVICE_BINDING_REQUIRED');
  assert.equal(g.G5.reason, 'BLOCKED_BY_G3');
  const r = svc.requestApproval({ account: wallet, network: LAB_NETWORK, deviceId: holder.deviceId });
  svc.decide({ id: r.id, deviceId: holder.deviceId, decision: 'approve' });
  g = deriveGates(svc.snapshot(), wallet.id);
  assert.equal(g.G3.pass, true);
  assert.equal(g.G5.reason, 'BLOCKED_BY_G4');
  svc.setVault(sealVault(createSyntheticMaterial(), 'correct-horse-battery'));
  g = deriveGates(svc.snapshot(), wallet.id);
  assert.equal(g.G5.pass, true);
  assert.equal(g.DEVICE_TRUST_VERIFIED, true);
  assert.equal(g.boundDeviceCount, 1);
  assert.equal(g.vaultConfigured, true);
  assert.equal(g.PRODUCTION_E2E_SUCCESS, false);
});

test('should return safe defaults for an unknown or empty account id', () => {
  const g = deriveGates({ requests: {}, bindings: {} }, undefined);
  assert.equal(g.boundDeviceCount, 0);
  assert.equal(g.G5.pass, false);
});
