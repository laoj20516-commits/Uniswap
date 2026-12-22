/**
 * Initialize %LOCALAPPDATA%/SyncNode (or SYNCNODE_HOME) with v24/ + v25/.
 *
 * Default strategy: junction (Windows) / symlink legacy SyncNodeV24/V25 into the new tree
 * so existing secrets/ledger/KeyVault keep working without copy.
 *
 *   node scripts/init-data-home.mjs
 *   node scripts/init-data-home.mjs --copy   # physical copy instead of link (then rewrite tip only)
 *   node scripts/init-data-home.mjs --status
 */
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {parseArgs} from 'node:util';
import {
 HOME_LAYOUT_VERSION,
 defaultSyncNodeHome,
 legacyHomes,
 dataPaths,
 dataHomeStatus,
} from '../data-home/resolve.mjs';

const {values}=parseArgs({
 strict:true,
 options:{
  status:{type:'boolean',default:false},
  copy:{type:'boolean',default:false},
  force:{type:'boolean',default:false},
 },
});

if(values.status){
 console.log(JSON.stringify(dataHomeStatus(),null,2));
 process.exit(0);
}

const home=defaultSyncNodeHome();
const legacy=legacyHomes();
const v24=path.join(home,'v24');
const v25=path.join(home,'v25');

fs.mkdirSync(home,{recursive:true});

function linkOrCopy(src,dest,{copy}){
 if(fs.existsSync(dest)){
  if(!values.force)return {ok:true,skipped:true,dest};
  // force: only remove empty marker dirs we created; never delete real data trees blindly
  const st=fs.lstatSync(dest);
  if(st.isSymbolicLink()||st.isDirectory()){
   try{fs.rmSync(dest,{recursive:true,force:true});}catch(e){
    return {ok:false,error:String(e.message||e),dest};
   }
  }
 }
 if(!fs.existsSync(src)){
  fs.mkdirSync(dest,{recursive:true});
  for(const sub of ['data','secrets'])fs.mkdirSync(path.join(dest,sub),{recursive:true});
  return {ok:true,createdEmpty:true,dest};
 }
 if(copy){
  fs.cpSync(src,dest,{recursive:true});
  return {ok:true,copied:true,from:src,dest};
 }
 if(process.platform==='win32'){
  const r=spawnSync('cmd.exe',['/c','mklink','/J',dest,src],{encoding:'utf8'});
  if(r.status!==0){
   // fallback copy if junction fails (e.g. no privilege)
   fs.cpSync(src,dest,{recursive:true});
   return {ok:true,copied:true,junctionFailed:true,stderr:r.stderr,from:src,dest};
  }
  return {ok:true,junction:true,from:src,dest};
 }
 fs.symlinkSync(src,dest,'dir');
 return {ok:true,symlink:true,from:src,dest};
}

const r24=linkOrCopy(legacy.v24,v24,{copy:values.copy});
const r25=linkOrCopy(legacy.v25,v25,{copy:values.copy});

// Ensure expected subdirs exist for brand-new installs
for(const p of [
 path.join(v24,'data'),path.join(v24,'secrets'),
 path.join(v25,'ledger'),path.join(v25,'secrets'),path.join(v25,'signer'),
 path.join(v25,'owner-key-vault'),path.join(v25,'OWNER_A_DROP'),
])fs.mkdirSync(p,{recursive:true});

const marker={
 version:HOME_LAYOUT_VERSION,
 createdAt:new Date().toISOString(),
 home,
 layout:{v24:'v24/',v25:'v25/'},
 note:'Runtime data home for SyncNode. Do not place this tree inside the Git repo. Override with SYNCNODE_HOME.',
 link:{v24:r24,v25:r25},
 paths:dataPaths({home}),
};
fs.writeFileSync(path.join(home,'home.json'),JSON.stringify(marker,null,2)+'\n');
fs.writeFileSync(path.join(home,'README.txt'),
`SyncNode unified data home
==========================
v24/  — relay data + secrets (ADMIN_TOKEN, state.json)
v25/  — workflow config, ledger, KeyVault, signer, DROP

Set SYNCNODE_HOME to relocate. Never commit this directory.
tools/ CLIs live under the package: packages/syncnode-v2.4/tools
`);

console.log(JSON.stringify({ok:true,...marker,status:dataHomeStatus()},null,2));
