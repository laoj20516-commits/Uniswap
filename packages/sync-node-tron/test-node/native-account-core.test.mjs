import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { NILE, TRIGGER_ONLY_OPERATIONS } from '../scripts/gov-core.mjs';
import { root } from '../scripts/chain.mjs';
import { PERMIT2_ALLOWANCE_ABI } from '../scripts/wallet-execute-core.mjs';
import {
  ACTION_GRANT,
  ACTION_REVOKE,
  ACTIVE_PERMISSION_ID,
  DEFAULT_ACTIVE_OPERATIONS,
  PERMIT2_LOCKDOWN_ABI,
  accountPermissionProblems,
  buildGrantSteps,
  buildRevokeSteps,
  checkDefaultPermissionUpdateTx,
  checkPermissionUpdateTx,
  checkStepTx,
  computeNativePlanHash,
  defaultPermissionBody,
  expectedState,
  isDefaultPermission,
  nativeLayout,
  nativePermissionBody,
  recoverTxSigner,
  stateMismatches,
  tallySignatures,
} from '../scripts/native-account-core.mjs';

const require = createRequire(import.meta.url);
const { ethers } = require('ethers');

const KEYS = ['11', '22', '33', '44'].map((b) => new ethers.SigningKey('0x' + b.repeat(32)));
const hex41Of = (key) => '41' + ethers.computeAddress(key).slice(2).toLowerCase();
const [A, B, C, OUTSIDER] = KEYS.map(hex41Of);
const [KEY_A, KEY_B, KEY_C, KEY_OUT] = KEYS;
const TOKEN = '41eca9bc828a3005b9a3b909f2cc5c2a54794de05f';
const PERMIT2 = NILE.permit2Hex41;
const SPENDER = '417826e5ed3d8e31ac11a6824e00911b12759c5481';
const AMOUNT = 1_000_000n;
const EXPIRATION = 1_800_086_400n;
const FEE_LIMIT = 100_000_000;
const WINDOW = 30 * 60 * 1000;
const NOW = 1_790_000_000_000;
// The account is its own first key: 2-of-3 over the original address A, B and C.
const LAYOUT = { accountHex41: A, keys: [{ hex41: C, weight: 1 }, { hex41: A, weight: 1 }, { hex41: B, weight: 1 }], threshold: 2 };
const kinds = (steps) => steps.map((s) => s.kind);
const signTx = (key, txID) => key.sign('0x' + txID).serialized.slice(2);
const hexWord = (n) => n.toString(16).padStart(16, '0');
const envelope = (rawHex, extra = {}) => ({ txID: ethers.sha256('0x' + rawHex).slice(2), raw_data_hex: rawHex, visible: false, ...extra });

function permissionTx(body = nativePermissionBody(LAYOUT), { permissionId, expiration = NOW + WINDOW } = {}) {
  const { visible: _v, ...value } = structuredClone(body);
  const contract = { type: 'AccountPermissionUpdateContract', parameter: { value } };
  if (permissionId !== undefined) contract.Permission_id = permissionId;
  return envelope('0a02abcd' + 'ef'.repeat(8) + hexWord(expiration), { raw_data: { contract: [contract], expiration } });
}

function stepTx(step, { owner = A, permissionId = ACTIVE_PERMISSION_ID, target = step.targetHex41, data = step.data, callValue, feeLimit = FEE_LIMIT, expiration = NOW + WINDOW } = {}) {
  const value = { owner_address: owner, contract_address: target, data: data.slice(2) };
  if (callValue !== undefined) value.call_value = callValue;
  const contract = { type: 'TriggerSmartContract', parameter: { value } };
  if (permissionId !== null) contract.Permission_id = permissionId;
  return envelope('0a02abcd' + owner + target + data.slice(2) + hexWord(expiration), { raw_data: { contract: [contract], fee_limit: feeLimit, expiration } });
}

