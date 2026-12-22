import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {
  FORMAL_FLAGS,
  LAB_EVENT,
  LAB_STATE,
  applyLabEvent,
  createLabMachine,
  evaluateAuthorization,
  expectedIntegrityDigest,
  restoreLabMachine,
  serializeLabMachine,
} from '../src/p13/lab-custody-state-machine.mjs';

// P5-R04 CT01–CT10. Synthetic accounts/data/keys only; no wallet credential, vault or upload path.
const here = path.dirname(fileURLToPath(import.meta.url));
const MODULE_PATH = path.join(here, '../src/p13/lab-custody-state-machine.mjs');
const ACCT_A = 'LAB-ACCOUNT-A';
const ACCT_B = 'LAB-ACCOUNT-B';
const DATA = createHash('sha256').update('synthetic-lab-data-A').digest('hex');
const SEAL_KEY = Buffer.from('lab-synthetic-seal-key-not-a-secret');

const store = (m, accountId = ACCT_A, dataDigest = DATA) => applyLabEvent(m, {type: LAB_EVENT.STORE_DATA, accountId, dataDigest});
const begin = (m, accountId = ACCT_A) => applyLabEvent(m, {type: LAB_EVENT.BEGIN_INITIALIZATION, accountId});
const complete = (m, integrityDigest, accountId = ACCT_A) => applyLabEvent(m, {type: LAB_EVENT.COMPLETE_INITIALIZATION, accountId, integrityDigest});
const requestApproval = (m, accountId = ACCT_A) => applyLabEvent(m, {type: LAB_EVENT.REQUEST_APPROVAL, accountId});
const goodDigest = (accountId = ACCT_A, data = DATA) => expectedIntegrityDigest(accountId, data);

function toState(target) {
  let m = createLabMachine();
  const steps = [
    () => store(m), () => begin(m), () => complete(m, goodDigest()), () => requestApproval(m),
  ];
  const order = [LAB_STATE.DATA_STORED, LAB_STATE.INITIALIZATION_PENDING, LAB_STATE.INTEGRITY_VERIFIED, LAB_STATE.APPROVAL_PENDING];
  for (let i = 0; i < order.length && m.state !== target; i++) {
    const r = steps[i]();
    assert.equal(r.ok, true);
    m = r.machine;
  }
  assert.equal(m.state, target);
  return m;
}

test('CT01: should not claim readiness when the lab is not configured', () => {
  const m = createLabMachine();
  assert.equal(m.state, LAB_STATE.NOT_CONFIGURED);
  assert.equal(evaluateAuthorization(m, {}).authorized, false);
  assert.equal(evaluateAuthorization(m, {}).code, 'NOT_AWAITING_APPROVAL');
  assert.equal(begin(m).ok, false);
});

test('CT02: should not claim initialization after data was only stored', () => {
  const r = store(createLabMachine());
  assert.equal(r.state, LAB_STATE.DATA_STORED);
  assert.equal(r.authorizes, false);
  assert.equal(complete(r.machine, goodDigest()).code, 'ILLEGAL_TRANSITION');
  assert.equal(requestApproval(r.machine).code, 'ILLEGAL_TRANSITION');
});

test('CT03: should stay blocked while initialization is pending', () => {
  const m = toState(LAB_STATE.INITIALIZATION_PENDING);
  assert.equal(requestApproval(m).code, 'ILLEGAL_TRANSITION');
  assert.equal(requestApproval(m).state, LAB_STATE.INITIALIZATION_PENDING);
  assert.equal(evaluateAuthorization(m, {}).authorized, false);
});

test('CT04: should reject when integrity evidence is wrong, missing or for other data, and stay terminal', () => {
  const pending = toState(LAB_STATE.INITIALIZATION_PENDING);
  const wrongEvidence = [undefined, null, '', 'zz', 'a'.repeat(64), goodDigest(ACCT_A, createHash('sha256').update('other').digest('hex')), goodDigest(ACCT_B)];
  for (const evidence of wrongEvidence) {
    const r = complete(pending, evidence);
    assert.equal(r.state, LAB_STATE.INTEGRITY_FAILED, String(evidence));
    assert.equal(r.code, 'INTEGRITY_FAILED');
    assert.equal(r.machine.integrityEvidence, null);
    // terminal: nothing moves it on, not even correct evidence afterwards
    for (const next of [begin(r.machine), complete(r.machine, goodDigest()), requestApproval(r.machine), store(r.machine)]) {
      assert.equal(next.ok, false);
      assert.equal(next.state, LAB_STATE.INTEGRITY_FAILED);
    }
  }
});

