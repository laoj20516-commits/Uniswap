import fs from 'node:fs';
import {hexAddress} from '../../sync-node-tron/scripts/unified-workflow/policy.mjs';
import {base58FromHex41} from '../../sync-node-tron/scripts/local-wallet-keyfile.mjs';
import {renameWithRetry} from './ledger-rename.mjs';

/**
 * Allowed binding provenance sources. Only `approval` may ever stand in for holder-approval
 * evidence (and only when the recorded approval is still valid). `autobind`, `config`, `legacy`
 * and anything unknown are recorded for audit but never upgraded to `approval`.
 */
export const BINDING_PROVENANCE_SOURCES=Object.freeze(['approval','autobind','config','legacy']);
export const HOLDER_APPROVAL_SOURCE='approval';

/** Normalize a free-form source string to a known provenance source, defaulting to `legacy`. */
export function normalizeProvenanceSource(source){
 return BINDING_PROVENANCE_SOURCES.includes(source)?source:'legacy';
}

/**
 * Record a device→Owner binding's provenance into a mutable map keyed deviceId → ownerBase58 → entry.
 * Never rewrites an existing `approval` entry with a weaker source; a real approval always wins.
 */
export function recordBindingProvenance(provenance,{deviceId,ownerBase58,source,approvalId=null,planHash=null,boundAt=Date.now()}){
 if(!provenance||typeof provenance!=='object'||Array.isArray(provenance))return provenance;
 if(typeof deviceId!=='string'||typeof ownerBase58!=='string'||!deviceId||!ownerBase58)return provenance;
 const normalized=normalizeProvenanceSource(source);
 const perDevice=provenance[deviceId]&&typeof provenance[deviceId]==='object'&&!Array.isArray(provenance[deviceId])?provenance[deviceId]:(provenance[deviceId]={});
 const existing=perDevice[ownerBase58];
 if(existing?.source===HOLDER_APPROVAL_SOURCE&&normalized!==HOLDER_APPROVAL_SOURCE)return provenance;
 perDevice[ownerBase58]={source:normalized,approvalId:approvalId||null,planHash:planHash||null,boundAt};
 return provenance;
}

/** Drop a device→Owner provenance entry (on unbind); prune empty device buckets. */
export function dropBindingProvenance(provenance,deviceId,ownerBase58){
 if(!provenance||typeof provenance!=='object'||Array.isArray(provenance))return provenance;
 const perDevice=provenance[deviceId];
 if(!perDevice||typeof perDevice!=='object')return provenance;
 delete perDevice[ownerBase58];
 if(Object.keys(perDevice).length===0)delete provenance[deviceId];
 return provenance;
}

/**
 * Does this Owner hold at least one `approval`-sourced binding for one of the given device ids?
 * `config`, `autobind`, `legacy` and missing entries never count — that is the whole point of
 * strict provenance: persistence of a binding is not proof the holder approved it.
 */
export function hasApprovalProvenance(provenance,ownerBase58,deviceIds){
 if(!provenance||typeof provenance!=='object'||typeof ownerBase58!=='string'||!ownerBase58)return false;
 for(const deviceId of deviceIds||[]){
  const entry=provenance?.[deviceId]?.[ownerBase58];
  if(entry&&entry.source===HOLDER_APPROVAL_SOURCE)return true;
 }
 return false;
}

/**
 * Atomically rewrite v24DeviceOwners (and, when given, the v24DeviceUnbound tombstones and the
 * v24DeviceOwnerProvenance map) in the V2.5 config; no-op without a config path.
 */
export function persistDeviceOwners(configPath,deviceOwners,unboundDevices,provenance){
 if(typeof configPath!=='string'||!configPath)return;
 const raw=fs.readFileSync(configPath,'utf8').replace(/^\uFEFF/,'');
 const cfg=JSON.parse(raw);
 cfg.v24DeviceOwners=deviceOwners;
 if(unboundDevices!==undefined)cfg.v24DeviceUnbound=[...unboundDevices].sort();
 if(provenance!==undefined)cfg.v24DeviceOwnerProvenance=provenance;
 const text=JSON.stringify(cfg,null,4)+'\n';
 const tmp=configPath+'.tmp';
 fs.writeFileSync(tmp,text,{encoding:'utf8',mode:0o600});
 renameWithRetry(tmp,configPath);
}

