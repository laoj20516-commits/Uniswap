/**
 * Production-oriented JSON decoders for TronWeb-shaped transactions.
 * These read serialized contract payloads — not caller-provided labels.
 */
import { GateError } from './gate.mjs';
import { base58FromHex41 } from '../../../sync-node-tron/scripts/local-wallet-keyfile.mjs';
import { TRC20_TRANSFER_SELECTOR } from '../../../sync-node-tron/scripts/native-permission-core.mjs';

function toBase58Maybe(addr, toBase58) {
  if (typeof addr !== 'string') return addr;
  if (addr.startsWith('T')) return addr;
  if (/^41[0-9a-fA-F]{40}$/.test(addr)) return toBase58(addr.toLowerCase());
  if (/^[0-9a-fA-F]{40}$/.test(addr)) return toBase58(`41${addr.toLowerCase()}`);
  return addr;
}

/** Decode AccountPermissionUpdateContract from transaction.raw_data.contract[0]. */
export function createPermissionUpdateDecoder({ toBase58 = base58FromHex41 } = {}) {
  return async function decodePermissionUpdate(transaction) {
    const c = transaction?.raw_data?.contract?.[0];
    if (!c || c.type !== 'AccountPermissionUpdateContract') throw new GateError('WRONG_PERMISSION_TRANSACTION');
    const v = c.parameter?.value;
    if (!v) throw new GateError('PERMISSION_PAYLOAD_MISMATCH');
    return {
      ownerAddress: toBase58Maybe(v.owner_address, toBase58),
      owner: v.owner,
      actives: v.actives ?? v.active ?? [],
      witness: v.witness ?? null,
    };
  };
}

/**
 * Decode TriggerSmartContract + transfer(address,uint256) calldata.
 * Returns amountBaseUnits (token smallest units), never labeled as sun.
 */
export function createTransferDecoder({ toBase58 = base58FromHex41 } = {}) {
  return async function decodeTransfer(transaction) {
    const c = transaction?.raw_data?.contract?.[0];
    if (!c || c.type !== 'TriggerSmartContract') throw new GateError('WRONG_TRANSFER_TRANSACTION');
    const v = c.parameter?.value ?? {};
    const data = String(v.data || '').replace(/^0x/i, '').toLowerCase();
    const selector = data.slice(0, 8);
    if (selector !== TRC20_TRANSFER_SELECTOR) throw new GateError('TRANSFER_PAYLOAD_MISMATCH');
    const toWord = data.slice(8, 72);
    const amountWord = data.slice(72, 136);
    if (toWord.length !== 64 || amountWord.length !== 64) throw new GateError('TRANSFER_PAYLOAD_MISMATCH');
    const recipientHex41 = `41${toWord.slice(24)}`;
    const amountBaseUnits = BigInt(`0x${amountWord}`).toString(10);
    const permissionId = Number(c.Permission_id ?? c.permission_id ?? v.Permission_id ?? 0);
    return {
      functionSelector: selector,
      permissionId,
      owner: toBase58Maybe(v.owner_address, toBase58),
      contractAddress: toBase58Maybe(v.contract_address, toBase58),
      recipient: toBase58Maybe(recipientHex41, toBase58),
      amountBaseUnits,
      contractType: 'TriggerSmartContract',
    };
  };
}
