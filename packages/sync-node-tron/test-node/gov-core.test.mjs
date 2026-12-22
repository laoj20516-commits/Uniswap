import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import {
  GOVERNANCE_ACCOUNT_MODE,
  GOVERNANCE_PERMISSION_ID,
  MSIG_FIRST_MODE,
  SIGNING_WINDOW_MS,
  TRIGGER_ONLY_OPERATIONS,
  appendsOneSignature,
  checkGovernanceTx,
  checkPermissionUpdateTx,
  governanceCalldata,
  governanceOperation,
  hashOperationBatch,
} from '../scripts/gov-core.mjs';
import { hashOperationBatch as treHash, operationsBitmap, permissionUpdateBody } from '../scripts/tre-core.mjs';
import { loadArtifacts } from '../scripts/chain.mjs';
import { parseGovConfig } from '../scripts/gov-deploy.mjs';

const require = createRequire(import.meta.url);
const { ethers } = require('ethers');
const { normalizeTronAddress } = require('../scripts/tron-address.cjs');

const abis = Object.fromEntries(Object.entries(loadArtifacts()).map(([k, a]) => [k, a.abi]));
const addr = (n) => normalizeTronAddress('0x' + n.toString(16).padStart(40, '0'));
const [gov, a, b, c, owner, timelock, factory, dataNode, v2, v3, spender] = Array.from({ length: 11 }, (_, i) => addr(0x1000 + i));
const manifest = {
  network: 'nile',
  hex41: { governance: gov.hex41, nodeOwner: owner.hex41, timelock: timelock.hex41, factory: factory.hex41, dataNode: dataNode.hex41, syncEngineV2: v2.hex41, syncEngineV3: v3.hex41, spender: spender.hex41 },
  timelockDelaySeconds: 600,
};

/** A TriggerSmartContract shaped like the node returns it, with a consistent txID. */
function triggerTx({ data, permissionId = GOVERNANCE_PERMISSION_ID, owner: o = gov.hex41, target = timelock.hex41, expiration = Date.now() + 20 * 60_000, feeLimit = 1e9 }) {
  const rawHex = '0a02' + o + target + data.slice(2);
  const contract = { type: 'TriggerSmartContract', parameter: { value: { owner_address: o, contract_address: target, data: data.slice(2) } } };
  if (permissionId) contract.Permission_id = permissionId;
  return { txID: ethers.sha256('0x' + rawHex).slice(2), raw_data: { contract: [contract], expiration, fee_limit: feeLimit }, raw_data_hex: rawHex };
}

test('trigger-only bitmap equals the TRE helper for contract type 31', () => {
  assert.equal(TRIGGER_ONLY_OPERATIONS, operationsBitmap([31]));
});

test('governance operations: ids match the OZ formula, order-specific salts, spender from the manifest', () => {
  const ops = ['create', 'upgrade-v2', 'upgrade-v3'].map((action) => governanceOperation(ethers, { manifest, action, abis }));
  for (const op of ops) assert.equal(op.id, treHash(op));
  assert.equal(new Set(ops.map((o) => o.salt)).size, 3);
  assert.deepEqual(ops[0].calls, ['createSpender']);
  assert.deepEqual(ops[1].calls, ['approveImplementation', 'setImplementationTemplate', 'upgradeSpenderWithData']);
  const F = new ethers.Interface(abis.SyncNodeFactory);
  const [proxy, initData] = F.decodeFunctionData('upgradeSpenderWithData', ops[2].payloads[2]);
  assert.equal(proxy.toLowerCase(), spender.evm);
  assert.equal(initData, new ethers.Interface(abis.SyncEngineV3).encodeFunctionData('initializeV3', []));
  assert.throws(() => governanceOperation(ethers, { manifest, action: 'upgrade-v4', abis }), /Unknown governance action/);
});

