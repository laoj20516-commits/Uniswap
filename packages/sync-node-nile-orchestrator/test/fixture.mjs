import { TronWeb, utils } from 'tronweb';
import { NileFlow } from '../src/index.mjs';
import { MemoryNile } from '../src/simulation.mjs';
import { copy } from '../src/policy.mjs';

// Public disposable test vector. Never funded; never passed to an RPC or real wallet.
export const TEST_KEY = '1'.padStart(64,'0');
export const OWNER = TronWeb.address.toHex(TronWeb.address.fromPrivateKey(TEST_KEY)).toLowerCase();
export const TO = '41' + '2'.repeat(40);
export function fixture() {
  const clock = {now:1800000000000};
  const account = {address:OWNER, balance:200000000,
    owner_permission:{type:0, id:0, permission_name:'owner', threshold:1, keys:[{address:OWNER,weight:1}]},
    active_permission:[{type:2, id:2, permission_name:'active', threshold:1, keys:[{address:OWNER,weight:1}], operations:'03'+'00'.repeat(31)}]};
  const target = {owner:copy(account.owner_permission), actives:copy(account.active_permission)};
  target.actives[0].operations = '02'+'00'.repeat(31);
  const qr = {version:1, network:'nile', asset:'TRX', to:TO, amountSun:'1000000', expiresAt:clock.now+300000, requestId:'test-0001'};
  const node = new MemoryNile(account, () => clock.now);
  const wallet = {calls:0, context:async () => ({account:OWNER, network:'nile'}), sign:async tx => {wallet.calls++; return utils.crypto.signTransaction(TEST_KEY, tx);}};
  const makeFlow = (overrides = {}) => new NileFlow({node, wallet, account:OWNER, qr:JSON.stringify(qr), now:() => clock.now, ...overrides});
  return {clock, account, target, qr, node, wallet, makeFlow, flow:makeFlow()};
}
export async function complete(flow, p) {
  const signed = await flow.sign(p.id, p.signConfirmation);
  await flow.submit(p.id, signed.submitConfirmation);
  return flow.reconcile(p.id);
}
