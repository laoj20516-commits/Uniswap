import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { MIGRATE_ACTION, MSIG_FIRST_MODE, TIMELOCK_ROLES, governanceCalldata, governanceOperation, migrationOperation } from '../scripts/gov-core.mjs';
import {
  CANCEL_ACTION,
  MSIG_FIRST_ACTIONS,
  REPLACE_OWNER_ACTION,
  TRANSFER_TOKENS,
  cancelProposal,
  checkSignerTx,
  expectedProposals,
  formatAmount,
  identifyProposal,
  knownOperations,
  msigActions,
  multisigCalldata,
  multisigOperation,
  ownerChangeProblems,
  parseAmount,
  replaceOwnerProposal,
  transferProposal,
} from '../scripts/msig-core.mjs';
import { hashOperationBatch as treHash } from '../scripts/tre-core.mjs';
import { loadArtifacts } from '../scripts/chain.mjs';

const require = createRequire(import.meta.url);
const { ethers } = require('ethers');
const { normalizeTronAddress } = require('../scripts/tron-address.cjs');

const abis = Object.fromEntries(Object.entries(loadArtifacts()).map(([k, a]) => [k, a.abi]));
const addr = (n) => normalizeTronAddress('0x' + n.toString(16).padStart(40, '0'));
const [gov, a, owner, timelock, factory, dataNode, v2, v3, spender, msig] = Array.from({ length: 10 }, (_, i) => addr(0x2000 + i));
const manifest = {
  network: 'nile',
  hex41: {
    governance: gov.hex41, nodeOwner: owner.hex41, timelock: timelock.hex41, factory: factory.hex41, dataNode: dataNode.hex41,
    syncEngineV2: v2.hex41, syncEngineV3: v3.hex41, spender: spender.hex41, multisig: msig.hex41,
  },
  timelockDelaySeconds: 600,
};
const T = new ethers.Interface(abis.TimelockController);
const S = new ethers.Interface(abis.SyncNodeMultisig);

function signerTx({ data, permissionId = 0, from = a.hex41, target = msig.hex41, expiration = Date.now() + 20 * 60_000, feeLimit = 1e9 }) {
  const rawHex = '0a02' + from + target + data.slice(2);
  const contract = { type: 'TriggerSmartContract', parameter: { value: { owner_address: from, contract_address: target, data: data.slice(2) } } };
  if (permissionId) contract.Permission_id = permissionId;
  return { txID: ethers.sha256('0x' + rawHex).slice(2), raw_data: { contract: [contract], expiration, fee_limit: feeLimit }, raw_data_hex: rawHex };
}

test('migration: grants the three Timelock roles to the multisig, then revokes them from the governance account', () => {
  const op = governanceOperation(ethers, { manifest, action: MIGRATE_ACTION, abis });
  assert.equal(op.id, treHash(op));
  assert.deepEqual(op, migrationOperation(ethers, { manifest, abis }));
  assert.ok(op.targets.every((t) => t.toLowerCase() === timelock.evm));
  const decoded = op.payloads.map((p) => T.parseTransaction({ data: p }));
  assert.deepEqual(decoded.map((d) => d.name), ['grantRole', 'grantRole', 'grantRole', 'revokeRole', 'revokeRole', 'revokeRole']);
  assert.deepEqual(decoded.map((d) => d.args[0]), [...TIMELOCK_ROLES, ...TIMELOCK_ROLES].map((r) => ethers.id(r)));
  assert.deepEqual(decoded.map((d) => d.args[1].toLowerCase()), [msig.evm, msig.evm, msig.evm, gov.evm, gov.evm, gov.evm]);
  const { multisig, ...withoutMsig } = manifest.hex41;
  assert.ok(multisig);
  assert.throws(() => migrationOperation(ethers, { manifest: { ...manifest, hex41: withoutMsig }, abis }), /not deployed/);
  const other = migrationOperation(ethers, { manifest: { ...manifest, hex41: { ...manifest.hex41, multisig: addr(0x2fff).hex41 } }, abis });
  assert.notEqual(other.salt, op.salt);
});