test('CT05: should not authorize automatically when integrity is verified', () => {
  const m = toState(LAB_STATE.INTEGRITY_VERIFIED);
  assert.equal(evaluateAuthorization(m, {accountId: ACCT_A, holderSignature: 'x', dataDigest: DATA}).authorized, false);
  assert.equal(evaluateAuthorization(m, {accountId: ACCT_A, holderSignature: 'x', dataDigest: DATA}).code, 'NOT_AWAITING_APPROVAL');
  const approval = requestApproval(m);
  assert.equal(approval.state, LAB_STATE.APPROVAL_PENDING);
  assert.equal(approval.authorizes, false);
});

test('CT06: should reject when the holder approval is missing or does not match account and data', () => {
  const m = toState(LAB_STATE.APPROVAL_PENDING);
  const bad = [undefined, null, {}, {accountId: ACCT_A}, {accountId: ACCT_B, holderSignature: 's', dataDigest: DATA}, {accountId: ACCT_A, holderSignature: '', dataDigest: DATA}, {accountId: ACCT_A, holderSignature: 's', dataDigest: 'f'.repeat(64)}];
  for (const approval of bad) {
    const r = evaluateAuthorization(m, approval);
    assert.equal(r.authorized, false);
    assert.equal(r.code, 'HOLDER_APPROVAL_MISSING_OR_INVALID');
  }
  // a well-formed approval is still not an authorization produced by the lab model
  const ok = evaluateAuthorization(m, {accountId: ACCT_A, holderSignature: 'synthetic', dataDigest: DATA});
  assert.equal(ok.authorized, false);
  assert.equal(ok.code, 'APPROVAL_OUTSIDE_LAB_MODEL');
});

test('CT07: should reject lab data and events that belong to another account', () => {
  const m = toState(LAB_STATE.DATA_STORED);
  for (const attempt of [begin(m, ACCT_B), store(m, ACCT_B), complete(toState(LAB_STATE.INITIALIZATION_PENDING), goodDigest(ACCT_B), ACCT_B), requestApproval(toState(LAB_STATE.INTEGRITY_VERIFIED), ACCT_B)]) {
    assert.equal(attempt.ok, false);
    assert.equal(attempt.code, 'ACCOUNT_MISMATCH');
  }
  // helpers default `accountId`, so malformed ids go through applyLabEvent directly
  for (const bad of [undefined, null, 7, '', '../etc', 'a'.repeat(65)]) {
    assert.equal(applyLabEvent(m, {type: LAB_EVENT.BEGIN_INITIALIZATION, accountId: bad}).code, 'ACCOUNT_INVALID', String(bad));
  }
});

test('CT08: should reject every illegal transition and leave the machine unchanged', () => {
  const events = Object.values(LAB_EVENT);
  const legal = {
    [LAB_STATE.NOT_CONFIGURED]: [LAB_EVENT.STORE_DATA],
    [LAB_STATE.DATA_STORED]: [LAB_EVENT.BEGIN_INITIALIZATION],
    [LAB_STATE.INITIALIZATION_PENDING]: [LAB_EVENT.COMPLETE_INITIALIZATION],
    [LAB_STATE.INTEGRITY_VERIFIED]: [LAB_EVENT.REQUEST_APPROVAL],
    [LAB_STATE.INTEGRITY_FAILED]: [],
    [LAB_STATE.APPROVAL_PENDING]: [],
  };
  const machines = {
    [LAB_STATE.NOT_CONFIGURED]: createLabMachine(),
    [LAB_STATE.DATA_STORED]: toState(LAB_STATE.DATA_STORED),
    [LAB_STATE.INITIALIZATION_PENDING]: toState(LAB_STATE.INITIALIZATION_PENDING),
    [LAB_STATE.INTEGRITY_VERIFIED]: toState(LAB_STATE.INTEGRITY_VERIFIED),
    [LAB_STATE.INTEGRITY_FAILED]: complete(toState(LAB_STATE.INITIALIZATION_PENDING), 'bad').machine,
    [LAB_STATE.APPROVAL_PENDING]: toState(LAB_STATE.APPROVAL_PENDING),
  };
  for (const [state, machine] of Object.entries(machines)) {
    for (const type of events) {
      if (legal[state].includes(type)) continue;
      const r = applyLabEvent(machine, {type, accountId: ACCT_A, dataDigest: DATA, integrityDigest: goodDigest()});
      assert.equal(r.ok, false, `${state} + ${type}`);
      assert.equal(r.code, 'ILLEGAL_TRANSITION');
      assert.equal(r.machine, machine, 'rejected event must return the same machine');
    }
  }
  assert.equal(applyLabEvent(createLabMachine(), {type: 'FORCE_READY', accountId: ACCT_A}).code, 'EVENT_UNKNOWN');
  assert.equal(applyLabEvent({state: 'LAB_READY'}, {type: LAB_EVENT.STORE_DATA, accountId: ACCT_A}).code, 'MACHINE_INVALID');
  assert.equal(store(createLabMachine(), ACCT_A, 'not-hex').code, 'DATA_DIGEST_INVALID');
});