/**
 * Live-bind newly paired V2.4 devices into the shared mutable v24DeviceOwners map
 * (no V2.5 process restart). Persists to V25_CONFIG when the map changes.
 * Only devices with no Owner binding are bound; a device already bound to another
 * Owner is never rebound or shared, since that would hand its DeviceApproval to a new Owner.
 * Devices an Owner explicitly unbound (`unboundDevices`) are never autobound again.
 */
export function startV24DeviceOwnerAutobind({
  stateFile,
  deviceOwners,
  unboundDevices=[],
  provenance=null,
  configPath,
  resolveOwnerHex41,
  intervalMs=2000,
  log=console.log,
}){
 if(typeof stateFile!=='string'||!stateFile)throw Error('stateFile required');
 if(!deviceOwners||typeof deviceOwners!=='object'||Array.isArray(deviceOwners))throw Error('mutable deviceOwners object required');
 if(typeof resolveOwnerHex41!=='function')throw Error('resolveOwnerHex41 required');
 if(!Array.isArray(unboundDevices))throw Error('unboundDevices must be an array of device ids');
 let stopped=false,lastSnapshot='';

 function listDeviceIds(){
  try{
   const db=JSON.parse(fs.readFileSync(stateFile,'utf8').replace(/^\uFEFF/,''));
   const devices=db?.devices&&typeof db.devices==='object'&&!Array.isArray(db.devices)?db.devices:{};
   return Object.keys(devices).filter(id=>/^[0-9a-f]{64}$/.test(id));
  }catch{return [];}
 }

 const persistOwners=()=>persistDeviceOwners(configPath,deviceOwners,undefined,provenance||undefined);

 function tick(){
  if(stopped)return;
  let owner;
  try{owner=resolveOwnerHex41();}catch{return;}
  if(typeof owner!=='string'||!/^41[0-9a-f]{40}$/.test(owner))return;
  const ownerBase58=base58FromHex41(owner);
  const ids=listDeviceIds();
  const snap=ids.slice().sort().join('|')+':'+Object.keys(deviceOwners).sort().join('|');
  if(snap===lastSnapshot)return;
  lastSnapshot=snap;
  let changed=false;
  for(const id of ids){
   if(unboundDevices.includes(id))continue;
   const existing=deviceOwners[id];
   if(Array.isArray(existing)&&existing.length>0){
    if(!existing.some(o=>{try{return hexAddress(o)===owner;}catch{return false;}})){
     log(`v24DeviceOwners autobind skip ${id.slice(0,16)}… (bound to another Owner)`);
    }
    continue;
   }
   deviceOwners[id]=[ownerBase58];
   // Autobind pairs Windows→Owner without a holder approval; record its source so strict provenance never
   // mistakes it for one.
   if(provenance)recordBindingProvenance(provenance,{deviceId:id,ownerBase58,source:'autobind'});
   changed=true;
   log(`v24DeviceOwners autobind ${id.slice(0,16)}… → ${ownerBase58}`);
  }
  if(changed){
   try{persistOwners();}catch(e){log('v24DeviceOwners persist failed: '+e.message);}
  }
 }

 const timer=setInterval(tick,intervalMs);timer.unref();
 tick();
 return {
  close(){stopped=true;clearInterval(timer);},
  flush(){lastSnapshot='';tick();},
 };
}

/** Prefer explicit autoBindOwner, else migrationOwner, else the single unique Owner already in bindings. */
export function resolveAutobindOwnerHex41({autoBindOwner=null,migrationOwner=null,deviceOwners=null}={}){
 if(autoBindOwner!=null&&autoBindOwner!=='')return hexAddress(autoBindOwner);
 if(migrationOwner!=null&&migrationOwner!=='')return hexAddress(migrationOwner);
 const found=new Set();
 for(const list of Object.values(deviceOwners||{})){
  if(!Array.isArray(list))continue;
  for(const raw of list){
   try{found.add(hexAddress(raw));}catch{/* skip */}
  }
 }
 if(found.size===1)return [...found][0];
 throw Error('autoBindOwner (or a single existing v24DeviceOwners Owner) required');
}
