import { check, copy, NILE_GENESIS } from './policy.mjs';
import { seal } from './transaction.mjs';

// State is module-private: submitSimulation never dispatches a supplied broadcast callback.
const states = new WeakMap();
export const isSimulationNode = node => states.has(node);
export class MemoryNile {
  constructor(account, now = Date.now) {
    states.set(this, {account:copy(account), now, transactions:new Map(), height:100, submitCount:0});
  }
  async identity() { return NILE_GENESIS; }
  async account() { return copy(states.get(this).account); }
  async solidAccount() { return this.account(); }
  async feeQuote() { return {permissionUpdateFeeSun:100000000, additionalBandwidthAndMultisigFees:'SIMULATED ONLY'}; }
  async parameters() { return {chainParameter:[{key:'getTransactionFee', value:1000}, {key:'getUpdateAccountPermissionFee', value:100000000}]}; }
  async build(type, value) {
    const now = states.get(this).now();
    return seal({ref_block_bytes:'0064', ref_block_hash:'1234567812345678', timestamp:now, expiration:now+60000,
      contract:[{type, parameter:{type_url:`type.googleapis.com/protocol.${type}`, value:copy(value)}}]});
  }
  async transaction(id) { return copy(states.get(this).transactions.get(id)?.tx ?? {}); }
  async receipt(id) { return copy(states.get(this).transactions.get(id)?.receipt ?? {}); }
  async solidHead() { return {block_header:{raw_data:{number:states.get(this).height}}}; }
  get submitCount() { return states.get(this).submitCount; }
}
export function submitSimulation(node, tx) {
  const s = states.get(node);
  check(s, 'REAL_BROADCAST_DISABLED: only the built-in in-memory simulator can submit');
  check(!s.transactions.has(tx.txID), 'Duplicate simulated transaction');
  const c = tx.raw_data.contract[0]; const v = c.parameter.value;
  if (c.type === 'AccountPermissionUpdateContract') {
    s.account.owner_permission = copy(v.owner); s.account.active_permission = copy(v.actives);
    if (v.witness) s.account.witness_permission = copy(v.witness);
  } else {
    check(s.account.balance >= v.amount, 'Simulated insufficient balance');
    s.account.balance -= v.amount;
  }
  s.submitCount++; s.height++;
  s.transactions.set(tx.txID, {tx:{...copy(tx), ret:[{contractRet:'SUCCESS'}]}, receipt:{id:tx.txID, blockNumber:s.height, fee:0}});
  return {result:true, txid:tx.txID, simulated:true};
}