function grantPlan(initialErc20 = 0n) {
  const initial = { erc20Allowance: initialErc20, permit2Amount: 0n, permit2Expiration: 0n, permit2Nonce: 0n };
  const steps = buildGrantSteps(ethers, { tokenHex41: TOKEN, permit2Hex41: PERMIT2, spenderHex41: SPENDER, amount: AMOUNT, expiration: EXPIRATION, currentErc20Allowance: initialErc20 });
  return {
    planId: 'c'.repeat(32), chainId: NILE.chainId, action: ACTION_GRANT, accountHex41: A, tokenHex41: TOKEN, permit2Hex41: PERMIT2, spenderHex41: SPENDER,
    amount: AMOUNT, expiration: EXPIRATION, keys: LAYOUT.keys, threshold: LAYOUT.threshold, initial, steps,
  };
}

test('should accept only weighted multisig layouts where no single key reaches the threshold', () => {
  const l = nativeLayout(LAYOUT);
  assert.deepEqual(l.keys.map((k) => k.hex41), [A, B, C].sort());
  assert.equal(l.threshold, 2);
  assert.equal(nativeLayout({ accountHex41: A, keys: [{ hex41: A, weight: 2 }, { hex41: B, weight: 1 }, { hex41: C, weight: 1 }], threshold: 3 }).threshold, 3);
  const bad = (patch, pattern) => assert.throws(() => nativeLayout({ ...LAYOUT, ...patch }), pattern);
  bad({ keys: [{ hex41: B, weight: 1 }] }, /2\.\.5 keys/);
  bad({ keys: [A, B, C, OUTSIDER, '41' + 'ab'.repeat(20), '41' + 'cd'.repeat(20)].map((hex41) => ({ hex41, weight: 1 })) }, /2\.\.5 keys/);
  bad({ keys: [{ hex41: A, weight: 1 }, { hex41: A, weight: 1 }] }, /duplicate/);
  bad({ keys: [{ hex41: A, weight: 0 }, { hex41: B, weight: 1 }] }, /weight/);
  bad({ keys: [{ hex41: A, weight: 1.5 }, { hex41: B, weight: 1 }] }, /weight/);
  bad({ threshold: 4 }, /threshold/);
  bad({ threshold: 0 }, /threshold/);
  bad({ keys: [{ hex41: A, weight: 2 }, { hex41: B, weight: 1 }, { hex41: C, weight: 1 }] }, /alone reaches the threshold/);
  bad({ threshold: 1 }, /alone reaches the threshold/);
  bad({ keys: [{ hex41: '41' + '00'.repeat(20), weight: 1 }, { hex41: B, weight: 1 }] }, /not a TRON address/);
  bad({ accountHex41: 'T123' }, /Account/);
});

test('should build the owner + Trigger-only active permission body and refuse any other permission update', () => {
  const body = nativePermissionBody(LAYOUT);
  assert.equal(body.owner_address, A);
  assert.deepEqual(body.owner.keys, body.actives[0].keys);
  assert.deepEqual([body.owner.threshold, body.actives.length, body.actives[0].type, body.actives[0].operations], [2, 1, 2, TRIGGER_ONLY_OPERATIONS]);

  const check = (tx, nowMs = NOW) => checkPermissionUpdateTx(ethers, tx, { layout: LAYOUT, nowMs, windowMs: WINDOW }).join('; ');
  assert.equal(check(permissionTx()), '');
  assert.equal(check(permissionTx(body, { permissionId: 0 })), '');
  assert.match(check(permissionTx(body, { permissionId: 2 })), /owner permission$|under the owner permission/);
  const mutate = (fn) => {
    const b = structuredClone(body);
    fn(b);
    return check(permissionTx(b));
  };
  assert.match(mutate((b) => (b.owner_address = B)), /owner_address/);
  assert.match(mutate((b) => (b.owner.threshold = 1)), /owner permission differs/);
  assert.match(mutate((b) => (b.owner.keys[0].weight = 2)), /owner permission differs/);
  assert.match(mutate((b) => (b.owner.keys[0].address = OUTSIDER)), /owner permission differs/);
  assert.match(mutate((b) => (b.actives[0].keys = b.actives[0].keys.slice(1))), /active permission differs/);
  assert.match(mutate((b) => (b.actives[0].operations = 'ff'.repeat(32))), /only TriggerSmartContract/);
  assert.match(mutate((b) => b.actives.push(structuredClone(b.actives[0]))), /exactly one active/);
  assert.match(mutate((b) => (b.witness = { type: 1, threshold: 1, keys: [] })), /witness/);
  assert.match(check({ ...permissionTx(), signature: ['00'] }), /already signed/);
  assert.match(check(permissionTx(), NOW + WINDOW), /expired/);
  assert.match(check({ ...permissionTx(), txID: 'ab'.repeat(32) }), /sha256/);
  assert.match(check(stepTx(grantPlan().steps[0])), /not a single AccountPermissionUpdateContract/);
});

