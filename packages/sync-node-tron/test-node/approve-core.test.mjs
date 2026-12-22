import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import {
  MAX_UINT256,
  TRC20_ABI,
  approveCalldata,
  canPull,
  checkUserCallTx,
  describeAllowance,
  nonceFromBytes,
  nonceUnused,
  nonceWord,
  permit2DomainSeparator,
  permitSignedBy,
  permitTransferTypedData,
  syncWithPermitCalldata,
  tronTypedData,
  walletEditedApprove,
} from '../scripts/approve-core.mjs';
import { NILE } from '../scripts/gov-core.mjs';
import { loadArtifacts } from '../scripts/chain.mjs';

const require = createRequire(import.meta.url);
const { ethers } = require('ethers');
const { Trx, utils: tronUtils } = require('tronweb');
const { normalizeTronAddress } = require('../scripts/tron-address.cjs');

const abis = Object.fromEntries(Object.entries(loadArtifacts()).map(([k, a]) => [k, a.abi]));
const addr = (n) => normalizeTronAddress('0x' + n.toString(16).padStart(40, '0'));
const [token, node, ops, outsider] = Array.from({ length: 4 }, (_, i) => addr(0x3000 + i));
const userWallet = new ethers.Wallet(ethers.id('approve-core user'));
const otherWallet = new ethers.Wallet(ethers.id('approve-core other'));
const user = normalizeTronAddress(userWallet.address);
const toBase58 = (hex41) => normalizeTronAddress(hex41).base58;
const ERC20 = new ethers.Interface(TRC20_ABI);
const NODE = new ethers.Interface(abis.SyncEngineV2);

const typedFor = (over = {}) =>
  permitTransferTypedData({
    chainId: NILE.chainId, permit2Hex41: NILE.permit2Hex41, tokenHex41: token.hex41, amount: 70_000_000n,
    spenderHex41: node.hex41, nonce: 12345n, deadline: 1_900_000_000, ...over,
  });

function userTx({ data, from = user.hex41, target = token.hex41, expiration = Date.now() + 50_000, feeLimit = 100_000_000, extra = {}, permissionId = 0, signature }) {
  const rawHex = '0a02' + from + target + data.slice(2);
  const contract = { type: 'TriggerSmartContract', parameter: { value: { owner_address: from, contract_address: target, data: data.slice(2), ...extra } } };
  if (permissionId) contract.Permission_id = permissionId;
  const tx = { txID: ethers.sha256('0x' + rawHex).slice(2), raw_data: { contract: [contract], expiration, fee_limit: feeLimit }, raw_data_hex: rawHex };
  if (signature) tx.signature = signature;
  return tx;
}

test('approve: exact, unlimited and revoke encode approve(node, amount); out-of-range amounts and bad spenders are refused', () => {
  for (const amount of [100_000_000n, MAX_UINT256, 0n]) {
    const d = ERC20.parseTransaction({ data: approveCalldata(ethers, { spenderHex41: node.hex41, amount }) });
    assert.equal(d.name, 'approve');
    assert.equal(d.args[0].toLowerCase(), node.evm);
    assert.equal(d.args[1], amount);
  }
  assert.deepEqual([100n, MAX_UINT256, 0n].map(describeAllowance), ['exact', 'unlimited', 'none']);
  assert.throws(() => approveCalldata(ethers, { spenderHex41: node.hex41, amount: -1n }), /out of range/);
  assert.throws(() => approveCalldata(ethers, { spenderHex41: node.hex41, amount: MAX_UINT256 + 1n }), /out of range/);
  assert.throws(() => approveCalldata(ethers, { spenderHex41: '41' + '0'.repeat(40), amount: 1n }), /Spender is not a TRON address/);
  assert.throws(() => approveCalldata(ethers, { spenderHex41: node.evm, amount: 1n }), /Spender is not a TRON address/);
});

