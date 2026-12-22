import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {
  AE_FORMAL_FLAGS,
  RECORD_TYPE,
  buildAuditLog,
  evaluateApprovalEvidence,
} from '../src/p14/lab-approval-evidence.mjs';

// P5 A-2 acceptance matrix AE01–AE12. Synthetic owners/devices/keys only; no production audit file is read.
const here = path.dirname(fileURLToPath(import.meta.url));
const KEY = Buffer.from('lab-synthetic-audit-key-not-a-secret');
const OTHER_KEY = Buffer.from('lab-another-synthetic-key');
const hex = (s) => createHash('sha256').update(s).digest('hex');
const OWNER_A = `41${'a1'.repeat(20)}`;
const OWNER_B = `41${'b2'.repeat(20)}`;
const DEV1 = hex('device-1');
const DEV2 = hex('device-2');
const REQ1 = 'req-00000001';
const REQ2 = 'req-00000002';
const PLAN1 = hex('plan-1');
const PLAN2 = hex('plan-2');
const NOW = 1_800_000_000_000;

const approved = (over = {}) => ({
  type: RECORD_TYPE.APPROVED, owner: OWNER_A, deviceId: DEV1, deviceRequestId: REQ1, planHash: PLAN1,
  approvedAt: NOW - 60_000, expiresAt: NOW + 600_000, ...over,
});
const revoked = (over = {}) => ({type: RECORD_TYPE.REVOKED, owner: OWNER_A, deviceId: DEV1, approvedAt: NOW - 30_000, ...over});
const legacy = (over = {}) => ({type: RECORD_TYPE.LEGACY, owner: OWNER_A, deviceId: DEV1, approvedAt: NOW - 86_400_000, ...over});

const query = (over = {}) => ({owner: OWNER_A, deviceId: DEV1, deviceRequestId: REQ1, planHash: PLAN1, now: NOW, key: KEY, ...over});
const evaluate = (entries, over = {}) => {
  const {text, anchor} = buildAuditLog(entries, KEY);
  return evaluateApprovalEvidence(query({auditText: text, anchor, ...over}));
};
const assertReject = (result, code, label = '') => {
  assert.equal(result.decision, 'REJECT', `${label} ${JSON.stringify(result)}`);
  assert.equal(result.code, code, label);
  assert.equal(result.grantsTrust, false);
  for (const [flag, value] of Object.entries(AE_FORMAL_FLAGS)) assert.equal(result[flag], value);
};

test('AE12: should only lab-verify complete synthetic evidence and never grant trust', () => {
  const result = evaluate([approved()]);
  assert.equal(result.decision, 'LAB_EVIDENCE_VERIFIED');
  assert.equal(result.grantsTrust, false);
  for (const [flag, value] of Object.entries(AE_FORMAL_FLAGS)) assert.equal(result[flag], value);
  // case variants of hex ids normalize identically
  assert.equal(evaluate([approved()], {owner: OWNER_A.toUpperCase(), deviceId: DEV1.toUpperCase()}).decision, 'LAB_EVIDENCE_VERIFIED');
  // a re-approval after a revocation is evidence again (new request), the old one is not
  const reApproved = [approved(), revoked(), approved({deviceRequestId: REQ2, planHash: PLAN2})];
  assert.equal(evaluate(reApproved, {deviceRequestId: REQ2, planHash: PLAN2}).decision, 'LAB_EVIDENCE_VERIFIED');
  assertReject(evaluate(reApproved), 'REQUEST_MISMATCH', 'old request after re-approval');
});

test('AE01: should reject when approval evidence is missing', () => {
  const empty = buildAuditLog([], KEY);
  for (const auditText of [undefined, null, '', '   \n', 42]) {
    assertReject(evaluateApprovalEvidence(query({auditText, anchor: empty.anchor})), 'EVIDENCE_MISSING', String(auditText));
  }
  // records exist, but none concern this owner or this device
  assertReject(evaluate([approved({owner: OWNER_B, deviceId: hex('x')})], {deviceId: hex('y')}), 'EVIDENCE_MISSING', 'unrelated records');
});

