/**
 * R5.37 — Mac Wireless Automation Host registry (Windows V2.5 side).
 * Host readiness is separate from migration HANDOFF_STATES.
 * QR / PWA never replaces Apple pairing or TronLink page automation.
 */
import {randomBytes,createHash,randomUUID} from 'node:crypto';

export const MAC_HOST_READINESS=Object.freeze([
 'REGISTERED',
 'MAC_HOST_READY',
 'APPLE_WIRELESS_PAIRED',
 'IPHONE_NETWORK_READY',
 'REMOTE_XPC_READY',
 'WDA_RUNNING',
 'APPIUM_SESSION_READY',
]);

const DEFAULT_TTL_MS=15*60*1000;

function hashToken(token){
 return createHash('sha256').update(token).digest('hex');
}

function publicHost(h){
 return {
  hostId:h.hostId,
  label:h.label,
  udid:h.udid,
  iosVersion:h.iosVersion,
  readiness:h.readiness,
  appiumHub:h.appiumHub,
  tunnelRegistryPort:h.tunnelRegistryPort,
  lastHeartbeatAt:h.lastHeartbeatAt,
  expiresAt:h.expiresAt,
  wireless:true,
  mode:'MAC_WIRELESS_APPIUM',
 };
}

/**
 * @param {{now?:()=>number,ttlMs?:number}} [opts]
 */
export function createMacHostRegistry(opts={}){
 const now=typeof opts.now==='function'?opts.now:Date.now;
 const ttlMs=typeof opts.ttlMs==='number'?opts.ttlMs:DEFAULT_TTL_MS;
 /** @type {Map<string, object>} hostId → record */
 const hosts=new Map();
 /** @type {Map<string, string>} tokenHash → hostId */
 const tokens=new Map();
 /** @type {Map<string, object>} taskId → last result */
 const results=new Map();

 function purge(){
  const t=now();
  for(const [id,h] of hosts){
   if(h.expiresAt<=t){
    hosts.delete(id);
    if(h.tokenHash)tokens.delete(h.tokenHash);
   }
  }
 }

 function resolveHost(reqToken){
  purge();
  if(typeof reqToken!=='string'||!reqToken){
   throw Object.assign(Error('Host token required'),{code:'HOST_TOKEN_REQUIRED'});
  }
  const hostId=tokens.get(hashToken(reqToken));
  if(!hostId)throw Object.assign(Error('Invalid or expired host token'),{code:'HOST_TOKEN_INVALID'});
  const h=hosts.get(hostId);
  if(!h||h.expiresAt<=now()){
   tokens.delete(hashToken(reqToken));
   hosts.delete(hostId);
   throw Object.assign(Error('Host session expired'),{code:'HOST_EXPIRED'});
  }
  return h;
 }

 return {
  /**
   * Mac host self-registers over HTTPS relay.
   * @param {object} body
   */
  register(body={}){
   purge();
   const udid=typeof body.udid==='string'&&body.udid.trim()?body.udid.trim():null;
   if(!udid)throw Object.assign(Error('udid required'),{code:'UDID_REQUIRED'});
   const hostId=body.hostId&&typeof body.hostId==='string'?body.hostId:randomUUID();
   const token=randomBytes(32).toString('base64url');
   const tokenHash=hashToken(token);
   const t=now();
   const readiness=MAC_HOST_READINESS.includes(body.readiness)?body.readiness:'REGISTERED';
   const rec={
    hostId,
    label:typeof body.label==='string'?body.label:'mac-wireless',
    udid,
    iosVersion:body.iosVersion?String(body.iosVersion):null,
    readiness,
    appiumHub:body.appiumHub||'http://127.0.0.1:4723',
    tunnelRegistryPort:Number(body.tunnelRegistryPort||43000),
    wireless:true,
    lastHeartbeatAt:new Date(t).toISOString(),
    expiresAt:t+ttlMs,
    tokenHash,
    meta:body.meta&&typeof body.meta==='object'?body.meta:{},
   };
   // Replace prior registration for same hostId
   const prev=hosts.get(hostId);
   if(prev?.tokenHash)tokens.delete(prev.tokenHash);
   hosts.set(hostId,rec);
   tokens.set(tokenHash,hostId);
   return {token,host:publicHost(rec),ttlMs};
  },

  heartbeat(token,body={}){
   const h=resolveHost(token);
   const t=now();
   h.lastHeartbeatAt=new Date(t).toISOString();
   h.expiresAt=t+ttlMs;
   if(body.readiness&&MAC_HOST_READINESS.includes(body.readiness))h.readiness=body.readiness;
   if(body.udid)h.udid=String(body.udid);
   if(body.iosVersion)h.iosVersion=String(body.iosVersion);
   if(body.tunnelRegistryPort!=null)h.tunnelRegistryPort=Number(body.tunnelRegistryPort);
   if(body.meta&&typeof body.meta==='object')h.meta={...h.meta,...body.meta};
   return {ok:true,host:publicHost(h)};
  },

  /**
   * Nav / readiness result from Mac host (idempotent per taskId+phase).
   */
  reportResult(token,body={}){
   const h=resolveHost(token);
   const taskId=body.taskId;
   if(typeof taskId!=='string'||!taskId){
    throw Object.assign(Error('taskId required'),{code:'TASK_ID_REQUIRED'});
   }
   const phase=typeof body.phase==='string'?body.phase:'NAV_RESULT';
   const key=`${taskId}:${phase}`;
   const prev=results.get(key);
   if(prev&&prev.nonce&&body.nonce&&prev.nonce===body.nonce){
    return {ok:true,idempotent:true,result:prev};
   }
   const entry={
    taskId,
    phase,
    hostId:h.hostId,
    udid:h.udid,
    status:body.status||null,
    line:body.line||'APPIUM_XCUITEST_ACTIVATE_APP',
    deeplinkUsed:false,
    evidenceSummary:body.evidenceSummary||null,
    sourceDigest:body.sourceDigest||null,
    at:new Date(now()).toISOString(),
    nonce:body.nonce||null,
    planHash:body.planHash||null,
   };
   results.set(key,entry);
   if(body.readiness&&MAC_HOST_READINESS.includes(body.readiness)){
    h.readiness=body.readiness;
    h.lastHeartbeatAt=entry.at;
    h.expiresAt=now()+ttlMs;
   }
   return {ok:true,idempotent:false,result:entry,host:publicHost(h)};
  },

  list(){
   purge();
   return [...hosts.values()].map(publicHost);
  },

  getResult(taskId,phase='NAV_RESULT'){
   return results.get(`${taskId}:${phase}`)||null;
  },

  status(){
   purge();
   const list=[...hosts.values()].map(publicHost);
   const sessionReady=list.filter(h=>h.readiness==='APPIUM_SESSION_READY');
   const xpcReady=list.filter(h=>[
    'REMOTE_XPC_READY','WDA_RUNNING','APPIUM_SESSION_READY',
   ].includes(h.readiness));
   return {
    mode:'MAC_WIRELESS_APPIUM',
    hosts:list.length,
    sessionReady:sessionReady.length,
    remoteXpcReady:xpcReady.length,
    hostsPublic:list,
    note:'USB once for Apple pairing; daily run wireless. QR ≠ Apple pairing.',
   };
  },

  /** Test helper */
  _resolveHost:resolveHost,
 };
}
