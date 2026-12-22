import { TronWeb } from 'tronweb';
export const NILE='https://nile.trongrid.io';
export function createNileReadAdapter(endpoint=NILE){
  const tronWeb=new TronWeb({fullHost:endpoint});
  return {tronWeb,async readAccount(address){return tronWeb.trx.getAccount(address);},async readTransaction(txID){return tronWeb.trx.getTransactionInfo(txID);}};
}
export async function buildUnsignedTrx({tronWeb,owner,recipient,amountSun,permissionId=3}){
  if(!tronWeb.isAddress(owner)||!tronWeb.isAddress(recipient))throw Error('INVALID_ADDRESS');
  const tx=await tronWeb.transactionBuilder.sendTrx(recipient,amountSun,owner,{permissionId});
  if(!tx?.raw_data?.contract?.length)throw Error('EMPTY_TRANSACTION');
  return tx;
}
export async function buildUnsignedPermissionUpdate({tronWeb,owner,ownerPermission,activePermissions}){
  if(!Array.isArray(activePermissions)||!activePermissions.length)throw Error('ACTIVE_REQUIRED');
  // Must pass ALL existing permissions that should be retained; this API replaces the permission set.
  return tronWeb.transactionBuilder.updateAccountPermissions(owner,ownerPermission,null,activePermissions);
}