test('checkGovernanceTx accepts the exact call and rejects every substitution', () => {
  const op = governanceOperation(ethers, { manifest, action: 'create', abis });
  const data = governanceCalldata(ethers, { abis, op, phase: 'schedule', delay: 600 });
  const opts = { governanceHex41: gov.hex41, timelockHex41: timelock.hex41, data, feeLimit: 1e9, nowMs: Date.now() };
  assert.deepEqual(checkGovernanceTx(ethers, triggerTx({ data }), opts), []);
  const other = governanceCalldata(ethers, { abis, op, phase: 'schedule', delay: 60 });
  assert.match(checkGovernanceTx(ethers, triggerTx({ data: other }), opts).join(), /calldata/);
  assert.match(checkGovernanceTx(ethers, triggerTx({ data, permissionId: 0 }), opts).join(), /Permission_id/);
  assert.match(checkGovernanceTx(ethers, triggerTx({ data, owner: a.hex41 }), opts).join(), /governance account/);
  assert.match(checkGovernanceTx(ethers, triggerTx({ data, target: factory.hex41 }), opts).join(), /Timelock/);
  assert.match(checkGovernanceTx(ethers, triggerTx({ data, feeLimit: 2e9 }), opts).join(), /fee_limit/);
  assert.match(checkGovernanceTx(ethers, triggerTx({ data, expiration: Date.now() + 10_000 }), opts).join(), /expired/);
  assert.match(checkGovernanceTx(ethers, triggerTx({ data, expiration: Date.now() + SIGNING_WINDOW_MS + 5 * 60_000 }), opts).join(), /signing window/);
  const forged = { ...triggerTx({ data }), txID: '00'.repeat(32) };
  assert.match(checkGovernanceTx(ethers, forged, opts).join(), /sha256/);
});

test('checkPermissionUpdateTx accepts the 2-of-3 trigger-only layout and rejects weaker ones', () => {
  const body = permissionUpdateBody({ account: gov.base58, signers: [a, b, c].map((s) => s.base58), threshold: 2 });
  const make = (value) => {
    const rawHex = '0a02' + ethers.id(JSON.stringify(value)).slice(2);
    return { txID: ethers.sha256('0x' + rawHex).slice(2), raw_data: { contract: [{ type: 'AccountPermissionUpdateContract', parameter: { value } }], expiration: Date.now() + 20 * 60_000 }, raw_data_hex: rawHex };
  };
  const value = { owner_address: body.owner_address, owner: body.owner, actives: body.actives };
  const opts = { accountHex41: gov.hex41, signersHex41: [a, b, c].map((s) => s.hex41), threshold: 2, nowMs: Date.now() };
  assert.deepEqual(checkPermissionUpdateTx(ethers, make(value), opts), []);
  assert.match(checkPermissionUpdateTx(ethers, make({ ...value, owner: { ...value.owner, threshold: 1 } }), opts).join(), /owner permission/);
  const allOps = { ...value.actives[0], operations: 'ff'.repeat(32) };
  assert.match(checkPermissionUpdateTx(ethers, make({ ...value, actives: [allOps] }), opts).join(), /only TriggerSmartContract/);
  const swapped = { ...value, owner: { ...value.owner, keys: [...value.owner.keys.slice(0, 2), { address: owner.hex41, weight: 1 }] } };
  assert.match(checkPermissionUpdateTx(ethers, make(swapped), opts).join(), /owner permission/);
  assert.match(checkPermissionUpdateTx(ethers, { ...make(value), signature: ['ab'.repeat(65)] }, opts).join(), /already signed/);
});

test('appendsOneSignature requires the same body and exactly one new signature', () => {
  const tx = triggerTx({ data: '0x12345678' });
  const s1 = 'aa'.repeat(65);
  const s2 = 'bb'.repeat(65);
  assert.equal(appendsOneSignature(tx, { ...tx, signature: [s1] }), true);
  assert.equal(appendsOneSignature({ ...tx, signature: [s1] }, { ...tx, signature: [s1, s2] }), true);
  assert.equal(appendsOneSignature({ ...tx, signature: [s1] }, { ...tx, signature: [s2, s2] }), false);
  assert.equal(appendsOneSignature(tx, { ...tx, signature: [s1, s2] }), false);
  assert.equal(appendsOneSignature(tx, { ...tx, raw_data_hex: tx.raw_data_hex + '00', signature: [s1] }), false);
});

