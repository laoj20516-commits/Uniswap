import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyApproval, CATEGORY } from '../../src/lifecycle.mjs';

const NOW = 1_000_000;
const live = { status: 'pending', expiresAt: NOW + 60_000, deliveredAt: null };
const online = { lastSeenAt: NOW - 1_000 };

test('should report COMM_ERROR and never reject or timeout when the relay failed', () => {
  const r = classifyApproval({ request: { ...live, status: 'rejected' }, holder: online, now: NOW, transportError: true });
  assert.equal(r.category, CATEGORY.COMM_ERROR);
  assert.equal(r.code, 'DEVICE_RELAY_UNAVAILABLE');
  assert.equal(r.serverRequestStillValid, null);
});

test('should report OFFLINE when the holder has no recent heartbeat', () => {
  const r = classifyApproval({ request: live, holder: { lastSeenAt: NOW - 60_000 }, now: NOW });
  assert.equal(r.category, CATEGORY.OFFLINE);
  assert.equal(r.code, 'HOLDER_OFFLINE');
  assert.equal(r.serverRequestStillValid, true);
});

test('should report OFFLINE when the holder was never seen', () => {
  assert.equal(classifyApproval({ request: live, holder: null, now: NOW }).category, CATEGORY.OFFLINE);
});

test('should separate undelivered from delivered while waiting', () => {
  const und = classifyApproval({ request: live, holder: online, now: NOW });
  const del = classifyApproval({ request: { ...live, deliveredAt: NOW - 500 }, holder: online, now: NOW });
  assert.equal(und.category, CATEGORY.WAITING_UNDELIVERED);
  assert.equal(und.stage, 'REQUEST_NOT_DELIVERED');
  assert.equal(del.category, CATEGORY.WAITING_DELIVERED);
  assert.equal(del.stage, 'HOLDER_APPROVAL_WAIT');
});

test('should report CLIENT_WAIT_ELAPSED, not a timeout, while the server window is open', () => {
  const r = classifyApproval({ request: live, holder: online, now: NOW, clientWaitElapsed: true });
  assert.equal(r.code, 'CLIENT_WAIT_ELAPSED');
  assert.equal(r.terminal, false);
  assert.equal(r.serverRequestStillValid, true);
});

test('should report authoritative DEVICE_APPROVAL_TIMEOUT once the server window expires', () => {
  const r = classifyApproval({ request: live, holder: online, now: live.expiresAt });
  assert.equal(r.category, CATEGORY.EXPIRED);
  assert.equal(r.code, 'DEVICE_APPROVAL_TIMEOUT');
  assert.equal(r.terminal, true);
});

test('should report REJECTED and APPROVED as terminal decisions', () => {
  assert.equal(classifyApproval({ request: { ...live, status: 'rejected' }, holder: online, now: NOW }).code, 'DEVICE_APPROVAL_REJECTED');
  const ok = classifyApproval({ request: { ...live, status: 'approved' }, holder: online, now: NOW });
  assert.equal(ok.category, CATEGORY.APPROVED);
  assert.equal(ok.terminal, true);
});

test('should return INVALID deterministically for malformed input', () => {
  for (const request of [null, undefined, {}, { expiresAt: 'soon' }, { expiresAt: Number.NaN }]) {
    assert.equal(classifyApproval({ request, holder: online, now: NOW }).category, CATEGORY.INVALID);
  }
  assert.equal(classifyApproval({ request: live, holder: online, now: Number.NaN }).category, CATEGORY.INVALID);
});
