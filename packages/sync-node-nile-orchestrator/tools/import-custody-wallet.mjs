import { fileURLToPath } from 'node:url';
import { CustodyVault } from '../src/custody-vault.mjs';
const arg=name=>{const i=process.argv.indexOf(name);if(i<0||!process.argv[i+1])throw Error(`Missing ${name}`);return process.argv[i+1];};
const userId=arg('--user'),expectedAccount=arg('--account');
if(process.argv.some(v=>/private.?key|secret=/i.test(v)))throw Error('Do not pass private keys on command line');
const vault=new CustodyVault({directory:fileURLToPath(new URL('../cache/custody/vault/',import.meta.url))});
try{console.log(JSON.stringify(vault.importFromEnvironment({userId,expectedAccount}),null,2));}finally{vault.close();delete process.env.SYNCNODE_CUSTODY_IMPORT_KEY;}
