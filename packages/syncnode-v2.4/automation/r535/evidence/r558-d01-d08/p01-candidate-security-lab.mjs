/**
 * Independent lab: stale discard vs AUTO_REPLACE_CANDIDATE=false.
 * Does not create trust, does not claim FIELD PASS.
 */
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  discardUnpairedCandidateDeviceId,
  pickBindCandidateFromInventory,
  rememberCandidateDeviceId,
  readStoredPairedDeviceId,
} from '../../../../web/pwa/device-binding-ui.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const stale = '37331fdea4d9b8c1ebc28ac4827519fda494d09741dacf28ccb53c10b752d898';
const free = 'aa'.repeat(32);
const otherOwner = 'bb'.repeat(32);

function mem() {
  return {
    store: {},
    getItem(k) {
      return this.store[k] ?? null;
    },
    setItem(k, v) {
      this.store[k] = String(v);
    },
    removeItem(k) {
      delete this.store[k];
    },
  };
}

const checks = [];
function check(id, ok, detail) {
  checks.push({ id, ok, detail });
  assert.equal(ok, true, `${id}: ${detail}`);
}

const storage = mem();
rememberCandidateDeviceId(stale, storage);
const drop = discardUnpairedCandidateDeviceId({
  deviceId: stale,
  pairedOnRelay: false,
  inventory: [
    { deviceId: otherOwner, boundToThisOwner: false, hasAnyOwnerBinding: true, hasPublicKey: true, deviceType: 'p256' },
    { deviceId: free, boundToThisOwner: false, hasAnyOwnerBinding: false, hasPublicKey: true, deviceType: 'p256' },
  ],
  storage,
});
check('C01_discard_only', drop.discarded === true && drop.deviceId === stale, 'discard returns stale id only');
check('C02_no_replacement_field', !('replacement' in drop) && !('nextDeviceId' in drop), 'no replacement key');
check('C03_session_cleared', readStoredPairedDeviceId(storage) === null, 'session candidate cleared');

const pick = pickBindCandidateFromInventory([
  {
    deviceId: otherOwner,
    boundToThisOwner: false,
    hasAnyOwnerBinding: true,
    hasPublicKey: true,
    deviceType: 'p256',
  },
  {
    deviceId: free,
    boundToThisOwner: false,
    hasAnyOwnerBinding: false,
    hasPublicKey: true,
    deviceType: 'p256',
  },
]);
check('C04_skip_other_owner', pick === free, 'other-owner device not auto-picked');
check(
  'C05_other_owner_alone_null',
  pickBindCandidateFromInventory([
    {
      deviceId: otherOwner,
      boundToThisOwner: false,
      hasAnyOwnerBinding: true,
      hasPublicKey: true,
      deviceType: 'p256',
    },
  ]) === null,
  'pubkey+presence without free ownership → null',
);

const report = {
  title: 'R558_P01_CANDIDATE_SECURITY_LAB',
  rev: 'r558-p01-discard-only',
  AUTO_REPLACE_CANDIDATE: false,
  status: 'REPORTED_PASS_LAB_ONLY',
  CANDIDATE_SECURITY_REVIEW: 'LAB_CHECKS_REPORTED',
  FIELD_VERIFICATION: 'NOT_RUN',
  DEVICE_ID_MISMATCH_RESOLVED: false,
  ROOT_CAUSE_CONFIRMED: false,
  note:
    'Discard ≠ auto-replace. Other-owner inventory rows excluded from pick. No formal PASS. Independent of FIELD.',
  checks,
  updatedAt: new Date().toISOString(),
};

writeFileSync(join(__dirname, 'P01-candidate-security-lab.json'), `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify({ ok: true, pass: checks.length, report: 'P01-candidate-security-lab.json' }));