test('AE02: should reject when the audit file is truncated', () => {
  const {text, anchor} = buildAuditLog([approved(), approved({deviceRequestId: REQ2, planHash: PLAN2})], KEY);
  const lines = text.split('\n');
  const cases = {
    'last record dropped (chain still valid)': `${lines[0]}\n`,
    'cut mid-line without newline': text.slice(0, text.length - 25),
    'only newline-less prefix': lines[0],
    'empty while anchor expects records': '',
    undefinedText: undefined,
  };
  for (const [label, auditText] of Object.entries(cases)) {
    assertReject(evaluateApprovalEvidence(query({auditText, anchor})), 'AUDIT_TRUNCATED', label);
  }
  // an anchor from the shorter log cannot legitimize extra unanchored records
  const shorter = buildAuditLog([approved()], KEY);
  assertReject(evaluateApprovalEvidence(query({auditText: text, anchor: shorter.anchor})), 'AUDIT_UNANCHORED_RECORDS');
});

test('AE03: should reject tampered, reordered or re-sealed-with-wrong-chain records', () => {
  const {text, anchor} = buildAuditLog([approved(), approved({deviceRequestId: REQ2, planHash: PLAN2})], KEY);
  const lines = text.slice(0, -1).split('\n');
  const edit = (index, patch) => lines.map((line, i) => (i === index ? JSON.stringify({...JSON.parse(line), ...patch}) : line)).join('\n') + '\n';
  assertReject(evaluateApprovalEvidence(query({auditText: edit(0, {expiresAt: NOW + 10 ** 12}), anchor})), 'AUDIT_TAMPERED', 'expiry extended');
  assertReject(evaluateApprovalEvidence(query({auditText: edit(0, {planHash: PLAN2}), anchor})), 'AUDIT_TAMPERED', 'plan swapped');
  assertReject(evaluateApprovalEvidence(query({auditText: edit(1, {deviceId: DEV2}), anchor})), 'AUDIT_TAMPERED', 'device swapped');
  assertReject(evaluateApprovalEvidence(query({auditText: `${lines[1]}\n${lines[0]}\n`, anchor})), 'AUDIT_TAMPERED', 'reordered');
  // unknown extra field / garbage line fail strict parsing instead of being ignored
  assertReject(evaluateApprovalEvidence(query({auditText: edit(0, {extra: true}), anchor})), 'AUDIT_MALFORMED', 'unknown field');
  assertReject(evaluateApprovalEvidence(query({auditText: 'not-json\n', anchor})), 'AUDIT_MALFORMED', 'garbage');
});

test('AE03: should reject a different validly-chained log of equal length when the sealed anchor points at another head', () => {
  const real = buildAuditLog([approved(), approved({deviceRequestId: REQ2, planHash: PLAN2})], KEY);
  const swapped = buildAuditLog([approved(), approved({deviceRequestId: REQ2, planHash: PLAN2, expiresAt: NOW + 1_000})], KEY);
  assert.equal(evaluateApprovalEvidence(query({auditText: swapped.text, anchor: swapped.anchor})).decision, 'LAB_EVIDENCE_VERIFIED', 'control: the swapped log is internally consistent');
  assertReject(evaluateApprovalEvidence(query({auditText: swapped.text, anchor: real.anchor})), 'AUDIT_TAMPERED', 'anchor of another log');
});
test('AE04: should reject when the evidence source cannot be verified', () => {
  const {text, anchor} = buildAuditLog([approved()], KEY);
  assertReject(evaluateApprovalEvidence(query({auditText: text, anchor, key: OTHER_KEY})), 'SOURCE_UNVERIFIABLE', 'wrong key');
  for (const badAnchor of [undefined, null, {}, {...anchor, count: 5}, {...anchor, seal: 'f'.repeat(64)}, {...anchor, headSeal: 'e'.repeat(64)}]) {
    assertReject(evaluateApprovalEvidence(query({auditText: text, anchor: badAnchor})), 'SOURCE_UNVERIFIABLE', JSON.stringify(badAnchor)?.slice(0, 40));
  }
  for (const key of [undefined, '', Buffer.alloc(0), 7]) {
    assertReject(evaluateApprovalEvidence(query({auditText: text, anchor, key})), 'SOURCE_UNVERIFIABLE', `key ${String(key)}`);
  }
  // a log forged end-to-end with an attacker key is rejected even though it is internally consistent
  const forged = buildAuditLog([approved()], OTHER_KEY);
  assertReject(evaluateApprovalEvidence(query({auditText: forged.text, anchor: forged.anchor})), 'SOURCE_UNVERIFIABLE', 'forged with other key');
});

test('AE05: should reject evidence that belongs to another account', () => {
  assertReject(evaluate([approved({owner: OWNER_B})]), 'ACCOUNT_MISMATCH');
});