test('Permit2 typed data: domain separator matches the Permit2 formula; the signature recovers only the signer', async () => {
  const typed = typedFor();
  const domainType = ethers.id('EIP712Domain(string name,uint256 chainId,address verifyingContract)');
  const expected = ethers.keccak256(
    ethers.AbiCoder.defaultAbiCoder().encode(['bytes32', 'bytes32', 'uint256', 'address'], [domainType, ethers.id('Permit2'), NILE.chainId, '0x' + NILE.permit2Hex41.slice(2)]),
  );
  assert.equal(permit2DomainSeparator(ethers, { chainId: NILE.chainId, permit2Hex41: NILE.permit2Hex41 }), expected);
  assert.equal(typed.message.spender.toLowerCase(), node.evm);
  assert.equal(typed.message.permitted.token.toLowerCase(), token.evm);

  const sig = await userWallet.signTypedData(typed.domain, typed.types, typed.message);
  assert.equal(permitSignedBy(ethers, typed, sig, user.hex41), true);
  assert.equal(permitSignedBy(ethers, typed, sig, outsider.hex41), false);
  assert.equal(permitSignedBy(ethers, typedFor({ amount: 70_000_001n }), sig, user.hex41), false, 'other amount');
  assert.equal(permitSignedBy(ethers, typedFor({ spenderHex41: outsider.hex41 }), sig, user.hex41), false, 'other spender');
  assert.equal(permitSignedBy(ethers, typedFor({ chainId: 1 }), sig, user.hex41), false, 'other chain');
  assert.equal(permitSignedBy(ethers, typed, await otherWallet.signTypedData(typed.domain, typed.types, typed.message), user.hex41), false);
  assert.equal(permitSignedBy(ethers, typed, '0x1234', user.hex41), false);

  assert.throws(() => typedFor({ amount: 0n }), /greater than zero/);
  assert.throws(() => typedFor({ deadline: 0 }), /unix seconds/);
  assert.throws(() => typedFor({ spenderHex41: '41' + '0'.repeat(40) }), /Node is not a TRON address/);
});

test('Permit2 typed data: the TRON-address form TronLink signs hashes to the same digest, and tronweb signatures verify', () => {
  const typed = typedFor();
  const tron = tronTypedData(typed, toBase58);
  assert.match(tron.domain.verifyingContract, /^T/);
  assert.equal(tron.domain.verifyingContract, NILE.permit2);
  assert.equal(tron.message.spender, node.base58);
  assert.equal(tronUtils.typedData.hashTypedData(tron.domain, tron.types, tron.message), ethers.TypedDataEncoder.hash(typed.domain, typed.types, typed.message));
  const sig = Trx._signTypedData(tron.domain, tron.types, tron.message, userWallet.privateKey.slice(2));
  assert.equal(permitSignedBy(ethers, typed, sig, user.hex41), true);
});

test('Permit2 nonces: word / bit helpers and 32-byte nonces', () => {
  const nonce = (5n << 8n) | 7n;
  assert.equal(nonceWord(nonce), 5n);
  assert.equal(nonceUnused(0n, nonce), true);
  assert.equal(nonceUnused(1n << 7n, nonce), false);
  assert.equal(nonceUnused((1n << 6n) | (1n << 8n), nonce), true);
  assert.equal(nonceFromBytes(new Uint8Array(32).fill(0xff)), MAX_UINT256);
  assert.throws(() => nonceFromBytes(new Uint8Array(31)), /32 random bytes/);
});

test('syncWithPermit: tokens go to ops, requestedAmount equals the signed amount, signature passes through', async () => {
  const typed = typedFor();
  const sig = await userWallet.signTypedData(typed.domain, typed.types, typed.message);
  const d = NODE.parseTransaction({ data: syncWithPermitCalldata(ethers, { abis, typed, fromHex41: user.hex41, opsHex41: ops.hex41, signature: sig }) });
  assert.equal(d.name, 'syncWithPermit');
  const [from, permit, details, signature] = d.args;
  assert.equal(from.toLowerCase(), user.evm);
  assert.equal(permit.permitted.token.toLowerCase(), token.evm);
  assert.equal(permit.permitted.amount, 70_000_000n);
  assert.equal(permit.nonce, 12345n);
  assert.equal(permit.deadline, 1_900_000_000n);
  assert.equal(details.to.toLowerCase(), ops.evm);
  assert.equal(details.requestedAmount, 70_000_000n);
  assert.equal(signature, sig);
  assert.throws(() => syncWithPermitCalldata(ethers, { abis, typed, fromHex41: user.hex41, opsHex41: '41' + '0'.repeat(40), signature: sig }), /ops is not a TRON address/);
});

