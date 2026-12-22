import { Trx, utils } from 'tronweb';
import { address, check } from './policy.mjs';

// Server-side recovery for capability-console signatures. Pure functions: no storage, no RPC, no broadcast.
// The browser only learns whether the recovered signer is the connected account.
const MAX_MESSAGE = 512;
const SIGNATURE = /^(0x)?[0-9a-fA-F]{130}$/;

export function verifyMessageSignature({ message, signature }) {
  check(typeof message === 'string' && message.length > 0 && message.length <= MAX_MESSAGE, 'Invalid message');
  check(typeof signature === 'string' && SIGNATURE.test(signature), 'Malformed message signature');
  return { kind:'message', recovered:address(Trx.verifyMessageV2(message, signature)) };
}

export function verifyTypedDataSignature({ domain, types, value, signature, account }) {
  check(domain && typeof domain === 'object' && types && typeof types === 'object' && value && typeof value === 'object', 'Invalid typed data');
  check(typeof signature === 'string' && SIGNATURE.test(signature), 'Malformed typed-data signature');
  const owner = address(account);
  const recovered = address('41' + utils.typedData.verifyTypedData(domain, types, value, signature).replace(/^0x/, ''));
  return { kind:'typed-data', account:owner, recovered, matches:recovered === owner };
}

export function verifyTransactionSignatures({ tx }) {
  check(tx && typeof tx === 'object' && tx.raw_data && typeof tx.txID === 'string' && /^[0-9a-f]{64}$/.test(tx.txID), 'Invalid transaction');
  check(Array.isArray(tx.raw_data.contract) && tx.raw_data.contract.length === 1, 'Exactly one contract required');
  check(utils.transaction.txCheck(tx), 'JSON/protobuf/txID mismatch');
  check(Array.isArray(tx.signature) && tx.signature.length > 0 && tx.signature.length <= 5, 'Invalid signature count');
  const signers = tx.signature.map(sig => {
    check(typeof sig === 'string' && SIGNATURE.test(sig), 'Malformed transaction signature');
    return address(utils.crypto.ecRecover(tx.txID, sig.replace(/^0x/, '')));
  });
  const c = tx.raw_data.contract[0];
  return { kind:'transaction', txID:tx.txID, contractType:c.type, permissionId:c.Permission_id ?? 0, signers, expiration:tx.raw_data.expiration };
}

export function verifyCapabilitySignature(body) {
  check(body && typeof body === 'object', 'Invalid request');
  if (body.kind === 'message') return verifyMessageSignature(body);
  if (body.kind === 'typed-data') return verifyTypedDataSignature(body);
  if (body.kind === 'transaction') return verifyTransactionSignatures(body);
  throw Error('Unsupported signature kind');
}


