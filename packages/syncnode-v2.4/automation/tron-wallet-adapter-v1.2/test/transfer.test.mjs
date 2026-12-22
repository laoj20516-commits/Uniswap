import {test} from 'node:test';
import assert from 'node:assert/strict';
import {TronWeb, utils} from 'tronweb';
import {attachVerifiedSignature, broadcastOutcome, confirmationState, parseTrxAmount, signingMessage, TransferCheckError,
  validateTransfer, verifyUnsignedTransfer} from '../src/transfer.mjs';

const {txCheck, txJsonToPb, txPbToTxID, txPbToRawDataHex} = utils.transaction;
const toHex = TronWeb.address.toHex;
const isAddress = TronWeb.isAddress;
const from = 'TCbZ6avoQM3isTbw1AbyU5598aze5aibwd';
const to = 'T9yD14Nj9j7xAB4dbGeiX9h8unkKHxuWwb';
const signature = 'ab'.repeat(65);

function buildTransfer({owner = from, recipient = to, amount = 1_250_000, type = 'TransferContract'} = {}) {
  const raw_data = {contract: [{parameter: {value: {amount, owner_address: toHex(owner), to_address: toHex(recipient)},
    type_url: 'type.googleapis.com/protocol.' + type}, type}],
  ref_block_bytes: '0a0b', ref_block_hash: '0102030405060708', expiration: 1766400000000, timestamp: 1766399940000};
  const pb = txJsonToPb({raw_data});
  return {visible: false, txID: txPbToTxID(pb).replace(/^0x/, ''), raw_data, raw_data_hex: txPbToRawDataHex(pb).toLowerCase()};
}
const expected = {from, to, sun: 1_250_000n, toHex, txCheck};

test('should convert TRX text to exact sun and reject ambiguous or out-of-range amounts', () => {
  assert.equal(parseTrxAmount('1.25'), 1_250_000n);
  assert.equal(parseTrxAmount(' 0.000001 '), 1n);
  assert.equal(parseTrxAmount('10'), 10_000_000n);
  for (const bad of ['0', '0.0', '-1', '1.0000001', '1e3', '0x10', '1,5', '', '.5', '5.', '99999999999', undefined, 5]) {
    assert.equal(parseTrxAmount(bad), null, String(bad));
  }
});

test('should validate recipient, self-transfer, amount and balance before building a transaction', () => {
  const base = {from, to, amountText: '1.25', balanceSun: '2000000', isAddress, toHex};
  assert.deepEqual(validateTransfer(base), {ok: true, to, sun: 1_250_000n});
  assert.equal(validateTransfer({...base, to: 'Tnot-an-address'}).reason, 'invalid-recipient');
  assert.equal(validateTransfer({...base, to: '  '}).reason, 'invalid-recipient');
  assert.equal(validateTransfer({...base, to: toHex(from)}).reason, 'same-account');
  assert.equal(validateTransfer({...base, amountText: '0'}).reason, 'invalid-amount');
  assert.equal(validateTransfer({...base, amountText: '2.000001'}).reason, 'insufficient-balance');
  assert.equal(validateTransfer({...base, balanceSun: undefined}).reason, 'insufficient-balance');
  assert.equal(validateTransfer({...base, amountText: '2'}).ok, true);
});

test('should accept only the single TRX transfer the holder entered, bound to its signed bytes', () => {
  const tx = buildTransfer();
  assert.equal(verifyUnsignedTransfer(tx, expected), tx);
  const rejects = (candidate, pattern) => assert.throws(() => verifyUnsignedTransfer(candidate, expected),
    error => error instanceof TransferCheckError && pattern.test(error.message));
  rejects(buildTransfer({amount: 1_250_001}), /金额/);
  rejects(buildTransfer({recipient: 'TLa2f6VPqDgRE67v1736s7bJ8Ray5wYjU7'}), /收款地址/);
  rejects(buildTransfer({owner: 'TLa2f6VPqDgRE67v1736s7bJ8Ray5wYjU7'}), /付款账户/);
  const tampered = structuredClone(tx);
  tampered.raw_data.contract[0].parameter.value.amount = 1;
  rejects(tampered, /哈希/);
  rejects({...tx, raw_data_hex: buildTransfer({amount: 1}).raw_data_hex}, /哈希/);
  rejects(null, /哈希/);
});

test('should broadcast the verified transaction with only the wallet signatures attached', () => {
  const unsigned = buildTransfer();
  const signed = {...unsigned, raw_data: {...unsigned.raw_data, injected: true}, signature: [signature]};
  const verified = attachVerifiedSignature(unsigned, signed);
  assert.deepEqual(verified, {...unsigned, signature: [signature]});
  assert.equal('injected' in verified.raw_data, false);
  const rejects = (candidate, pattern) => assert.throws(() => attachVerifiedSignature(unsigned, candidate),
    error => error instanceof TransferCheckError && pattern.test(error.message));
  const other = buildTransfer({amount: 1});
  rejects({...other, signature: [signature]}, /不一致/);
  rejects({...unsigned, raw_data_hex: other.raw_data_hex, signature: [signature]}, /不一致/);
  rejects({...unsigned, signature: []}, /签名/);
  rejects({...unsigned, signature: ['zz']}, /签名/);
  rejects({...unsigned}, /签名/);
  rejects(undefined, /不一致/);
});

test('should report node rejections with a decoded, bounded reason and accept only result true', () => {
  assert.deepEqual(broadcastOutcome({result: true, txid: 'x'}, 'abc'), {ok: true, txID: 'abc'});
  const message = Buffer.from('balance is not sufficient').toString('hex');
  assert.deepEqual(broadcastOutcome({code: 'CONTRACT_VALIDATE_ERROR', message}, 'abc'),
    {ok: false, message: '节点拒绝广播（CONTRACT_VALIDATE_ERROR：balance is not sufficient）。'});
  assert.equal(broadcastOutcome({result: 'true'}, 'abc').ok, false);
  assert.match(broadcastOutcome(undefined, 'abc').message, /UNKNOWN/);
  assert.doesNotMatch(broadcastOutcome({code: 'X', message: 'not-hex <script>'}, 'abc').message, /script/);
});

test('should treat a transaction as final only once it has a block number', () => {
  assert.deepEqual(confirmationState({}), {final: false});
  assert.deepEqual(confirmationState(null), {final: false});
  assert.deepEqual(confirmationState({blockNumber: 7}), {final: true, ok: true, blockNumber: 7});
  assert.equal(confirmationState({blockNumber: 7, result: 'FAILED'}).ok, false);
  assert.equal(confirmationState({blockNumber: 7, receipt: {result: 'OUT_OF_ENERGY'}}).ok, false);
  assert.equal(confirmationState({blockNumber: 7, receipt: {result: 'SUCCESS'}}).ok, true);
});

test('should map wallet signing failures without exposing wallet error text', () => {
  assert.match(signingMessage({code: 4001}), /拒绝/);
  assert.match(signingMessage({message: 'User rejected the request'}), /拒绝/);
  assert.match(signingMessage({name: 'WalletDisconnectedError'}), /断开/);
  assert.doesNotMatch(signingMessage({message: 'wc:secret-pairing'}), /secret/);
});