test('should build and check a restore-to-default permission update', () => {
  const body = defaultPermissionBody(A);
  assert.equal(body.owner_address, A);
  assert.deepEqual(body.owner, { type: 0, permission_name: 'owner', threshold: 1, keys: [{ address: A, weight: 1 }] });
  assert.equal(body.actives[0].operations, DEFAULT_ACTIVE_OPERATIONS);
  assert.deepEqual(body.actives[0].keys, [{ address: A, weight: 1 }]);
  const check = (tx, nowMs = NOW) => checkDefaultPermissionUpdateTx(ethers, tx, { accountHex41: A, nowMs, windowMs: WINDOW }).join('; ');
  assert.equal(check(permissionTx(body)), '');
  assert.match(check(permissionTx(nativePermissionBody(LAYOUT))), /owner permission is not the default|active permission is not the default|default operations/);
  assert.match(check(permissionTx(body, { permissionId: 2 })), /under the owner permission/);
  const mutate = (fn) => {
    const b = structuredClone(body);
    fn(b);
    return check(permissionTx(b));
  };
  assert.match(mutate((b) => (b.owner.keys[0].address = B)), /owner permission is not the default/);
  assert.match(mutate((b) => (b.actives[0].operations = TRIGGER_ONLY_OPERATIONS)), /default operations bitmap/);
});

test('should tell the default permission from the layout on a getaccount response', () => {
  const keys = nativeLayout(LAYOUT).keys.map((k) => ({ address: k.hex41, weight: k.weight }));
  const converted = {
    owner_permission: { permission_name: 'owner', threshold: 2, keys },
    active_permission: [{ type: 'Active', id: 2, permission_name: 'active', threshold: 2, operations: TRIGGER_ONLY_OPERATIONS, keys }],
  };
  assert.deepEqual(accountPermissionProblems(converted, LAYOUT), []);
  assert.equal(isDefaultPermission(converted, A), false);
  const fresh = { owner_permission: { permission_name: 'owner', threshold: 1, keys: [{ address: A, weight: 1 }] }, active_permission: [{ id: 2, threshold: 1, keys: [{ address: A, weight: 1 }], operations: '7fff1fc0033e' }] };
  assert.equal(isDefaultPermission(fresh, A), true);
  assert.equal(isDefaultPermission({}, A), true);
  assert.match(accountPermissionProblems(fresh, LAYOUT).join('; '), /owner permission differs/);
  assert.match(accountPermissionProblems({ ...converted, active_permission: [{ ...converted.active_permission[0], id: 3 }] }, LAYOUT).join('; '), /active permission differs/);
  assert.match(accountPermissionProblems({ ...converted, active_permission: [{ ...converted.active_permission[0], operations: 'ff'.repeat(32) }] }, LAYOUT).join('; '), /only TriggerSmartContract/);
  assert.match(accountPermissionProblems({ ...converted, witness_permission: { keys } }, LAYOUT).join('; '), /witness/);
});