test('create-node-2 runs only after the migration and creates a node for the node owner', () => {
  const op = multisigOperation(ethers, { manifest, action: 'create-node-2', abis });
  assert.equal(op.id, treHash(op));
  assert.equal(op.predecessor, migrationOperation(ethers, { manifest, abis }).id);
  assert.deepEqual(op.calls, ['createSpender']);
  assert.equal(op.targets[0].toLowerCase(), factory.evm);
  assert.equal(new ethers.Interface(abis.SyncNodeFactory).decodeFunctionData('createSpender', op.payloads[0])[0].toLowerCase(), owner.evm);
  assert.notEqual(op.salt, governanceOperation(ethers, { manifest, action: 'create', abis }).salt);
  assert.throws(() => multisigOperation(ethers, { manifest, action: 'create', abis }), /Unknown multisig action/);
});

test('identifyProposal matches exact Timelock calls only', () => {
  const [schedule, execute] = expectedProposals(ethers, { manifest, abis, delay: 600 });
  const timelockEvm = '0x' + timelock.hex41.slice(2);
  assert.equal(identifyProposal(ethers, { target: timelockEvm, value: 0n, data: schedule.data }, { manifest, abis, delay: 600 })?.phase, 'schedule');
  assert.equal(identifyProposal(ethers, { target: timelockEvm.toUpperCase().replace('0X', '0x'), value: 0n, data: execute.data }, { manifest, abis, delay: 600 })?.phase, 'execute');
  assert.equal(identifyProposal(ethers, { target: timelockEvm, value: 0n, data: schedule.data }, { manifest, abis, delay: 60 }), null, 'a different delay is a different call');
  assert.equal(identifyProposal(ethers, { target: factory.evm, value: 0n, data: schedule.data }, { manifest, abis, delay: 600 }), null);
  assert.equal(identifyProposal(ethers, { target: timelockEvm, value: 1n, data: schedule.data }, { manifest, abis, delay: 600 }), null);
  const migrate = governanceCalldata(ethers, { abis, op: migrationOperation(ethers, { manifest, abis }), phase: 'schedule', delay: 600 });
  assert.equal(identifyProposal(ethers, { target: timelockEvm, value: 0n, data: migrate }, { manifest, abis, delay: 600 }), null);
});

const { governance: _noGovernance, ...msigFirstHex41 } = manifest.hex41;
const msigFirst = { ...manifest, mode: MSIG_FIRST_MODE, hex41: msigFirstHex41 };
const timelockEvm = '0x' + timelock.hex41.slice(2);

test('msig-first: the multisig runs create → upgrade-v2 → upgrade-v3 → create-node-2, each chained to the previous one', () => {
  assert.deepEqual(msigActions(msigFirst), ['create', 'upgrade-v2', 'upgrade-v3', 'create-node-2']);
  assert.deepEqual(msigActions(manifest), ['create-node-2']);
  const ops = MSIG_FIRST_ACTIONS.map((action) => multisigOperation(ethers, { manifest: msigFirst, action, abis }));
  for (const op of ops) assert.equal(op.id, treHash(op));
  assert.deepEqual(ops.map((o) => o.predecessor), [ethers.ZeroHash, ops[0].id, ops[1].id, ops[2].id]);
  for (const [i, action] of ['create', 'upgrade-v2', 'upgrade-v3'].entries()) {
    const g = governanceOperation(ethers, { manifest: msigFirst, action, abis });
    assert.deepEqual([ops[i].targets, ops[i].payloads, ops[i].salt, ops[i].calls], [g.targets, g.payloads, g.salt, g.calls], action);
  }
  const accountMode = multisigOperation(ethers, { manifest, action: 'create-node-2', abis });
  assert.deepEqual([ops[3].payloads, ops[3].salt], [accountMode.payloads, accountMode.salt]);
  assert.notEqual(ops[3].id, accountMode.id, 'only the predecessor differs from the governance-account batch');
  assert.throws(() => multisigOperation(ethers, { manifest: msigFirst, action: MIGRATE_ACTION, abis }), /Unknown multisig action/);
});

