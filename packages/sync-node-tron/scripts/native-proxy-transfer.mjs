// Builds and optionally signs only. This module deliberately has no broadcast path.
import { businessPermissionProblems, accountPermissionSnapshot, findBusinessPermission, checkNativeTransferTx, tallyAgainstPermission, signWeightProblems, usdtTransferCalldata } from './native-permission-core.mjs';

export async function prepareProxyTransfer({ chain, ethers, expectedChainId, ownerHex41, signerHex41, tokenHex41, toHex41, amount = 1n, feeLimit = 100_000_000, windowMs = 120_000, nowMs = Date.now() }) {
  if (await chain.assertChain() !== expectedChainId) throw Error('wrong chain');
  if (ownerHex41 === signerHex41) throw Error('proxy K must be distinct from owner A for this test');
  const account = await chain.getAccount(ownerHex41);
  const found = findBusinessPermission(accountPermissionSnapshot(account, ownerHex41), signerHex41);
  if (found.status !== 'MATCH') throw Error(`business permission ${found.status}`);
  const permissionId = found.permissionId;
  const problems = businessPermissionProblems(account, ownerHex41, { permissionId, signerHex41 });
  if (problems.length) throw Error(problems.join('; '));
  const expected = { ownerHex41, signerHex41, tokenHex41, toHex41, amount: BigInt(amount).toString(), permissionId, feeLimit };
  const tx = await chain.buildTrigger({ ownerHex41, targetHex41: tokenHex41, data: usdtTransferCalldata({ toHex41, amount }), permissionId, feeLimit, windowMs });
  const invalid = checkNativeTransferTx(ethers, tx, { ...expected, nowMs, windowMs });
  if (invalid.length) throw Error(invalid.join('; '));
  return { tx, expected: { ...expected, txID: tx.txID }, expectedChainId, windowMs, broadcast: false, chainVerified: false };
}

// signDigest is supplied by the caller's key store; it must return one 65-byte hex signature.
// validateEncoding must decode protobuf and compare it with raw_data (e.g. TronWeb txCheck).
export async function signProxyTransfer({ chain, ethers, prepared, signDigest, validateEncoding, nowMs = Date.now() }) {
  const { tx, expected: e } = prepared;
  if (await chain.assertChain() !== prepared.expectedChainId) throw Error('wrong chain');
  if (!validateEncoding(tx)) throw Error('raw_data encoding mismatch');
  const problems = checkNativeTransferTx(ethers, tx, { ...e, nowMs, windowMs: prepared.windowMs });
  const account = await chain.getAccount(e.ownerHex41);
  problems.push(...businessPermissionProblems(account, e.ownerHex41, e));
  if (problems.length) throw Error(problems.join('; '));
  const signed = { ...structuredClone(tx), signature: [await signDigest(tx.txID)] };
  const permission = accountPermissionSnapshot(account, e.ownerHex41).actives.find(p => p.id === e.permissionId);
  const tally = tallyAgainstPermission(ethers, signed, permission);
  if (!tally.enough || tally.signers.length !== 1 || tally.signers[0] !== e.signerHex41) throw Error('signature is not the authorized proxy K');
  const invalid = signWeightProblems(await chain.signWeight(signed), { permissionId: e.permissionId, signers: tally.signers });
  if (invalid.length) throw Error(invalid.join('; '));
  return { ...prepared, tx: signed, broadcast: false, chainVerified: false };
}