test('wallet-edited approve: reports an amount changed in TronLink, nothing else', () => {
  const checked = userTx({ data: approveCalldata(ethers, { spenderHex41: node.hex41, amount: MAX_UINT256 }) });
  const edited = userTx({ data: approveCalldata(ethers, { spenderHex41: node.hex41, amount: 1_000_000_001_000n }) });
  assert.deepEqual(walletEditedApprove(ethers, checked, edited), { checkedAmount: MAX_UINT256, signedAmount: 1_000_000_001_000n });
  assert.equal(walletEditedApprove(ethers, checked, checked), null, 'same amount');
  assert.equal(walletEditedApprove(ethers, checked, userTx({ data: approveCalldata(ethers, { spenderHex41: outsider.hex41, amount: 1n }) })), null, 'other spender');
  assert.equal(walletEditedApprove(ethers, checked, userTx({ data: approveCalldata(ethers, { spenderHex41: node.hex41, amount: 1n }), target: node.hex41 })), null, 'other contract');
  assert.equal(walletEditedApprove(ethers, checked, userTx({ data: approveCalldata(ethers, { spenderHex41: node.hex41, amount: 1n }), from: outsider.hex41 })), null, 'other owner');
  assert.equal(walletEditedApprove(ethers, checked, userTx({ data: ERC20.encodeFunctionData('balanceOf', [user.evm]) })), null, 'not approve');
});

test('canPull: only SyncEngine logic has pull functions; DataNode v1 (which mentions SyncEngine) does not', () => {
  assert.equal(canPull('SyncEngine v2.4-TRON with Permit2'), true);
  assert.equal(canPull('SyncEngine v3.1-TRON with Permit2 AllowanceTransfer'), true);
  assert.equal(canPull('DataNode v1.0-RG-Layout-TRON (SyncEngine v2.3 compatible)'), false);
  assert.equal(canPull(null), false);
});

test('user call check: accepts the exact unsigned call and flags every deviation', () => {
  const data = approveCalldata(ethers, { spenderHex41: node.hex41, amount: 5n });
  const opts = { ownerHex41: user.hex41, targetHex41: token.hex41, data, feeLimit: 100_000_000, nowMs: Date.now() };
  assert.deepEqual(checkUserCallTx(ethers, userTx({ data }), opts), []);
  const flagged = (tx, re) => assert.ok(checkUserCallTx(ethers, tx, opts).some((p) => re.test(p)), re.source);
  flagged(userTx({ data, from: outsider.hex41 }), /owner_address is not the connected wallet/);
  flagged(userTx({ data, target: node.hex41 }), /contract_address is not the expected contract/);
  flagged(userTx({ data: approveCalldata(ethers, { spenderHex41: outsider.hex41, amount: 5n }) }), /calldata differs/);
  flagged(userTx({ data, extra: { call_value: 1 } }), /sends TRX/);
  flagged(userTx({ data, extra: { call_token_value: 1, token_id: 1000001 } }), /TRC-10/);
  flagged(userTx({ data, feeLimit: 1 }), /fee_limit differs/);
  flagged(userTx({ data, permissionId: 2 }), /Permission_id is 2/);
  flagged(userTx({ data, signature: ['00'] }), /already signed/);
  flagged(userTx({ data, expiration: Date.now() + 3_000 }), /about to expire/);
  flagged(userTx({ data, expiration: Date.now() + 60 * 60_000 }), /beyond the 600 s signing window/);
  flagged({ ...userTx({ data }), txID: 'ab'.repeat(32) }, /txID is not sha256/);
  assert.deepEqual(checkUserCallTx(ethers, { raw_data: { contract: [{ type: 'TransferContract' }] } }, opts), ['not a single TriggerSmartContract transaction']);
});