test('should order grant / revoke steps by the current allowances and track the expected state after each step', () => {
  for (const [current, want] of [[0n, ['ERC20_APPROVE_PERMIT2', 'PERMIT2_APPROVE']], [AMOUNT, ['PERMIT2_APPROVE']], [5n, ['ERC20_APPROVE_ZERO', 'ERC20_APPROVE_PERMIT2', 'PERMIT2_APPROVE']]]) {
    assert.deepEqual(kinds(grantPlan(current).steps), want);
  }
  const revoke = (erc20, p2) => kinds(buildRevokeSteps(ethers, { tokenHex41: TOKEN, permit2Hex41: PERMIT2, spenderHex41: SPENDER, currentErc20Allowance: erc20, permit2Amount: p2 }));
  assert.deepEqual(revoke(AMOUNT, AMOUNT), ['ERC20_APPROVE_ZERO', 'PERMIT2_LOCKDOWN']);
  assert.deepEqual(revoke(0n, AMOUNT), ['PERMIT2_LOCKDOWN']);
  assert.deepEqual(revoke(AMOUNT, 0n), ['ERC20_APPROVE_ZERO']);
  assert.deepEqual(revoke(0n, 0n), []);

  const permit2Abi = JSON.parse(fs.readFileSync(path.join(root, 'test/fixtures/Permit2.evm.json'), 'utf8')).abi;
  const lockdown = new ethers.Interface(PERMIT2_LOCKDOWN_ABI);
  assert.equal(lockdown.getFunction('lockdown').selector, new ethers.Interface(permit2Abi).getFunction('lockdown').selector);
  assert.equal(new ethers.Interface(PERMIT2_ALLOWANCE_ABI).getFunction('approve').selector, new ethers.Interface(permit2Abi).getFunction('approve').selector);
  const [lock] = buildRevokeSteps(ethers, { tokenHex41: TOKEN, permit2Hex41: PERMIT2, spenderHex41: SPENDER, currentErc20Allowance: 0n, permit2Amount: 1n });
  const [[pair]] = lockdown.decodeFunctionData('lockdown', lock.data);
  assert.deepEqual([lock.targetHex41, pair.token.toLowerCase(), pair.spender.toLowerCase()], [PERMIT2, '0x' + TOKEN.slice(2), '0x' + SPENDER.slice(2)]);

  const p = grantPlan(5n);
  assert.deepEqual(expectedState(p, 0), { erc20Allowance: 5n, permit2Amount: 0n, permit2Expiration: 0n, permit2Nonce: 0n });
  assert.equal(expectedState(p, 1).erc20Allowance, 0n);
  assert.equal(expectedState(p, 2).erc20Allowance, AMOUNT);
  assert.deepEqual(expectedState(p, 3), { erc20Allowance: AMOUNT, permit2Amount: AMOUNT, permit2Expiration: EXPIRATION, permit2Nonce: 0n });
  assert.deepEqual(stateMismatches({ erc20Allowance: AMOUNT, permit2Amount: AMOUNT, permit2Expiration: EXPIRATION, permit2Nonce: 1n }, expectedState(p, 3)), ['permit2Nonce']);
  assert.deepEqual(stateMismatches(expectedState(p, 3), expectedState(p, 3)), []);
});

test('should change the plan hash with every term, ignore key order and refuse malformed plans', () => {
  const p = grantPlan();
  const h = computeNativePlanHash(ethers, p);
  assert.match(h, /^0x[0-9a-f]{64}$/);
  assert.equal(computeNativePlanHash(ethers, { ...p, keys: [...p.keys].reverse(), amount: String(AMOUNT), chainId: String(NILE.chainId) }), h);
  for (const changed of [
    { planId: 'd'.repeat(32) },
    { chainId: 728126428 },
    { accountHex41: B, keys: [{ hex41: A, weight: 1 }, { hex41: B, weight: 1 }, { hex41: C, weight: 1 }] },
    { spenderHex41: OUTSIDER },
    { amount: AMOUNT + 1n },
    { expiration: EXPIRATION + 1n },
    { threshold: 3 },
    { keys: [{ hex41: A, weight: 1 }, { hex41: B, weight: 1 }, { hex41: OUTSIDER, weight: 1 }] },
    { initial: { ...p.initial, permit2Nonce: 1n } },
    { steps: p.steps.slice(1) },
  ]) {
    assert.notEqual(computeNativePlanHash(ethers, { ...p, ...changed }), h);
  }
  assert.throws(() => computeNativePlanHash(ethers, { ...p, action: 'TRANSFER' }), /action/);
  assert.throws(() => computeNativePlanHash(ethers, { ...p, steps: [] }), /at least one step/);
  assert.throws(() => computeNativePlanHash(ethers, { ...p, steps: [{ ...p.steps[0], kind: 'TRANSFER' }] }), /kind/);
  assert.throws(() => computeNativePlanHash(ethers, { ...p, amount: 0n }), /amount/);
  assert.throws(() => computeNativePlanHash(ethers, { ...p, action: ACTION_REVOKE }), /revoke plan/);
  assert.throws(() => computeNativePlanHash(ethers, { ...p, threshold: 1 }), /alone reaches/);
  const revoke = { ...p, action: ACTION_REVOKE, amount: 0n, expiration: 0n, steps: buildRevokeSteps(ethers, { tokenHex41: TOKEN, permit2Hex41: PERMIT2, spenderHex41: SPENDER, currentErc20Allowance: 1n, permit2Amount: 1n }) };
  assert.match(computeNativePlanHash(ethers, revoke), /^0x[0-9a-f]{64}$/);
});

