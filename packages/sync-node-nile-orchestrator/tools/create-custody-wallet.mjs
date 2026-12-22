import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CustodyVault } from '../src/custody-vault.mjs';
const index=process.argv.indexOf('--user'),userId=index>=0?process.argv[index+1]:null;
if(!userId)throw Error('Provide --user <local user ID>; inject SYNCNODE_CUSTODY_MASTER_KEY via secret configuration');
const vault=new CustodyVault({directory:fileURLToPath(new URL('../cache/custody/vault/',import.meta.url))});
try{console.log(JSON.stringify(vault.createWallet({userId}),null,2));}finally{vault.close();}
