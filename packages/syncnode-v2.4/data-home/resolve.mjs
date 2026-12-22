/**
 * Unified runtime data home for SyncNode V2.4/V2.5.
 * Default: %LOCALAPPDATA%/SyncNode/{v24,v25}
 * Override: SYNCNODE_HOME=<absolute dir outside the repo>
 *
 * Secrets / ledger / KeyVault stay OUT of Git. tools/ is separate (CLI toolchain).
 */
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

export const PACKAGE_ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
export const HOME_LAYOUT_VERSION=1;

function localAppData(env=process.env){
 return env.LOCALAPPDATA||env.HOME||'';
}

/** Preferred unified home (may not exist yet). */
export function defaultSyncNodeHome({env=process.env}={}){
 if(env.SYNCNODE_HOME&&String(env.SYNCNODE_HOME).trim()){
  return path.resolve(String(env.SYNCNODE_HOME).trim());
 }
 return path.join(localAppData(env),'SyncNode');
}

/** Legacy split homes (pre-unification). */
export function legacyHomes({env=process.env}={}){
 const base=localAppData(env);
 return {
  v24:path.join(base,'SyncNodeV24'),
  v25:path.join(base,'SyncNodeV25'),
 };
}

function existsDir(p){
 try{return fs.existsSync(p)&&fs.statSync(p).isDirectory();}catch{return false;}
}

/**
 * Resolve active home:
 * 1) SYNCNODE_HOME if set
 * 2) %LOCALAPPDATA%/SyncNode if initialized (home.json or v24/v25 present)
 * 3) else null → callers fall back to legacy paths
 */
export function resolveSyncNodeHome({env=process.env}={}){
 const preferred=defaultSyncNodeHome({env});
 if(env.SYNCNODE_HOME&&String(env.SYNCNODE_HOME).trim())return preferred;
 const marker=path.join(preferred,'home.json');
 if(fs.existsSync(marker)||existsDir(path.join(preferred,'v24'))||existsDir(path.join(preferred,'v25'))){
  return preferred;
 }
 return null;
}

export function dataPaths({env=process.env,home=null}={}){
 const unified=home||resolveSyncNodeHome({env});
 const legacy=legacyHomes({env});
 const use=unified||null;
 const v24=use?path.join(use,'v24'):legacy.v24;
 const v25=use?path.join(use,'v25'):legacy.v25;
 return {
  mode:use?'UNIFIED':'LEGACY',
  home:use||defaultSyncNodeHome({env}),
  packageRoot:PACKAGE_ROOT,
  v24Root:v24,
  v25Root:v25,
  v24Data:path.join(v24,'data'),
  v24Secrets:path.join(v24,'secrets'),
  adminTokenFile:path.join(v24,'secrets','relay-admin-token.txt'),
  v24StateFile:path.join(v24,'data','state.json'),
  v25Config:path.join(v25,'v25.local.json'),
  v25Ledger:path.join(v25,'ledger'),
  v25Signer:path.join(v25,'signer'),
  v25OwnerKeyVault:path.join(v25,'owner-key-vault'),
  v25Secrets:path.join(v25,'secrets'),
  v25Drop:path.join(v25,'OWNER_A_DROP'),
  v25ServerKey:path.join(v25,'secrets','owner-vault-server.key'),
  legacy,
 };
}

export function dataHomeStatus({env=process.env}={}){
 const paths=dataPaths({env});
 const check=p=>({path:p,exists:fs.existsSync(p)});
 return {
  layoutVersion:HOME_LAYOUT_VERSION,
  mode:paths.mode,
  home:paths.home,
  syncNodeHomeEnv:env.SYNCNODE_HOME||null,
  paths:{
   adminToken:check(paths.adminTokenFile),
   v24State:check(paths.v24StateFile),
   v25Config:check(paths.v25Config),
   v25Ledger:check(paths.v25Ledger),
   v25OwnerKeyVault:check(paths.v25OwnerKeyVault),
   v25ServerKey:check(paths.v25ServerKey),
   v25Signer:check(paths.v25Signer),
   v25Drop:check(paths.v25Drop),
  },
  legacy:{
   v24:check(paths.legacy.v24),
   v25:check(paths.legacy.v25),
  },
  note:paths.mode==='UNIFIED'
   ?'Using SyncNode home (v24+v25 under one root). Secrets remain outside Git.'
   :'Unified home not initialized — falling back to SyncNodeV24 / SyncNodeV25. Run: npm run data:init',
 };
}