test('AE06: should reject evidence of another device and never inherit approval across devices', () => {
  assertReject(evaluate([approved({deviceId: DEV2})]), 'DEVICE_MISMATCH');
  // the account has a valid approval for DEV2; DEV1 only has a legacy row -> still rejected
  assertReject(evaluate([approved({deviceId: DEV2}), legacy()]), 'LEGACY_NO_DEVICE_APPROVAL');
});

test('AE07: should reject approvals for another request or plan', () => {
  assertReject(evaluate([approved({deviceRequestId: REQ2})]), 'REQUEST_MISMATCH', 'other request id');
  assertReject(evaluate([approved({planHash: PLAN2})]), 'REQUEST_MISMATCH', 'other plan hash');
});

test('AE08: should reject expired approvals, missing expiry and impossible times', () => {
  assertReject(evaluate([approved({expiresAt: NOW - 1})]), 'EXPIRED', 'expired');
  assertReject(evaluate([approved({expiresAt: null})]), 'EXPIRED', 'no expiry');
  assertReject(evaluate([approved({approvedAt: NOW + 5_000})]), 'EVIDENCE_TIME_INVALID', 'future approval');
  assertReject(evaluate([approved({expiresAt: NOW - 100_000})]), 'EVIDENCE_TIME_INVALID', 'expiry before approval');
  assert.equal(evaluate([approved({expiresAt: NOW})]).decision, 'LAB_EVIDENCE_VERIFIED', 'boundary: expiry == now is still valid');
});

test('AE09: should reject revoked approvals', () => {
  assertReject(evaluate([approved(), revoked()]), 'REVOKED');
  assertReject(evaluate([approved(), approved({deviceRequestId: REQ2, planHash: PLAN2}), revoked()], {deviceRequestId: REQ2, planHash: PLAN2}), 'REVOKED', 'later request also revoked');
  // revocation of another device does not revoke this one
  assert.equal(evaluate([approved(), revoked({deviceId: DEV2})]).decision, 'LAB_EVIDENCE_VERIFIED');
});

test('AE10: should reject historical bindings that lack a per-device approval', () => {
  assertReject(evaluate([legacy()]), 'LEGACY_NO_DEVICE_APPROVAL', 'legacy ledger');
  assertReject(evaluate([{...legacy(), type: RECORD_TYPE.AUTOBIND}]), 'LEGACY_NO_DEVICE_APPROVAL', 'autobind');
});

test('AE11: should reject contradicting evidence', () => {
  assertReject(evaluate([approved(), approved({planHash: PLAN2})]), 'EVIDENCE_CONFLICT', 'two plans for one request');
  assertReject(evaluate([approved(), approved({expiresAt: NOW + 1})]), 'EVIDENCE_CONFLICT', 'two expiries for one request');
});

test('should reject malformed query inputs deterministically (no coercion, string/number variants)', () => {
  const {text, anchor} = buildAuditLog([approved()], KEY);
  const bad = [
    {owner: undefined}, {owner: 41}, {owner: OWNER_A.slice(2)}, {deviceId: 7}, {deviceId: DEV1.slice(2)},
    {deviceRequestId: 1}, {deviceRequestId: ''}, {planHash: null}, {now: '1800000000000'}, {now: -1}, {now: 1.5},
  ];
  for (const patch of bad) assertReject(evaluateApprovalEvidence({...query({auditText: text, anchor}), ...patch}), 'INPUT_INVALID', JSON.stringify(patch));
  assertReject(evaluateApprovalEvidence(undefined), 'INPUT_INVALID');
});

test('should keep the evaluator isolated from production code and formal flags', () => {
  const source = fs.readFileSync(path.join(here, '../src/p14/lab-approval-evidence.mjs'), 'utf8');
  assert.equal(/from\s+['"][^'"]*(syncnode-v2\.4|\/server\/|device-binding|device-owner-binding)/.test(source), false);
  assert.ok(Object.isFrozen(AE_FORMAL_FLAGS) && Object.values(AE_FORMAL_FLAGS).every((v) => v === false));
  const status = JSON.parse(fs.readFileSync(path.join(here, '../STATUS.json'), 'utf8'));
  for (const [flag, value] of Object.entries(AE_FORMAL_FLAGS)) if (flag in status) assert.equal(status[flag], value, flag);
  assert.equal(status.K04_ENFORCEMENT, 'UNCHANGED');
  assert.equal(status.P5_APPROVAL_EVIDENCE_POLICY, 'FAIL_CLOSED');
});