test('should accept a step transaction only from the account under active permission 2 with the planned call', () => {
  const step = grantPlan().steps[1];
  const check = (tx, nowMs = NOW) => checkStepTx(ethers, tx, { accountHex41: A, step, feeLimit: FEE_LIMIT, nowMs, windowMs: WINDOW }).join('; ');
  assert.equal(check(stepTx(step)), '');
  assert.match(check(stepTx(step, { permissionId: null })), /Permission_id is 0/);
  assert.match(check(stepTx(step, { permissionId: 3 })), /Permission_id is 3/);
  assert.match(check(stepTx(step, { owner: B })), /owner_address/);
  assert.match(check(stepTx(step, { target: TOKEN })), /contract_address/);
  assert.match(check(stepTx(step, { data: grantPlan().steps[0].data })), /calldata/);
  assert.match(check(stepTx(step, { callValue: 1 })), /TRX/);
  assert.match(check(stepTx(step, { feeLimit: FEE_LIMIT + 1 })), /fee_limit/);
  assert.match(check({ ...stepTx(step), txID: 'ab'.repeat(32) }), /sha256/);
  assert.match(check(stepTx(step), NOW + WINDOW), /expired/);
  assert.equal(check(stepTx(step), null), '');
  const tampered = stepTx(step);
  tampered.raw_data_hex = '0a02abcd';
  tampered.txID = ethers.sha256('0x0a02abcd').slice(2);
  assert.match(check(tampered, null), /does not carry the checked call/);
});

test('should count only distinct layout keys toward the threshold, the original key alone staying below it', () => {
  const tx = stepTx(grantPlan().steps[0]);
  const tally = (sigs, layout = LAYOUT) => tallySignatures(ethers, { ...tx, signature: sigs }, layout);
  const sa = signTx(KEY_A, tx.txID);
  assert.equal(recoverTxSigner(ethers, tx.txID, sa), A);
  assert.deepEqual(tally([sa]), { signers: [A], weight: 1, enough: false, problems: [] });
  assert.deepEqual(tally([sa, signTx(KEY_C, tx.txID)]), { signers: [A, C], weight: 2, enough: true, problems: [] });
  assert.equal(tally([signTx(KEY_B, tx.txID), signTx(KEY_C, tx.txID)]).enough, true);
  assert.match(tally([sa, sa]).problems.join(), /repeats key/);
  assert.equal(tally([sa, sa]).enough, false);
  assert.match(tally([sa, signTx(KEY_OUT, tx.txID)]).problems.join(), /not a key of the layout/);
  assert.match(tally([sa, '00'.repeat(65)]).problems.join(), /does not recover/);
  assert.equal(tally([sa, signTx(KEY_B, tx.txID), signTx(KEY_OUT, tx.txID)]).enough, false);
  const weighted = { accountHex41: A, keys: [{ hex41: A, weight: 2 }, { hex41: B, weight: 1 }, { hex41: C, weight: 1 }], threshold: 3 };
  assert.equal(tally([sa], weighted).enough, false);
  assert.equal(tally([signTx(KEY_B, tx.txID), signTx(KEY_C, tx.txID)], weighted).enough, false);
  assert.deepEqual(tally([sa, signTx(KEY_C, tx.txID)], weighted), { signers: [A, C], weight: 3, enough: true, problems: [] });
});