test('identifyProposal: create / upgrade proposals are multisig calls only in a msig-first deployment', () => {
  const proposals = expectedProposals(ethers, { manifest: msigFirst, abis, delay: 600 });
  assert.deepEqual(proposals.map((p) => `${p.action}/${p.phase}`), MSIG_FIRST_ACTIONS.flatMap((x) => [`${x}/schedule`, `${x}/execute`]));
  for (const p of proposals) {
    assert.equal(identifyProposal(ethers, { target: timelockEvm, value: 0n, data: p.data }, { manifest: msigFirst, abis, delay: 600 })?.operationId, p.operationId);
  }
  assert.equal(identifyProposal(ethers, { target: timelockEvm, value: 0n, data: proposals[0].data }, { manifest, abis, delay: 600 }), null, 'governance-account mode');
  const [accountSchedule] = expectedProposals(ethers, { manifest, abis, delay: 600 });
  assert.equal(identifyProposal(ethers, { target: timelockEvm, value: 0n, data: accountSchedule.data }, { manifest: msigFirst, abis, delay: 600 }), null, 'other predecessor');
});

test('multisigCalldata encodes submit(target, value, data) and confirm/execute/revoke(id)', () => {
  const [schedule] = expectedProposals(ethers, { manifest, abis, delay: 600 });
  const [target, value, data] = S.decodeFunctionData('submit', multisigCalldata(ethers, { abis, step: 'submit', targetHex41: timelock.hex41, data: schedule.data }));
  assert.equal(target.toLowerCase(), timelock.evm);
  assert.equal(value, 0n);
  assert.equal(data, schedule.data);
  assert.equal(S.decodeFunctionData('submit', multisigCalldata(ethers, { abis, step: 'submit', targetHex41: a.hex41, value: 5n, data: '0x' }))[1], 5n);
  assert.equal(S.decodeFunctionData('confirm', multisigCalldata(ethers, { abis, step: 'confirm', proposalId: 3 }))[0], 3n);
  assert.equal(S.decodeFunctionData('revoke', multisigCalldata(ethers, { abis, step: 'revoke', proposalId: 2 }))[0], 2n);
  assert.throws(() => multisigCalldata(ethers, { abis, step: 'execute', proposalId: -1 }), /non-negative/);
  assert.throws(() => multisigCalldata(ethers, { abis, step: 'execute', proposalId: 1.5 }), /non-negative/);
  assert.throws(() => multisigCalldata(ethers, { abis, step: 'cancel', proposalId: 1 }), /Unknown multisig step/);
});

const usdt = TRANSFER_TOKENS.nile[0];
const tokens = TRANSFER_TOKENS.nile;
const ERC20 = new ethers.Interface(['function transfer(address,uint256) returns (bool)']);
const recognise = (p) => identifyProposal(ethers, p, { manifest, abis, delay: 600, tokens });

test('Nile USDT entry is self-consistent', () => {
  assert.equal(normalizeTronAddress(usdt.base58).hex41, usdt.hex41);
  assert.equal(usdt.decimals, 6);
});

test('parseAmount / formatAmount are strict and round-trip', () => {
  assert.equal(parseAmount('12.5', 6), 12_500_000n);
  assert.equal(parseAmount('0.000001', 6), 1n);
  assert.equal(formatAmount(12_500_000n, 6), '12.5');
  assert.equal(formatAmount(1_000_000n, 6), '1');
  for (const bad of ['0', '0.0', '-1', '1e3', '1.0000001', '', ' ', '1,5', '0x10', '.5']) assert.throws(() => parseAmount(bad, 6), /Amount/, bad);
});

