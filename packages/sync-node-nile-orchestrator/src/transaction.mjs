import { utils } from 'tronweb';
import { check, keys, hash, copy, address, snapshot } from './policy.mjs';

// Per-transaction consent strings: RELAY binds the txID to the exact proposal; BROADCAST authorizes the single submit.
export const relayConfirmation = (txID, expected) => `RELAY ${txID} ${hash(expected)}`;
export const dispatchConfirmation = txID => `BROADCAST ${txID}`;

export function seal(raw_data) {
  const tx = { visible:false, raw_data:copy(raw_data) };
  const pb = utils.transaction.txJsonToPb(tx);
  tx.raw_data_hex = utils.transaction.txPbToRawDataHex(pb).toLowerCase();
  tx.txID = utils.transaction.txPbToTxID(pb).replace(/^0x/, '').toLowerCase();
  return tx;
}
export function validateTx(tx, expected, now) {
  keys(tx, ['visible','raw_data','raw_data_hex','txID','signature','ret'], ['raw_data','raw_data_hex','txID']);
  check(tx.visible !== true, 'Hex-address transaction required');
  const r = tx.raw_data;
  keys(r, ['contract','ref_block_bytes','ref_block_hash','expiration','timestamp', ...(expected.feeLimit ? ['fee_limit'] : [])], ['contract','ref_block_bytes','ref_block_hash','expiration','timestamp']);
  if (expected.feeLimit) check(Number.isSafeInteger(expected.feeLimit) && expected.feeLimit > 0 && r.fee_limit === expected.feeLimit, 'Energy fee_limit differs from proposal');
  check(/^[0-9a-f]{4}$/.test(r.ref_block_bytes) && /^[0-9a-f]{16}$/.test(r.ref_block_hash), 'Invalid TAPOS');
  check(Number.isSafeInteger(r.timestamp) && r.timestamp <= now + 5000 && r.timestamp >= now - 120000, 'Invalid timestamp');
  check(Number.isSafeInteger(r.expiration) && r.expiration > now && r.expiration <= now + 120000 && r.expiration > r.timestamp, 'Invalid transaction expiry');
  check(Array.isArray(r.contract) && r.contract.length === 1, 'Exactly one contract required; non-atomic flow');
  const c = r.contract[0];
  keys(c, ['type','parameter','Permission_id'], ['type','parameter']);
  check((c.Permission_id ?? 0) === 0 && c.type === expected.type, 'Unexpected contract or permission');
  keys(c.parameter, ['value','type_url']);
  check(c.parameter.type_url === `type.googleapis.com/protocol.${c.type}`, 'Wrong contract type URL');
  if (c.type === 'AccountPermissionUpdateContract') {
    const v = c.parameter.value;
    keys(v, ['owner_address','owner','actives','witness'], ['owner_address','owner','actives']);
    const normalized = snapshot({address:v.owner_address, owner_permission:v.owner, active_permission:v.actives, witness_permission:v.witness}, expected.value.owner_address);
    const {owner_address, ...permissions} = expected.value;
    check(hash(normalized) === hash(permissions), 'Transaction differs from proposal');
  } else if (c.type === 'TriggerSmartContract') {
    const v = c.parameter.value;
    keys(v, ['owner_address','contract_address','data','call_value'], ['owner_address','contract_address','data']);
    check(hash({...v,call_value:v.call_value??0}) === hash(expected.value), 'Transaction differs from proposal');
  } else check(hash(c.parameter.value) === hash(expected.value), 'Transaction differs from proposal');
  check(utils.transaction.txCheck(tx), 'JSON/protobuf/txID mismatch');
  check(tx.txID === seal(r).txID, 'Unexpected txID encoding');
  return tx;
}
export function verifySignature(tx, ownerPermission) {
  check(Array.isArray(tx.signature) && tx.signature.length > 0 && tx.signature.length <= ownerPermission.keys.length, 'Invalid signature count');
  const recovered = tx.signature.map(sig => {
    check(typeof sig === 'string' && /^[0-9a-fA-F]{130}$/.test(sig), 'Malformed signature');
    return address(utils.crypto.ecRecover(tx.txID, sig));
  });
  check(new Set(recovered).size === recovered.length, 'Duplicate signer');
  let weight = 0;
  for (const signer of recovered) {
    const key = ownerPermission.keys.find(k => k.address === signer);
    check(key, 'Unauthorized signer'); weight += key.weight;
  }
  check(weight >= ownerPermission.threshold, 'Insufficient signature weight');
  return recovered;
}
