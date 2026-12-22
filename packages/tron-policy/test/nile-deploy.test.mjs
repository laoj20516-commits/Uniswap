import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as ethers from 'ethers';
import { TronWeb, utils } from 'tronweb';
import {
  NILE,
  SIGNING_WINDOW_MS,
  checkCallTx,
  checkDeployTx,
  contractAddressFor,
  expectedCreationCode,
  factoryConstructorArgs,
} from '../scripts/nile-deploy-core.mjs';

// Unsigned NileMockUSDT deployment built by prepare-nile-deploy.cjs on Nile (expired, never signed).
const fixture = JSON.parse(fs.readFileSync(new URL('./fixtures/nile-token-deploy-unsigned.json', import.meta.url), 'utf8'));
const OWNER = '416d29ee05c891c880b9348c9998cd97cd948de6a9';
const tokenArtifact = JSON.parse(fs.readFileSync(new URL('../build-tvm/NileMockUSDT.json', import.meta.url), 'utf8'));
const factoryArtifact = JSON.parse(fs.readFileSync(new URL('../build-tvm/Permit2PolicyFactory.json', import.meta.url), 'utf8'));
const tokenCode = expectedCreationCode(ethers, tokenArtifact);
const offline = new TronWeb({ fullHost: 'http://127.0.0.1:9' });

async function freshTx(windowMs = SIGNING_WINDOW_MS) {
  const extension = Math.ceil((Date.now() + windowMs - fixture.raw_data.expiration) / 1000);
  const tx = await offline.transactionBuilder.extendExpiration(fixture, extension, { txLocal: true });
  if (tx.signature === undefined) delete tx.signature;
  return tx;
}
const check = (tx, overrides = {}) => checkDeployTx(ethers, tx, { kind: 'token', ownerHex41: OWNER, creationCode: tokenCode, nowMs: Date.now(), ...overrides });

test('should derive the same contract address the node returned', () => {
  assert.equal(contractAddressFor(ethers, fixture.txID, OWNER), fixture.contract_address);
});

test('should keep the Nile Permit2 hex constant in sync with its base58 address', () => {
  assert.equal(TronWeb.address.toHex(NILE.permit2).toLowerCase(), NILE.permit2Hex);
});

test('should encode factory constructor arguments exactly like tronweb', () => {
  const hash = '0x0729957730fd345f27cf7939c5811812cfc1648a8caf866ca0c570c9f4ee7510';
  const tokenHex41 = '414b35f3d22c4693d5d0495d43bad6d579b4fccce3';
  const args = factoryConstructorArgs(ethers, { tokenHex41, permit2Hex41: NILE.permit2Hex, permit2RuntimeHash: hash });
  const types = factoryArtifact.abi.find((e) => e.type === 'constructor').inputs.map((i) => i.type);
  const tronEncoded = utils.abi.encodeParams(types, [args[0], tokenHex41, NILE.permit2Hex, hash]).replace(/^0x/, '');
  assert.equal(expectedCreationCode(ethers, factoryArtifact, args), factoryArtifact.evm.bytecode.object.toLowerCase() + tronEncoded.toLowerCase());
  assert.equal(args[0], ethers.keccak256(ethers.toUtf8Bytes('TRON_NILE_3448148188')));
});

test('should accept a freshly re-encoded deployment and report the new contract address', async () => {
  const tx = await freshTx();
  assert.equal(utils.transaction.txCheck(tx), true);
  const { problems, summary } = check(tx);
  assert.deepEqual(problems, []);
  assert.notEqual(summary.txID, fixture.txID);
  assert.equal(summary.expectedContractHex41, contractAddressFor(ethers, tx.txID, OWNER));
  assert.equal(summary.feeLimitSun, 1_000_000_000);
});

test('should reject when the connected wallet is not the deployer', async () => {
  const { problems } = check(await freshTx(), { ownerHex41: '41' + '11'.repeat(20) });
  assert.ok(problems.includes('owner_address is not the connected wallet'));
  assert.ok(problems.includes('origin_address is not the connected wallet'));
});

test('should reject bytecode that differs from the local artifact', async () => {
  const { problems } = check(await freshTx(), { creationCode: tokenCode.slice(0, -2) + '00' });
  assert.ok(problems.includes('Creation bytecode or constructor arguments differ from the local artifact'));
});