test('CT09: should keep the safety constraints after a process restart', () => {
  // Arrange: persist a verified machine, then restore it in a brand-new Node process
  const verified = toState(LAB_STATE.INTEGRITY_VERIFIED);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'p13-ct09-'));
  const file = path.join(dir, 'snapshot.json');
  fs.writeFileSync(file, serializeLabMachine(verified, SEAL_KEY));
  try {
    const script = `
      import fs from 'node:fs';
      import {restoreLabMachine, applyLabEvent, evaluateAuthorization, LAB_EVENT} from ${JSON.stringify(new URL('file:///' + MODULE_PATH.replaceAll('\\', '/')).href)};
      const r = restoreLabMachine(fs.readFileSync(${JSON.stringify(file)}, 'utf8'), Buffer.from(${JSON.stringify(SEAL_KEY.toString())}));
      const illegal = applyLabEvent(r.machine, {type: LAB_EVENT.BEGIN_INITIALIZATION, accountId: 'LAB-ACCOUNT-A'});
      const foreign = applyLabEvent(r.machine, {type: LAB_EVENT.REQUEST_APPROVAL, accountId: 'LAB-ACCOUNT-B'});
      console.log(JSON.stringify({ok: r.ok, state: r.machine.state, illegal: illegal.code, foreign: foreign.code, auth: evaluateAuthorization(r.machine, {}).authorized}));
    `;
    // Act
    const child = spawnSync(process.execPath, ['--input-type=module', '-e', script], {encoding: 'utf8'});
    // Assert
    assert.equal(child.status, 0, child.stderr);
    assert.deepEqual(JSON.parse(child.stdout.trim()), {ok: true, state: LAB_STATE.INTEGRITY_VERIFIED, illegal: 'ILLEGAL_TRANSITION', foreign: 'ACCOUNT_MISMATCH', auth: false});
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }

  // tampered / forged snapshots are refused rather than trusted
  const text = serializeLabMachine(toState(LAB_STATE.DATA_STORED), SEAL_KEY);
  assert.equal(restoreLabMachine(text, SEAL_KEY).ok, true);
  assert.equal(restoreLabMachine(text, Buffer.from('another-key')).code, 'SNAPSHOT_SEAL_INVALID');
  const outer = JSON.parse(text);
  const forgedPayload = JSON.stringify({...JSON.parse(outer.payload), state: LAB_STATE.APPROVAL_PENDING});
  assert.equal(restoreLabMachine(JSON.stringify({payload: forgedPayload, seal: outer.seal}), SEAL_KEY).code, 'SNAPSHOT_SEAL_INVALID');
  // a correctly sealed but inconsistent snapshot (verified state without integrity evidence) is also refused
  const inconsistent = serializeLabMachine({...toState(LAB_STATE.DATA_STORED), state: LAB_STATE.INTEGRITY_VERIFIED}, SEAL_KEY);
  assert.equal(restoreLabMachine(inconsistent, SEAL_KEY).code, 'SNAPSHOT_STATE_INCONSISTENT');
  for (const junk of ['', 'not json', '{}', JSON.stringify({payload: 1, seal: 2}), null, undefined]) {
    assert.equal(restoreLabMachine(junk, SEAL_KEY).ok, false);
  }
});

test('CT10: should keep production gates and formal flags isolated from the lab model', () => {
  // Every result carries the frozen all-false flag set
  const results = [store(createLabMachine()), begin(createLabMachine()), complete(toState(LAB_STATE.INITIALIZATION_PENDING), goodDigest()), requestApproval(toState(LAB_STATE.INTEGRITY_VERIFIED))];
  for (const r of results) for (const [flag, value] of Object.entries(FORMAL_FLAGS)) assert.equal(r[flag], value);
  assert.ok(Object.isFrozen(FORMAL_FLAGS));
  assert.ok(Object.values(FORMAL_FLAGS).every((v) => v === false));
  // The model has no import path into production server/web code
  const source = fs.readFileSync(MODULE_PATH, 'utf8');
  assert.equal(/from\s+['"][^'"]*(syncnode-v2\.4|\/server\/|device-trust-validator|v25-)/.test(source), false);
  // Production K04 rule still present and unchanged in meaning
  const validator = fs.readFileSync(path.join(here, '../../syncnode-v2.4/web/pwa/device-trust-validator.js'), 'utf8');
  assert.match(validator, /depositReadyClaim && snap\.deposit\?\.vaultIntegrityVerified !== true/);
  assert.match(validator, /DEPOSIT_READY_WITHOUT_INTEGRITY/);
  // Formal status stays untouched
  const status = JSON.parse(fs.readFileSync(path.join(here, '../STATUS.json'), 'utf8'));
  for (const [flag, value] of Object.entries(FORMAL_FLAGS)) if (flag in status) assert.equal(status[flag], value, flag);
  assert.equal(status.K04_ENFORCEMENT, 'UNCHANGED');
  assert.equal(status.RELEASE_STATUS, 'PENDING_VALIDATION');
});
