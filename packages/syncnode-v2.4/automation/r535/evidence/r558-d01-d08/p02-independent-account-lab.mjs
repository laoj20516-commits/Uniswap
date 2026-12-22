/**
 * P02 lab scaffold: independent mock account trust path (lab only).
 * NOT production E2E. Does not lower DEVICE_APPROVAL_REQUIRED.
 */
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  pickBindCandidateFromInventory,
  describeNoEligibleBindCandidateZh,
  buildDeviceStatusDiagnosis,
  runAutoDeviceBindFlow,
  describeAutoBindFailure,
} from '../../../../web/pwa/device-binding-ui.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const free = 'cd'.repeat(32);
const owned = 'ab'.repeat(32);
const checks = [];

function check(id, ok, detail) {
  checks.push({ id, ok, detail });
  assert.equal(ok, true, `${id}: ${detail}`);
}

const ownedOnly = [
  {
    deviceId: owned,
    deviceType: 'p256',
    hasPublicKey: true,
    boundToThisOwner: false,
    hasAnyOwnerBinding: true,
  },
];
check('P02-L01', pickBindCandidateFromInventory(ownedOnly) === null, 'owned inventory → no auto candidate');
check(
  'P02-L02',
  describeNoEligibleBindCandidateZh({ pairedDeviceCount: 14, autoCandidateCount: 0 }).includes('14'),
  'stop copy mentions paired count',
);

const withFree = [
  ...ownedOnly,
  {
    deviceId: free,
    deviceType: 'p256',
    hasPublicKey: true,
    boundToThisOwner: false,
    hasAnyOwnerBinding: false,
  },
];
check('P02-L03', pickBindCandidateFromInventory(withFree) === free, 'eligible free device pickable');

const diag = buildDeviceStatusDiagnosis({
  local: { pairedLocally: false, deviceId: null, deviceSessionPresent: false, label: 'x' },
  candidateDeviceId: null,
  server: {
    registry: { pairedDeviceCount: 14 },
    session: { boundDeviceCount: 0 },
    distinctions: { serverPairedButNotBoundToSession: true },
    inventory: ownedOnly,
    candidate: { deviceIdPreview: '37331fde…52d898', pairedOnRelay: false },
  },
});
check('P02-L04', diag.currentCandidate === null, 'currentCandidate null');
check('P02-L05', diag.autoCandidateCount === 0, 'autoCandidateCount 0');
check('P02-L06', /P02/.test(diag.summaryZh), 'summary marks P02 not P01');

let commitAttempts = 0;
let commitSuccess = 0;
await assert.rejects(
  () =>
    runAutoDeviceBindFlow({
      token: 'lab',
      deviceId: free,
      waitMs: 5000,
      intervalMs: 200,
      fetchApi: async (url) => {
        if (String(url).includes('/options') && !String(url).includes('/commit')) {
          return { bindingId: 'b2', deviceRequestId: 'r2', deviceId: free };
        }
        if (String(url).includes('/commit')) {
          commitAttempts += 1;
          // Simulate server: approval not done yet — flow must keep waiting, not succeed.
          const err = Object.assign(new Error('DeviceApproval required'), {
            code: 'DEVICE_APPROVAL_REQUIRED',
            body: { code: 'DEVICE_APPROVAL_REQUIRED' },
          });
          throw err;
        }
        return {};
      },
    }),
  (err) => {
    const fail = describeAutoBindFailure(err);
    return fail.code === 'DEVICE_APPROVAL_TIMEOUT' || /TIMEOUT|timeout|Timed out/i.test(String(err?.message || err));
  },
);
check('P02-L07', commitAttempts > 0 && commitSuccess === 0, 'commit polled but never succeeded without approval');

const fail = describeAutoBindFailure(
  Object.assign(new Error('DEVICE_NOT_PAIRED'), { code: 'DEVICE_NOT_PAIRED' }),
);
check('P02-L08', fail.code === 'DEVICE_NOT_PAIRED', 'unpaired still rejected');

const report = {
  title: 'R558_P02_INDEPENDENT_ACCOUNT_LAB',
  status: 'REPORTED_PASS_LAB_ONLY',
  DEVICE_APPROVAL_REQUIRED: true,
  AUTO_REPLACE_CANDIDATE: false,
  PRODUCTION_E2E_SUCCESS: false,
  P02_FORMALLY_RESOLVED: false,
  P03_STATUS: 'NOT_RUN',
  P04_STATUS: 'NOT_RUN',
  P05_STATUS: 'NOT_RUN',
  note: 'Lab-only. Not independent wallet field E2E. P03–P05 not claimed.',
  checks,
  updatedAt: new Date().toISOString(),
};

writeFileSync(join(__dirname, 'P02-independent-account-lab.json'), `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify({ ok: true, pass: checks.length, out: 'P02-independent-account-lab.json' }));