test('parseGovConfig: addresses only, four distinct governance accounts, bounded delay', () => {
  const ok = { network: 'nile', governance: gov.base58, signers: [a.base58, b.base58, c.base58], threshold: 2, nodeOwner: owner.base58, timelockDelaySeconds: 600 };
  assert.equal(parseGovConfig(ok).delay, 600);
  assert.throws(() => parseGovConfig({ ...ok, signers: [a.base58, a.base58, c.base58] }), /four different accounts/);
  assert.throws(() => parseGovConfig({ ...ok, signers: [gov.base58, b.base58, c.base58] }), /four different accounts/);
  assert.throws(() => parseGovConfig({ ...ok, threshold: 1 }), /threshold/);
  assert.throws(() => parseGovConfig({ ...ok, timelockDelaySeconds: 5 }), /timelockDelaySeconds/);
  assert.throws(() => parseGovConfig({ ...ok, nodeOwner: 'not-an-address' }), /nodeOwner/);
  assert.throws(() => parseGovConfig({ ...ok, network: 'mainnet' }), /network/);
  assert.equal(parseGovConfig(ok).mode, GOVERNANCE_ACCOUNT_MODE, 'configs without a mode keep the governance-account flow');
  assert.equal(hashOperationBatch(ethers, { targets: [], values: [], payloads: [], predecessor: ethers.ZeroHash, salt: ethers.ZeroHash }), treHash({ targets: [], values: [], payloads: [], predecessor: ethers.ZeroHash, salt: ethers.ZeroHash }));
});

test('parseGovConfig: msig-first takes three distinct signers and no governance account', () => {
  const ok = { mode: MSIG_FIRST_MODE, network: 'nile', signers: [a.base58, b.base58, c.base58], threshold: 2, nodeOwner: owner.base58, timelockDelaySeconds: 600 };
  const parsed = parseGovConfig(ok);
  assert.equal(parsed.mode, MSIG_FIRST_MODE);
  assert.equal(parsed.governance, null);
  assert.throws(() => parseGovConfig({ ...ok, governance: gov.base58 }), /omit it in msig-first/);
  assert.throws(() => parseGovConfig({ ...ok, signers: [a.base58, a.base58, c.base58] }), /three different accounts/);
  assert.throws(() => parseGovConfig({ ...ok, mode: 'native-permission' }), /mode/);
  assert.throws(() => parseGovConfig({ ...ok, mode: undefined }), /governance: not a TRON address/);
  assert.throws(() => parseGovConfig({ ...ok, threshold: 3 }), /threshold/);
});

test('parseGovConfig: multisigOwners defaults to the signers and follows owner replacements', () => {
  const ok = { mode: MSIG_FIRST_MODE, network: 'nile', signers: [a.base58, b.base58, c.base58], threshold: 2, nodeOwner: owner.base58, timelockDelaySeconds: 600 };
  assert.deepEqual(parseGovConfig(ok).multisigOwners, parseGovConfig(ok).signers);
  const d = addr(0x1fff);
  const rotated = parseGovConfig({ ...ok, multisigOwners: [a.base58, b.base58, d.base58] });
  assert.deepEqual(rotated.multisigOwners.map((s) => s.hex41), [a.hex41, b.hex41, d.hex41]);
  assert.deepEqual(rotated.signers.map((s) => s.hex41), [a.hex41, b.hex41, c.hex41], 'deployment-time signers stay as they were');
  assert.throws(() => parseGovConfig({ ...ok, multisigOwners: [a.base58, b.base58] }), /multisigOwners: exactly three/);
  assert.throws(() => parseGovConfig({ ...ok, multisigOwners: [a.base58, a.base58, d.base58] }), /multisigOwners must be three different/);
  assert.throws(() => parseGovConfig({ ...ok, multisigOwners: [a.base58, b.base58, 'nope'] }), /multisigOwners\[2\]: not a TRON address/);
  assert.throws(() => parseGovConfig({ ...ok, multisigOwners: 'x' }), /multisigOwners: exactly three/);
  const account = { network: 'nile', governance: gov.base58, signers: [a.base58, b.base58, c.base58], threshold: 2, nodeOwner: owner.base58, timelockDelaySeconds: 600 };
  assert.throws(() => parseGovConfig({ ...account, multisigOwners: [a.base58, b.base58, gov.base58] }), /must not include the governance account/);
});
