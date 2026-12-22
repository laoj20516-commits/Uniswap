import {initializeIndependentSigner} from './signer.mjs';
import {createTronAdapters} from './tron-adapters.mjs';
const [command='help',...args]=process.argv.slice(2);
try{
 if(command==='preflight'){
  if(args.length)throw Error('preflight takes no wallet or secret arguments');
  const adapters=createTronAdapters();const verified=await adapters.assertNetwork();
  console.log(JSON.stringify({version:'2.5',network:'nile',chainId:3448148188,networkVerified:verified,broadcast:false,signerConfigured:false,permissionUpdate:'not executed',signerProof:'not executed'},null,2));
 }else if(command==='init-signer'){
  if(args.length!==2||args[0]!=='--dir')throw Error('Usage: init-signer --dir ABSOLUTE_PRIVATE_DIRECTORY');
  console.log(JSON.stringify(initializeIndependentSigner(args[1]),null,2));
 }else if(command==='help'){
  console.log('SyncNode V2.5: preflight (read-only Nile check) | init-signer --dir PRIVATE_DIRECTORY. HTTPS workflow: run npm run workflow:v25 in packages/syncnode-v2.4 with V25_CONFIG. No CLI transaction broadcast.');
 }else throw Error('Unknown workflow command');
}catch(error){console.error(error.message);process.exitCode=1;}
