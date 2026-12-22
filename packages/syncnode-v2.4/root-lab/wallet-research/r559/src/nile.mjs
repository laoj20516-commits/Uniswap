import {TronWeb} from 'tronweb';
import {ACCOUNT_A} from './core.mjs';
export const tronWeb=new TronWeb({fullHost:process.env.NILE_URL||'https://nile.trongrid.io'});
export async function readPermissions(address=ACCOUNT_A){if(!tronWeb.isAddress(address))throw Error('INVALID_ADDRESS');const a=await tronWeb.trx.getAccount(address);return {address,owner:a.owner_permission??null,actives:a.active_permission??[],witness:a.witness_permission??null}}
if(process.argv[1]?.endsWith('nile.mjs'))readPermissions(process.env.OWNER_ADDRESS||ACCOUNT_A).then(x=>console.log(JSON.stringify(x,null,2))).catch(e=>{console.error(e.message);process.exitCode=1});