test('transfer proposals: TRX is a plain value call, USDT is transfer(to, amount) on the token', () => {
  const trx = transferProposal(ethers, { manifest, asset: 'TRX', recipientHex41: a.hex41, amount: 5_000_000n, tokens });
  assert.deepEqual([trx.target, trx.value, trx.data], [a.hex41, 5_000_000n, '0x']);
  const tok = transferProposal(ethers, { manifest, asset: 'USDT', recipientHex41: a.hex41, amount: 7n, tokens });
  assert.equal(tok.target, usdt.hex41);
  assert.equal(tok.value, 0n);
  const [to, amount] = ERC20.decodeFunctionData('transfer', tok.data);
  assert.deepEqual([to.toLowerCase(), amount], [a.evm, 7n]);
  assert.throws(() => transferProposal(ethers, { manifest, asset: 'BTT', recipientHex41: a.hex41, amount: 1n, tokens }), /listed token/);
  assert.throws(() => transferProposal(ethers, { manifest, asset: 'TRX', recipientHex41: msig.hex41, amount: 1n, tokens }), /multisig itself/);
  assert.throws(() => transferProposal(ethers, { manifest, asset: 'USDT', recipientHex41: usdt.hex41, amount: 1n, tokens }), /token contract/);
  assert.throws(() => transferProposal(ethers, { manifest, asset: 'TRX', recipientHex41: '41' + '0'.repeat(40), amount: 1n, tokens }), /not a TRON address/);
  assert.throws(() => transferProposal(ethers, { manifest, asset: 'TRX', recipientHex41: a.hex41, amount: 0n, tokens }), /greater than zero/);
});

test('identifyProposal recognises only canonical transfers of TRX or listed tokens', () => {
  const evm = (hex41) => '0x' + hex41.slice(2);
  const tok = transferProposal(ethers, { manifest, asset: 'USDT', recipientHex41: a.hex41, amount: 7n, tokens });
  const m1 = recognise({ target: evm(usdt.hex41), value: 0n, data: tok.data });
  assert.equal(m1?.kind, 'transfer');
  assert.deepEqual([m1.transfer.asset, m1.transfer.recipientHex41, m1.transfer.amount], ['USDT', a.hex41, '7']);
  const m2 = recognise({ target: evm(a.hex41), value: 3n, data: '0x' });
  assert.deepEqual([m2?.transfer.asset, m2?.transfer.amount], ['TRX', '3']);
  assert.equal(recognise({ target: evm(usdt.hex41), value: 0n, data: tok.data + '00' }), null, 'trailing bytes');
  assert.equal(recognise({ target: evm(usdt.hex41), value: 1n, data: tok.data }), null, 'token transfer with TRX value');
  assert.equal(recognise({ target: evm(addr(0x2777).hex41), value: 0n, data: tok.data }), null, 'unlisted token');
  assert.equal(recognise({ target: evm(usdt.hex41), value: 0n, data: ERC20.encodeFunctionData('transfer', [msig.evm, 7n]) }), null, 'to the multisig');
  assert.equal(recognise({ target: evm(usdt.hex41), value: 0n, data: new ethers.Interface(['function approve(address,uint256)']).encodeFunctionData('approve', [a.evm, 7n]) }), null, 'approve');
  assert.equal(recognise({ target: evm(a.hex41), value: 0n, data: '0x' }), null, 'zero TRX');
  assert.equal(recognise({ target: evm(a.hex41), value: 3n, data: '0x00' }), null, 'TRX with data');
  assert.equal(recognise({ target: evm(msig.hex41), value: 0n, data: S.encodeFunctionData('addOwner', [gov.evm]) }), null, 'owner change');
});

