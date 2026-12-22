import assert from 'node:assert/strict';
import test from 'node:test';
import {runFix10IntegratedAcceptance} from '../src/p09/lab-fix10-integrated.mjs';

test('FIX10 integrated lab acceptance with FIELD/release gates held', async () => {
  const r = await runFix10IntegratedAcceptance();
  assert.equal(r.ok, true, `lab-automatable failed: ${(r.failed || []).filter((id) => !['F10-03', 'F10-04', 'F10-10'].includes(id)).join(',')}`);
  assert.equal(r.FIX10_ACCEPTANCE, 'PENDING');
  assert.equal(r.DEVICE_TRUST_VERIFIED, false);
  assert.equal(r.DEVICE_APPROVAL_ISSUED, false);
  assert.equal(r.REAL_WALLET_V3_IMPORT_ALLOWED, false);
  assert.equal(r.BROADCAST_ENABLED, false);
  assert.equal(r.PRODUCTION_E2E_SUCCESS, false);
  assert.equal(r.RELEASE_STATUS, 'PENDING_VALIDATION');
  assert.equal(r.FIELD_SAFARI_REFRESH, 'PENDING');
  assert.equal(r.FIELD_WINDOWS_RESTART, 'PENDING');

  const byId = Object.fromEntries(r.cases.map((c) => [c.id, c]));
  assert.equal(byId['F10-03'].status, 'FIELD_PENDING');
  assert.equal(byId['F10-03'].pass, false);
  assert.equal(byId['F10-04'].status, 'FIELD_PENDING');
  assert.equal(byId['F10-04'].pass, false);
  assert.equal(byId['F10-10'].status, 'BLOCKED');
  assert.equal(byId['F10-10'].pass, false);
  assert.equal(byId['F10-01'].pass, true);
  assert.equal(byId['F10-02'].pass, true);
  assert.equal(byId['F10-09'].pass, true);
  assert.match(r.evidenceSha256, /^[0-9a-f]{64}$/);
});
