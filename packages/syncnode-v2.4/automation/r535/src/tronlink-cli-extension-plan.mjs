/**
 * DeviceApproval-bound plan for TronLink CLI extension popup transfers.
 * planHash must match phone approval; transfer fields are re-checked at sign time.
 */
import {randomBytes,randomUUID} from 'node:crypto';
import {digest,hexAddress} from '../../../../sync-node-tron/scripts/unified-workflow/policy.mjs';

const reject=(code,message)=>Object.assign(Error(message),{code});
const ADDR=/^T[1-9A-HJ-NP-Za-km-z]{33}$/;

export const EXTENSION_SIGN_PURPOSE='TRONLINK_CLI_EXTENSION_TRANSFER';

export function assertExtensionTransferShape({type,toAddress,amount,contract=null}={}){
 const t=String(type||'').toLowerCase();
 if(t!=='trx'&&t!=='trc20')throw reject('TRANSFER_TYPE','Only trx|trc20 allowed on gated extension channel');
 if(!ADDR.test(String(toAddress||'')))throw reject('INVALID_ADDRESS','toAddress must be a base58 TRON address');
 if(amount==null||amount===''||Number(amount)<0)throw reject('AMOUNT','amount required');
 if(t==='trc20'){
  if(!contract||!ADDR.test(String(contract)))throw reject('CONTRACT','trc20 requires contract base58 address');
 }else if(contract!=null){
  throw reject('TRANSFER_ARGS','trx forbids contract');
 }
 return {
  type:t,
  toAddress:String(toAddress),
  amount:String(amount),
  ...(t==='trc20'?{contract:String(contract)}:{}),
 };
}

/**
 * @param {object} opts
 * @param {string} opts.owner hex41 or base58 Owner
 * @param {string} opts.type trx|trc20
 * @param {string} opts.toAddress
 * @param {string|number} opts.amount
 * @param {string|null} [opts.contract]
 * @param {number} [opts.now]
 * @param {number} [opts.ttlMs] default 15m (DeviceApproval window)
 */
export function buildExtensionSignPlan({
 owner,
 type,
 toAddress,
 amount,
 contract=null,
 now=Date.now(),
 ttlMs=900_000,
}={}){
 if(owner==null)throw reject('OWNER_REQUIRED','owner required for DeviceApproval plan');
 const transfer=assertExtensionTransferShape({type,toAddress,amount,contract});
 const walletAddress=hexAddress(owner);
 const id=randomUUID();
 const createdAt=now;
 const expiresAt=now+ttlMs;
 const plan={
  id,
  kind:'TRONLINK_CLI_EXTENSION_SIGN',
  purpose:EXTENSION_SIGN_PURPOSE,
  walletAddress,
  network:'nile',
  chainId:3448148188,
  transfer,
  createdAt,
  expiresAt,
 };
 return {
  plan,
  planHash:digest(plan),
  nonce:randomBytes(32).toString('base64url'),
  expiresAt,
  transfer,
 };
}

export function assertTransferMatchesPlan(plan,transfer){
 const expected=plan?.transfer;
 if(!expected||typeof expected!=='object')throw reject('PLAN_TRANSFER','plan.transfer missing');
 const got=assertExtensionTransferShape(transfer);
 if(got.type!==expected.type||got.toAddress!==expected.toAddress||got.amount!==String(expected.amount)){
  throw reject('TRANSFER_MISMATCH','transfer fields must match DeviceApproval plan');
 }
 if((got.contract||null)!==(expected.contract||null)){
  throw reject('TRANSFER_MISMATCH','contract must match DeviceApproval plan');
 }
 return got;
}
