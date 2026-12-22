import express from 'express';
import {AsyncLocalStorage} from 'node:async_hooks';
import helmet from 'helmet';
import {randomBytes,randomUUID,createHash,createPublicKey,verify,timingSafeEqual} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {installDeviceApprovalRoutes} from './device-approval-routes.mjs';
import {createWebAuthnDevices} from './webauthn-device.mjs';
import {hexAddress} from '../../sync-node-tron/scripts/unified-workflow/policy.mjs';
import {readWebClipProfile} from '../mdm/webclip/profile-generator.mjs';
import {installPairingImageRoutes} from './pairing-image.mjs';
import {mountPwaStatic} from './pwa-static.mjs';
import {renameWithRetry} from './ledger-rename.mjs';
import {pairingQrText, pairingSlotActive} from '../scripts/pairing-qr.mjs';
import {pairingQrPng} from '../scripts/pairing-qr-display.mjs';
import {mountShortcutsApi} from '../automation/r546/shortcuts-http.mjs';
import {mountIctrlAnnounceApi} from '../automation/r545/ictrl-announce-http.mjs';
import {mountR548Api} from '../automation/r548/http.mjs';
import {createNileR548Hooks} from '../automation/r548/nile.mjs';
import os from 'node:os';
const token=()=>randomBytes(32).toString('base64url');
const hash=s=>createHash('sha256').update(s).digest('hex');
const fail=(status,message)=>Object.assign(new Error(message),{status});
export function createApp({dir,adminToken,pollMs=20000,deviceWebAuthn=null,workflowOrigin=null,now=Date.now,autoPairing=false,acceptanceOwner=null,onPairingIssued=null,walletSessionLedger=null}){
 if(!adminToken||adminToken.length<32)throw Error('ADMIN_TOKEN must contain at least 32 characters');
 fs.mkdirSync(dir,{recursive:true});const file=path.join(dir,'state.json');
 const initial=fs.existsSync(file)?fs.readFileSync(file):null;
 const db=initial?JSON.parse(initial.toString('utf8')):{pairings:{},devices:{},tasks:{},results:{},nonces:{}};
 for(const name of ['pairings','devices','tasks','results','nonces'])if(!db[name]||typeof db[name]!=='object'||Array.isArray(db[name]))throw Error('Invalid relay ledger structure');
 db.webauthnChallenges??={};
 // Failed commits stop this process from serving uncommitted in-memory state.
 const context=new AsyncLocalStorage();let storageFailed=false;
 let revision=initial?hash(initial):null;
 db.audit??=[];if(!Array.isArray(db.audit))throw Error('Invalid relay audit structure');
 const healthy=()=>{
  if(!storageFailed){try{const current=fs.existsSync(file)?hash(fs.readFileSync(file)):null;if(current!==revision)storageFailed=true;}catch{storageFailed=true;}}
  if(storageFailed)throw fail(503,'Relay storage unavailable; restart after recovery');
 };
 const save=(evidence={})=>{
  healthy();let lock;
  try{
   lock=fs.openSync(file+'.lock','wx',0o600);
   const current=fs.existsSync(file)?hash(fs.readFileSync(file)):null;
   if(current!==revision)throw Error('Relay ledger changed outside this process');
   const request=context.getStore();
   db.audit.push({id:randomUUID(),at:now(),event:'ledger_commit',route:request?.route??'internal',method:request?.method??'internal',...evidence});
   const raw=JSON.stringify(db,null,2),fd=fs.openSync(file+'.tmp','w',0o600);
   try{fs.writeFileSync(fd,raw);fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
   renameWithRetry(file+'.tmp',file);revision=hash(raw);
  }catch{storageFailed=true;throw fail(503,'Relay storage commit failed; operator recovery required');}
  finally{if(lock!==undefined){try{fs.closeSync(lock);fs.unlinkSync(file+'.lock');}catch{storageFailed=true;throw fail(503,'Relay lock cleanup failed');}}}
 };
 const app=express();app.disable('x-powered-by');app.use(helmet());
 app.use((req,res,next)=>{res.set('cache-control','no-store');try{healthy();context.run({route:req.path,method:req.method},next);}catch(e){next(e);}});
 // Rejections have a separate journal so denying a request never commits partial state.
 app.use((req,res,next)=>{const json=res.json.bind(res);res.json=body=>{
  if(res.statusCode>=400&&!storageFailed){let fd;try{
   fd=fs.openSync(path.join(dir,'rejections.jsonl'),'a',0o600);
   fs.writeSync(fd,JSON.stringify({id:randomUUID(),at:now(),event:'request_rejected',route:req.route?.path??'unmatched',method:req.method,status:res.statusCode})+'\n');fs.fsyncSync(fd);
  }catch{storageFailed=true;res.status(503);body={error:'Relay audit unavailable; operator recovery required'};}finally{if(fd!==undefined)fs.closeSync(fd);}}
  return json(body);
 };next();});
 app.use('/api/r548',express.json({limit:'256kb'}));
 app.use(express.json({limit:'32kb'}));
 const digestOf=value=>createHash('sha256').update(String(value)).digest();
 const admin=(req,res,next)=>typeof req.headers.authorization==='string'&&timingSafeEqual(digestOf(req.headers.authorization),digestOf('Bearer '+adminToken))?next():res.status(401).json({error:'admin authentication required'});
 const check=(pub,payload,signature)=>{const k=createPublicKey({key:Buffer.from(pub,'base64'),format:'der',type:'spki'});if(k.asymmetricKeyType!=='ec'||k.asymmetricKeyDetails.namedCurve!=='prime256v1')throw fail(400,'P-256 required');if(!verify('sha256',Buffer.from(payload,'base64'),k,Buffer.from(signature,'base64')))throw fail(401,'invalid signature')};
 const auth=(req,res,next)=>{try{const {deviceId,payload,signature}=req.body;const d=Object.hasOwn(db.devices,deviceId)?db.devices[deviceId]:null;if(!d)throw fail(401,'unknown device');check(d.publicKey,payload,signature);const p=JSON.parse(Buffer.from(payload,'base64').toString('utf8'));if(p.deviceId!==deviceId)throw fail(401,'invalid signed envelope: deviceId mismatch');if(p.action!==req.path)throw fail(401,'invalid signed envelope: action mismatch');if(!Number.isSafeInteger(p.timestamp))throw fail(401,'invalid signed envelope: timestamp');if(Math.abs(now()-p.timestamp)>60000)throw fail(401,'invalid signed envelope: clock skew');if(typeof p.nonce!=='string'||p.nonce.length<16||p.nonce.length>128)throw fail(401,'invalid signed envelope: nonce');for(const [n,t]of Object.entries(db.nonces))if(t<now()-120000)delete db.nonces[n];const n=deviceId+':'+p.nonce;if(db.nonces[n])throw fail(409,'replayed request');db.nonces[n]=now();d.lastSeen=now();save();req.signed=p;next()}catch(e){next(e)}};
 // Public wall-clock for PWA signed envelopes (enroll has no timestamp; /device/* auth is ±60s).
 app.get('/device/time',(_req,res)=>res.json({serverTime:now()}));
 // {noExpiry:true} issues a code that stays valid until used once or revoked with DELETE /admin/pairings.
 app.post('/admin/pairings',admin,(req,res,next)=>{try{const body=req.body??{};if(typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>k!=='noExpiry')||(body.noExpiry!==undefined&&typeof body.noExpiry!=='boolean'))throw fail(400,'only {noExpiry:boolean} allowed');const code=token(),expires=body.noExpiry?null:now()+300000;db.pairings[hash(code)]={expires};save();res.json({code,expires})}catch(e){next(e)}});
 app.delete('/admin/pairings',admin,(req,res)=>{const revoked=Object.keys(db.pairings).length;db.pairings={};save();res.json({revoked})});
 app.get('/admin/wallet-sessions/:owner',admin,(req,res)=>{
  res.set('Cache-Control','no-store');
  if(!walletSessionLedger)return res.status(503).json({error:'WALLET_SESSION_LEDGER_DISABLED'});
  res.json({sessions:walletSessionLedger.forOwner(hexAddress(req.params.owner),now())});
 });
 app.get('/admin/wallet-network-sessions',admin,(req,res)=>{
  if(!walletSessionLedger)return res.status(503).json({error:'WALLET_SESSION_LEDGER_DISABLED'});
  if(typeof req.query.network!=='string')return res.status(400).json({error:'UNSUPPORTED_TRON_NETWORK'});
  try{res.json({sessions:walletSessionLedger.networkSessions(req.query.network,now())});}
  catch(error){
   if(error.message==='UNSUPPORTED_TRON_NETWORK')return res.status(400).json({error:error.message});
   throw error;
  }
 });
 app.get('/admin/state',admin,(req,res)=>res.json({devices:db.devices,tasks:db.tasks,results:db.results}));
 app.post('/admin/tasks',admin,(req,res,next)=>{try{exact(req.body,['deviceId','type']);const {deviceId,type}=req.body;if(type!=='DEVICE_INFO')throw fail(400,'only DEVICE_INFO allowed');if(!Object.hasOwn(db.devices,deviceId))throw fail(404,'unknown device');if(Object.values(db.tasks).some(t=>t.deviceId===deviceId&&t.status!=='done'&&Number.isSafeInteger(t.expiresAt)&&t.expiresAt>now()))throw fail(409,'device already has a pending task');const t={taskId:randomUUID(),deviceId,type,challenge:token(),createdAt:now(),expiresAt:now()+300000,status:'pending'};db.tasks[t.taskId]=t;save();res.json(t)}catch(e){next(e)}});
 const webauthn=deviceWebAuthn?createWebAuthnDevices(deviceWebAuthn):null;
 const pairingSlot=code=>{const slot=db.pairings[hash(String(code))];if(!slot||!(slot.expires===null||(Number.isSafeInteger(slot.expires)&&slot.expires>=now())))throw fail(401,'expired or consumed pairing');return slot;};
 const exact=(obj,keys)=>{if(!obj||typeof obj!=='object'||Array.isArray(obj)||Object.keys(obj).some(key=>!keys.includes(key)))throw fail(400,'unexpected field');};
 app.post('/enroll/webauthn/options',(req,res,next)=>{try{
  if(!webauthn)return res.status(404).json({error:'WebAuthn device registration is not configured'});
  exact(req.body,['code']);pairingSlot(req.body.code);
  for(const [id,row] of Object.entries(db.webauthnChallenges))if(row.expiresAt<=now()||row.consumedAt)delete db.webauthnChallenges[id];
  if(Object.keys(db.webauthnChallenges).length>=1000)throw fail(429,'Too many WebAuthn challenges');
  const challenge=randomBytes(32).toString('base64url'),userId=randomBytes(32).toString('base64url');
  db.webauthnChallenges[challenge]={purpose:'enroll',codeHash:hash(String(req.body.code)),expiresAt:now()+300000,consumedAt:null};save();
  res.json({challenge,rpId:webauthn.rpId,origin:webauthn.origin,user:{id:userId,name:'SyncNode device',displayName:'SyncNode device'}});
 }catch(e){next(e)}});
 app.post('/enroll',async(req,res,next)=>{try{
  const body=req.body??{},web=body.webauthn!==undefined,p256=['publicKey','payload','signature'].some(key=>body[key]!==undefined);
  if(web&&p256)throw fail(400,'Device enrollment proofs are mutually exclusive');
  if(web){
   if(!webauthn)return res.status(404).json({error:'WebAuthn device registration is not configured'});
   exact(body,['code','webauthn']);exact(body.webauthn,['credentialId','clientDataJSON','attestationObject']);
   const client=JSON.parse(Buffer.from(body.webauthn.clientDataJSON,'base64url').toString('utf8'));
   const row=db.webauthnChallenges[client?.challenge];
   if(!row||row.purpose!=='enroll'||row.consumedAt||row.expiresAt<=now()||row.codeHash!==hash(String(body.code)))throw fail(401,'WebAuthn challenge expired or consumed');
   pairingSlot(body.code);
   const enrolled=await webauthn.registration({...body.webauthn,expectedChallenge:client.challenge});
   healthy();pairingSlot(body.code);if(row.expiresAt<=now()||row.consumedAt||!db.pairings[hash(String(body.code))])throw fail(401,'WebAuthn challenge expired or consumed');
   if(db.devices[enrolled.deviceId])throw fail(409,'device already enrolled');
   row.consumedAt=now();delete db.pairings[hash(String(body.code))];pairingImages.release();
   const session=randomBytes(32).toString('base64url');
   db.devices[enrolled.deviceId]={deviceId:enrolled.deviceId,deviceType:'webauthn',credentialId:enrolled.credentialId,cosePublicKey:enrolled.cosePublicKey,signCount:enrolled.signCount,origin:enrolled.origin,rpId:enrolled.rpId,sessionHash:hash(session),registeredAt:now()};
   save();try{openAcceptance(enrolled.deviceId);}catch{/* Enrollment stands. The next poll opens a fresh plan. */}return res.json({deviceId:enrolled.deviceId,deviceType:'webauthn',session});
  }
  exact(body,['code','publicKey','payload','signature']);const {code,publicKey,payload,signature}=body;pairingSlot(code);check(publicKey,payload,signature);const p=JSON.parse(Buffer.from(payload,'base64').toString('utf8'));if(p.code!==code||p.action!=='enroll'||p.publicKey!==publicKey)throw fail(401,'pairing proof mismatch');const deviceId=hash(Buffer.from(publicKey,'base64'));if(db.devices[deviceId])return res.status(409).json({error:'device already enrolled',deviceId});delete db.pairings[hash(code)];pairingImages.release();db.devices[deviceId]={deviceId,publicKey,registeredAt:now()};save();res.json({deviceId});
 }catch(e){next(e)}});
 app.post('/device/poll',auth,async(req,res)=>{const end=Date.now()+pollMs;let task;do{task=Object.values(db.tasks).find(t=>t.deviceId===req.signed.deviceId&&t.status==='pending'&&t.type==='DEVICE_INFO'&&Number.isSafeInteger(t.expiresAt)&&t.expiresAt>now()&&Object.hasOwn(db.devices,t.deviceId));if(task||Date.now()>=end||res.destroyed)break;await new Promise(r=>setTimeout(r,100))}while(true);healthy();if(!Object.hasOwn(db.devices,req.signed.deviceId))return res.status(401).json({error:'device unpaired'});if(!res.destroyed)res.json({task:task||null})});
 app.post('/device/result',auth,(req,res,next)=>{try{const p=req.signed;exact(p,['deviceId','action','timestamp','nonce','taskId','challenge','type','info']);const t=db.tasks[p.taskId];if(!t||t.deviceId!==p.deviceId||t.status!=='pending'||t.type!=='DEVICE_INFO'||!Number.isSafeInteger(t.expiresAt)||t.expiresAt<=now()||t.challenge!==p.challenge||p.type!=='DEVICE_INFO')throw fail(409,'task mismatch or already completed');if(!p.info||typeof p.info!=='object'||Array.isArray(p.info))throw fail(400,'info required');const allowed=['manufacturer','model','sdk','release','appUid'];if(Object.keys(p.info).some(k=>!allowed.includes(k)))throw fail(400,'unexpected info field');db.results[t.taskId]={receivedAt:Date.now(),verified:true,envelope:req.body,result:p};t.status='done';save({event:'task_result_accepted',taskId:t.taskId,deviceId:t.deviceId});res.json({accepted:true})}catch(e){next(e)}});
 const openAcceptance=installDeviceApprovalRoutes({app,db,save,admin,auth,now,webauthn,hash,healthy,acceptanceOwner}).openAcceptance;
 const pairingHolder={};
 let minting=null;
 const issueFreshPairing=()=>{
  if(minting)return minting;
  minting=(async()=>{
   const current=pairingHolder.store.publishedHash();
   const stale=Object.entries(db.pairings).filter(([id,slot])=>slot?.auto===true&&id!==current);
   if(Object.values(db.pairings).filter(slot=>pairingSlotActive(slot,now())).length-stale.length>=5)throw fail(429,'pairing issuance limited');
   for(const [id] of stale)delete db.pairings[id];
   const code=token();
   db.pairings[hash(code)]={expires:null,auto:true};
   save({event:'pairing_issued'});
   // Funnel path-split: workflowOrigin defaults to the same public HTTPS origin as the relay (/api → V2.5).
   const depositOrigin=workflowOrigin||deviceWebAuthn.origin;
   const png=await pairingQrPng(pairingQrText(deviceWebAuthn.origin,code,depositOrigin));
   pairingHolder.store.publish(png);
   if(typeof onPairingIssued==='function'){try{await onPairingIssued({code,origin:deviceWebAuthn.origin,workflowOrigin:depositOrigin});}catch{/* Local display only. The phone still receives the image. */}}
   return png;
  })().finally(()=>{minting=null;});
  return minting;
 };
 const pairingImages=installPairingImageRoutes({app,express,db,now,hash,fail,admin,origin:deviceWebAuthn?.origin||null,issuePairing:autoPairing===true&&deviceWebAuthn?.origin?issueFreshPairing:null});
 pairingHolder.store=pairingImages;
 const redirectWallet=destination=>(_req,res)=>{
  res.set('Cache-Control','no-store');
  let target;
  try{target=new URL(workflowOrigin||deviceWebAuthn?.origin||'');}catch{return res.status(503).send('V2.5 HTTPS 钱包入口尚未配置');}
  if(target.protocol!=='https:'||target.origin!==(workflowOrigin||deviceWebAuthn?.origin))return res.status(503).send('V2.5 HTTPS 钱包入口配置无效');
  return res.redirect(302,new URL(destination,target).href);
 };
 app.get('/pwa/native-wallet',redirectWallet('/workflow/#connect-wc-native'));
 app.get('/pwa/tron-wallet',redirectWallet('/workflow/tron-wallet.html'));
 app.get('/pwa/SyncNodeDevice.mobileconfig',(req,res)=>{res.set('Content-Type','application/x-apple-aspen-config; charset=utf-8');res.set('Content-Disposition','attachment; filename="SyncNodeDevice.mobileconfig"');res.set('Cache-Control','no-store');res.send(readWebClipProfile());});
 // R5.46/R5.47 — Safari PWA same-origin Start/Authorize/Status (not UI automation).
 // Optional R5.45 nav handoff: SYNCNODE_R546_R545_HANDOFF=1 (separate track; fail-closed).
 mountShortcutsApi(app,{
  storePath:path.join(dir,'r546-shortcuts-tasks.json'),
  token:process.env.SYNCNODE_SHORTCUTS_TOKEN||'',
  pinnedOwnerBase58:acceptanceOwner||process.env.DEVICE_APPROVAL_OWNER||process.env.R545_OWNER_BASE58||null,
 });
 // Phone announces LAN/Tailscale IP → Windows r545:ictrl-session watch
 mountIctrlAnnounceApi(app,{
  storePath:process.env.SYNCNODE_ICTRL_ANNOUNCE_STORE||path.join(process.env.LOCALAPPDATA||process.env.HOME||os.homedir(),'SyncNode','ictrl','announcements.json'),
 });
 // R5.48 — Nile on-chain Active #3 authorize (TronLink sign adapter; broadcast gated)
 // Funnel production /api → V2.5 adapters; relay path uses TronWeb when SYNCNODE_R548_NILE=1.
 {
  const nile=createNileR548Hooks({enabled:process.env.SYNCNODE_R548_NILE!=='0'});
  mountR548Api(app,{
   storePath:process.env.SYNCNODE_R548_STORE||path.join(dir,'r548-authorize-tasks.json'),
   origin:workflowOrigin||deviceWebAuthn?.origin||process.env.PUBLIC_ORIGIN||process.env.DEVICE_WEBAUTHN_ORIGIN||'',
   pinnedOwnerBase58:acceptanceOwner||process.env.DEVICE_APPROVAL_OWNER||process.env.R545_OWNER_BASE58||null,
   signerAddress:process.env.SYNCNODE_SIGNER_BASE58||process.env.R536_SIGNER_BASE58||null,
   broadcastEnabled:process.env.SYNCNODE_R548_BROADCAST==='1',
   fetchAccount:nile.fetchAccount,
   buildUnsignedTx:nile.buildUnsignedTx,
  });
 }
 mountPwaStatic(app);
 // Prefer explicit Error.message (e.g. DeviceApproval reject) over opaque "invalid request".
 app.use((err,req,res,next)=>res.status(err.status||400).json({error:err.message||'invalid request',code:err.code||undefined}));return app;
}