test('cancel proposals: Timelock cancel(id), named when the deployment knows the operation', () => {
  const known = knownOperations(ethers, { manifest, abis });
  assert.deepEqual([...known.values()].sort(), ['create', 'create-node-2', MIGRATE_ACTION, 'upgrade-v2', 'upgrade-v3'].sort());
  assert.deepEqual([...knownOperations(ethers, { manifest: msigFirst, abis }).values()], MSIG_FIRST_ACTIONS, 'msig-first: only the multisig actions');
  const node2 = multisigOperation(ethers, { manifest, action: 'create-node-2', abis });
  const c = cancelProposal(ethers, { manifest, abis, operationId: node2.id.toUpperCase().replace('0X', '0x') });
  assert.deepEqual([c.target, c.value, c.cancel], [timelock.hex41, 0n, { operationId: node2.id, action: 'create-node-2' }]);
  assert.equal(T.decodeFunctionData('cancel', c.data)[0], node2.id);
  const unknown = ethers.id('not scheduled by this deployment');
  assert.equal(cancelProposal(ethers, { manifest, abis, operationId: unknown }).cancel.action, null, 'an unexpected queued operation can still be cancelled');
  for (const bad of [ethers.ZeroHash, '0x1234', unknown.slice(2), unknown + '00', '0x' + 'g'.repeat(64), undefined]) {
    assert.throws(() => cancelProposal(ethers, { manifest, abis, operationId: bad }), /operationId/, String(bad));
  }
});

test('identifyProposal recognises only the canonical cancel(id) on the Timelock with no value', () => {
  const id = multisigOperation(ethers, { manifest, action: 'create-node-2', abis }).id;
  const data = cancelProposal(ethers, { manifest, abis, operationId: id }).data;
  const match = identifyProposal(ethers, { target: timelockEvm, value: 0n, data }, { manifest, abis, delay: 600, tokens });
  assert.deepEqual([match?.kind, match?.action, match?.operationId, match?.cancel.action], ['cancel', CANCEL_ACTION, id, 'create-node-2']);
  assert.equal(identifyProposal(ethers, { target: timelockEvm, value: 1n, data }, { manifest, abis, delay: 600 }), null, 'with TRX');
  assert.equal(identifyProposal(ethers, { target: timelockEvm, value: 0n, data: data + '00' }, { manifest, abis, delay: 600 }), null, 'trailing bytes');
  assert.equal(identifyProposal(ethers, { target: factory.evm, value: 0n, data }, { manifest, abis, delay: 600, tokens }), null, 'not on the Timelock');
  assert.equal(identifyProposal(ethers, { target: msig.evm, value: 0n, data }, { manifest, abis, delay: 600, tokens }), null, 'on the multisig');
  assert.equal(identifyProposal(ethers, { target: timelockEvm, value: 0n, data: T.encodeFunctionData('cancel', [ethers.ZeroHash]) }, { manifest, abis, delay: 600 }), null, 'zero id');
  assert.equal(identifyProposal(ethers, { target: timelockEvm, value: 0n, data: T.encodeFunctionData('updateDelay', [3600]) }, { manifest, abis, delay: 600 }), null, 'other Timelock admin call');
});

test('owner replacement: replaceOwner(old, new) on the multisig itself, never to a deployment contract', () => {
  const [b, d] = [addr(0x2101), addr(0x2102)];
  const r = replaceOwnerProposal(ethers, { manifest, abis, oldOwnerHex41: b.hex41, newOwnerHex41: d.hex41 });
  assert.deepEqual([r.target, r.value, r.ownerChange], [msig.hex41, 0n, { oldOwnerHex41: b.hex41, newOwnerHex41: d.hex41 }]);
  assert.deepEqual(S.decodeFunctionData('replaceOwner', r.data).map((x) => x.toLowerCase()), [b.evm, d.evm]);
  assert.throws(() => replaceOwnerProposal(ethers, { manifest, abis, oldOwnerHex41: b.hex41, newOwnerHex41: b.hex41 }), /must differ/);
  assert.throws(() => replaceOwnerProposal(ethers, { manifest, abis, oldOwnerHex41: b.hex41, newOwnerHex41: '41' + '0'.repeat(40) }), /New signer is not/);
  assert.throws(() => replaceOwnerProposal(ethers, { manifest, abis, oldOwnerHex41: 'T123', newOwnerHex41: d.hex41 }), /Replaced signer is not/);
  for (const k of ['timelock', 'factory', 'dataNode', 'syncEngineV2', 'syncEngineV3', 'spender', 'multisig']) {
    assert.throws(() => replaceOwnerProposal(ethers, { manifest, abis, oldOwnerHex41: b.hex41, newOwnerHex41: manifest.hex41[k] }), /deployment contract/, k);
  }
  assert.deepEqual(ownerChangeProblems(r.ownerChange, [a.hex41, b.hex41, owner.hex41]), []);
  assert.match(ownerChangeProblems(r.ownerChange, [a.hex41, owner.hex41, d.hex41]).join(), /not a current multisig owner.*already a multisig owner/);
});