test('should reject raw_data_hex that no longer hashes to txID', async () => {
  const tx = await freshTx();
  tx.raw_data_hex = tx.raw_data_hex.slice(0, -2) + (tx.raw_data_hex.endsWith('00') ? '01' : '00');
  assert.ok(check(tx).problems.includes('txID is not sha256(raw_data_hex)'));
});

test('should reject edited JSON fields that the wallet would display', async () => {
  const tx = await freshTx();
  tx.raw_data.fee_limit = 2_000_000_000;
  tx.raw_data.contract[0].parameter.value.new_contract.origin_energy_limit = 1;
  const { problems } = check(tx);
  assert.ok(problems.includes('fee_limit differs'));
  assert.ok(problems.includes('origin_energy_limit differs'));
  assert.equal(utils.transaction.txCheck(tx), false);
});

test('should reject expired and over-long signing windows', async () => {
  assert.ok(check(fixture).problems.includes('Transaction expired or about to expire; rebuild it'));
  assert.ok(check(await freshTx(2 * 60 * 60 * 1000)).problems.includes('Expiration is further out than the signing window'));
});

const TOKEN = '41' + 'ab'.repeat(20);
const MINT_DATA = new ethers.Interface(tokenArtifact.abi).encodeFunctionData('mint', ['0x' + OWNER.slice(2), 5_000_000n]).slice(2);
async function callTx({ data = MINT_DATA, callValue } = {}) {
  const value = { owner_address: OWNER, contract_address: TOKEN, data };
  if (callValue !== undefined) value.call_value = callValue;
  const tx = await offline.transactionBuilder.newTxID({
    visible: false,
    raw_data: {
      contract: [{ type: 'TriggerSmartContract', parameter: { type_url: 'type.googleapis.com/protocol.TriggerSmartContract', value } }],
      ref_block_bytes: fixture.raw_data.ref_block_bytes,
      ref_block_hash: fixture.raw_data.ref_block_hash,
      expiration: Date.now() + 60_000,
      timestamp: Date.now(),
      fee_limit: 1_000_000_000,
    },
  }, { txLocal: true });
  if (tx.signature === undefined) delete tx.signature;
  return tx;
}
const checkCall = (tx, overrides = {}) => checkCallTx(ethers, tx, { ownerHex41: OWNER, contractHex41: TOKEN, data: MINT_DATA, feeLimit: 1_000_000_000, nowMs: Date.now(), ...overrides });

test('should accept a contract call that matches the locally encoded calldata', async () => {
  const tx = await callTx();
  assert.equal(utils.transaction.txCheck(tx), true);
  assert.deepEqual(checkCall(tx), []);
});

test('should reject a call with different calldata, signer, target or attached TRX', async () => {
  const tampered = await callTx({ data: MINT_DATA.slice(0, -2) + 'ff' });
  assert.ok(checkCall(tampered).includes('Calldata differs from the locally encoded call'));
  assert.ok(checkCall(await callTx(), { ownerHex41: '41' + '22'.repeat(20) }).includes('owner_address is not the expected signer'));
  assert.ok(checkCall(await callTx(), { contractHex41: '41' + '33'.repeat(20) }).includes('contract_address is not the expected target'));
  assert.ok(checkCall(await callTx({ callValue: 1 })).includes('Call sends TRX'));
});

test('should reject a call whose raw_data_hex was altered or that expired', async () => {
  const tx = await callTx();
  const flipped = { ...tx, raw_data_hex: tx.raw_data_hex.slice(0, -2) + (tx.raw_data_hex.endsWith('00') ? '01' : '00') };
  assert.ok(checkCall(flipped).includes('txID is not sha256(raw_data_hex)'));
  assert.ok(checkCall(tx, { nowMs: Date.now() + 120_000 }).includes('Transaction expired or about to expire; rebuild it'));
  assert.deepEqual(checkCall(await freshTx()), ['Not a single TriggerSmartContract transaction']);
});

test('should reject signed or non-deployment transactions', async () => {
  const tx = await freshTx();
  assert.ok(check({ ...tx, signature: ['ab'] }).problems.includes('Transaction is already signed'));
  const transfer = structuredClone(tx);
  transfer.raw_data.contract[0].type = 'TriggerSmartContract';
  assert.deepEqual(check(transfer).problems, ['Not a single CreateSmartContract transaction']);
  assert.deepEqual(check(null).problems.at(-1), 'Not a single CreateSmartContract transaction');
});