test('identifyProposal recognises only the canonical replaceOwner self-call', () => {
  const [b, d] = [addr(0x2101), addr(0x2102)];
  const { data } = replaceOwnerProposal(ethers, { manifest, abis, oldOwnerHex41: b.hex41, newOwnerHex41: d.hex41 });
  const match = recognise({ target: msig.evm, value: 0n, data });
  assert.deepEqual([match?.kind, match?.action, match?.ownerChange], ['ownerChange', REPLACE_OWNER_ACTION, { oldOwnerHex41: b.hex41, newOwnerHex41: d.hex41 }]);
  assert.equal(recognise({ target: msig.evm, value: 1n, data }), null, 'with TRX');
  assert.equal(recognise({ target: msig.evm, value: 0n, data: data + '00' }), null, 'trailing bytes');
  assert.equal(recognise({ target: timelockEvm, value: 0n, data }), null, 'sent to the Timelock');
  assert.equal(recognise({ target: msig.evm, value: 0n, data: S.encodeFunctionData('replaceOwner', [b.evm, timelock.evm]) }), null, 'new owner is the Timelock');
  assert.equal(recognise({ target: msig.evm, value: 0n, data: S.encodeFunctionData('replaceOwner', [b.evm, b.evm]) }), null, 'same owner');
  for (const [fn, args] of [['addOwner', [d.evm]], ['removeOwner', [b.evm]], ['changeThreshold', [1]]]) {
    assert.equal(recognise({ target: msig.evm, value: 0n, data: S.encodeFunctionData(fn, args) }), null, fn);
  }
});

test('checkSignerTx accepts the signer’s own owner-permission call and rejects every substitution', () => {
  const data = multisigCalldata(ethers, { abis, step: 'confirm', proposalId: 0 });
  const opts = { signerHex41: a.hex41, multisigHex41: msig.hex41, data, feeLimit: 1e9, nowMs: Date.now() };
  assert.deepEqual(checkSignerTx(ethers, signerTx({ data }), opts), []);
  assert.match(checkSignerTx(ethers, signerTx({ data: multisigCalldata(ethers, { abis, step: 'confirm', proposalId: 1 }) }), opts).join(), /calldata/);
  assert.match(checkSignerTx(ethers, signerTx({ data, permissionId: 2 }), opts).join(), /owner permission/);
  assert.match(checkSignerTx(ethers, signerTx({ data, from: gov.hex41 }), opts).join(), /connected signer/);
  assert.match(checkSignerTx(ethers, signerTx({ data, target: timelock.hex41 }), opts).join(), /multisig/);
  assert.match(checkSignerTx(ethers, signerTx({ data, feeLimit: 2e9 }), opts).join(), /fee_limit/);
  assert.match(checkSignerTx(ethers, { ...signerTx({ data }), signature: ['ab'.repeat(65)] }, opts).join(), /already signed/);
  const withValue = signerTx({ data });
  withValue.raw_data.contract[0].parameter.value.call_value = 1;
  assert.match(checkSignerTx(ethers, withValue, opts).join(), /TRX/);
});
