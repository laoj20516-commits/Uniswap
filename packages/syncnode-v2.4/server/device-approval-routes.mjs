import {randomBytes,randomUUID} from 'node:crypto';
import {canonical,digest,hexAddress,onlyKeys} from '../../sync-node-tron/scripts/unified-workflow/policy.mjs';
import {createDeviceApprovalGate} from '../../sync-node-tron/scripts/unified-workflow/device-approval.mjs';

// Explicit approval channel, separate from the unchanged DEVICE_INFO execution whitelist.
export function installDeviceApprovalRoutes({app,db,save,admin,auth,now=Date.now,webauthn=null,hash,healthy=()=>{},acceptanceOwner=null}){
 db.approvals??={};
 const claiming=new Set();
 // Align with admin issue window (15 min) — otherwise InitializeOnly approvals fail verify with maxAge 5 min.
 const gate=createDeviceApprovalGate({registry:{publicKeyOf:id=>{const device=db.devices[id];return device?.deviceType==='webauthn'?null:device?.publicKey??null;}},now,maxLifetimeMs:900000});
 const sessionDevice=req=>{const token=req.get('authorization')?.match(/^Bearer ([A-Za-z0-9_-]{43})$/)?.[1];if(!token||!hash)return null;const sessionHash=hash(token);return Object.values(db.devices).find(device=>device.deviceType==='webauthn'&&device.sessionHash===sessionHash)||null;};
 const pending=id=>{const r=db.approvals[id];if(!Object.hasOwn(db.approvals,id)||!r)throw Error('Unknown device approval');return r;};
 // Every consumer already ignores rows past expiresAt; this only makes the ledger say so instead of `pending` forever.
 const expireStale=()=>{const t=now();let changed=0;for(const r of Object.values(db.approvals))if(r&&r.status==='pending'&&r.expiresAt<=t){r.status='expired';r.expiredAt=t;changed++;}return changed;};
 if(expireStale())save({event:'device_approvals_expired'});
 const exactWeb=(obj,keys)=>{if(!obj||typeof obj!=='object'||Array.isArray(obj)||Object.keys(obj).some(key=>!keys.includes(key)))throw Error('unexpected field');};
 app.post('/admin/device-approvals',admin,(req,res)=>{
  onlyKeys(req.body,['deviceId','plan','planHash','nonce','expiresAt']);const {deviceId,plan,planHash,nonce,expiresAt}=req.body;
  // R5.36 #2 real-device handoff: allow up to 15 minutes (was 5) so phone can approve InitializeOnly.
  if(!Object.hasOwn(db.devices,deviceId)||digest(plan)!==planHash||typeof plan.id!=='string'||hexAddress(plan.walletAddress)!==plan.walletAddress||!Number.isSafeInteger(plan.expiresAt)||!Number.isSafeInteger(expiresAt)||expiresAt<=now()||expiresAt>Math.min(plan.expiresAt,now()+900000)||typeof nonce!=='string'||! /^[A-Za-z0-9_-]{16,128}$/.test(nonce))throw Error('Invalid exact device approval request');
  expireStale();
  const existing=Object.values(db.approvals).find(r=>r.deviceId===deviceId&&r.nonce===nonce);
  if(existing){if(existing.planHash!==planHash||existing.expiresAt!==expiresAt||existing.status!=='pending'||existing.expiresAt<=now())throw Error('Approval nonce already used');return res.json(existing);}
  for(const [id,r]of Object.entries(db.approvals))if(r.expiresAt<now()-86400000)delete db.approvals[id];
  if(Object.keys(db.approvals).length>=1000)throw Error('Too many retained approval requests');
  const r={id:randomUUID(),deviceId,workflowId:plan.id,planHash,ownerAddress:plan.walletAddress,nonce,expiresAt,plan,status:'pending'};db.approvals[r.id]=r;save();res.json(r);
 });
 app.get('/admin/device-approvals/:id',admin,(req,res)=>{const r=pending(req.params.id);if(!Object.hasOwn(db.devices,r.deviceId))throw Error('Device unpaired');if(expireStale())save({event:'device_approvals_expired'});res.json(r);});
 app.delete('/admin/devices/:id',admin,(req,res)=>{if(!Object.hasOwn(db.devices,req.params.id))return res.status(404).json({error:'unknown device'});delete db.devices[req.params.id];for(const row of Object.values(db.approvals))if(row.deviceId===req.params.id&&row.status==='pending')row.status='revoked';save();res.json({unpaired:true});});
 app.post('/device/approval/poll',auth,(req,res)=>{const rows=Object.values(db.approvals).filter(r=>r.deviceId===req.signed.deviceId&&r.status==='pending'&&r.expiresAt>now());res.json({approval:rows[0]||null});});
 const openAcceptance=deviceId=>{
  if(typeof acceptanceOwner!=='string'||!acceptanceOwner)return null;
  const existing=Object.values(db.approvals).find(row=>row.deviceId===deviceId&&row.status==='pending'&&row.expiresAt>now());
  if(existing)return existing;
  const issued=now();
  const plan={id:'device-approval-acceptance',walletAddress:hexAddress(acceptanceOwner),expiresAt:issued+300000,purpose:'DEVICE_APPROVAL_ACCEPTANCE'};
  const nonce=randomBytes(24).toString('base64url');
  const expiresAt=issued+240000;
  if(!Object.hasOwn(db.devices,deviceId)||expiresAt<=issued||expiresAt>Math.min(plan.expiresAt,issued+300000))throw Error('Invalid exact device approval request');
  for(const [id,row] of Object.entries(db.approvals))if(row.expiresAt<issued-86400000)delete db.approvals[id];
  if(Object.keys(db.approvals).length>=1000)throw Error('Too many retained approval requests');
  const row={id:randomUUID(),deviceId,workflowId:plan.id,planHash:digest(plan),ownerAddress:plan.walletAddress,nonce,expiresAt,plan,status:'pending'};
  db.approvals[row.id]=row;save();return row;
 };
 app.post('/device/webauthn/poll',(req,res,next)=>{try{
  if(!webauthn)return res.status(404).json({error:'WebAuthn device registration is not configured'});
  const device=sessionDevice(req);if(!device)return res.status(401).json({error:'WebAuthn session required'});
  let approval=Object.values(db.approvals).find(row=>row.deviceId===device.deviceId&&row.status==='pending'&&row.expiresAt>now());
  if(!approval)approval=openAcceptance(device.deviceId);
  if(!approval)return res.json({approval:null,challenge:null});
  let challenge=Object.entries(db.webauthnChallenges).find(([,row])=>row.purpose==='approval'&&row.approvalId===approval.id&&!row.consumedAt&&row.expiresAt>now())?.[0];
  if(!challenge){
   challenge=randomBytes(32).toString('base64url');
   const binding={deviceId:device.deviceId,ownerAddress:approval.ownerAddress,workflowId:approval.workflowId,planHash:approval.planHash,nonce:approval.nonce,expiresAt:approval.expiresAt};
   db.webauthnChallenges[challenge]={purpose:'approval',approvalId:approval.id,deviceId:device.deviceId,planHash:approval.planHash,nonce:approval.nonce,expiresAt:approval.expiresAt,payloadHash:webauthn.payloadHash(binding),consumedAt:null};
   save();
  }
  res.json({approval:{id:approval.id,planHash:approval.planHash,nonce:approval.nonce,expiresAt:approval.expiresAt,ownerAddress:approval.ownerAddress,workflowId:approval.workflowId,purpose:typeof approval.plan?.purpose==='string'?approval.plan.purpose:null},challenge,rpId:webauthn.rpId,origin:webauthn.origin});
 }catch(e){next(e)}});
 app.post('/device/webauthn/approval',async(req,res,next)=>{try{
  if(!webauthn)return res.status(404).json({error:'WebAuthn device registration is not configured'});
  const device=sessionDevice(req);if(!device)return res.status(401).json({error:'WebAuthn session required'});
  exactWeb(req.body,['approvalId','webauthn']);exactWeb(req.body.webauthn,['credentialId','clientDataJSON','authenticatorData','signature','userHandle']);
  if(req.body.webauthn.credentialId!==device.credentialId)throw Error('WebAuthn credential does not match this device');
  const approval=pending(req.body.approvalId);
  if(approval.expiresAt<=now()||approval.status!=='pending'||approval.deviceId!==device.deviceId)throw Error('Device approval request mismatch or consumed');
  const client=JSON.parse(Buffer.from(req.body.webauthn.clientDataJSON,'base64url').toString('utf8'));
  const row=db.webauthnChallenges[client?.challenge];
  const binding={deviceId:device.deviceId,ownerAddress:approval.ownerAddress,workflowId:approval.workflowId,planHash:approval.planHash,nonce:approval.nonce,expiresAt:approval.expiresAt};
  if(!row||row.purpose!=='approval'||row.consumedAt||claiming.has(client.challenge)||row.expiresAt<=now()||row.approvalId!==approval.id||row.deviceId!==device.deviceId||row.payloadHash!==webauthn.payloadHash(binding))throw Object.assign(Error('WebAuthn challenge expired or consumed'),{status:400});
  claiming.add(client.challenge);
  let checked;
  try{checked=await webauthn.assertion({credential:device,...req.body.webauthn,expectedChallenge:client.challenge});}
  catch(error){if(!row.consumedAt)claiming.delete(client.challenge);throw error;}
  healthy();if(approval.expiresAt<=now()||row.expiresAt<=now()||approval.status!=='pending'||row.consumedAt||db.devices[device.deviceId]!==device){claiming.delete(client.challenge);throw Object.assign(Error('Device approval consumed or unpaired'),{status:400});}
  row.consumedAt=now();claiming.delete(client.challenge);device.signCount=checked.signCount;approval.status='approved';approval.protocol='webauthn';approval.receivedAt=row.consumedAt;
  approval.approval={protocol:'webauthn',deviceId:device.deviceId,ownerAddress:approval.ownerAddress,workflowId:approval.workflowId,planHash:approval.planHash,nonce:approval.nonce,expiresAt:approval.expiresAt,credentialId:device.credentialId,purpose:typeof approval.plan?.purpose==='string'?approval.plan.purpose:null,approvalId:approval.id,challengeConsumed:true,receivedAt:approval.receivedAt};
  save({event:'device_approval_accepted',deviceId:device.deviceId,approvalId:approval.id,planHash:approval.planHash,nonce:approval.nonce,expiresAt:approval.expiresAt});
  res.json({accepted:true,approvalId:approval.id,deviceId:device.deviceId});
 }catch(e){next(e)}});
 app.post('/device/approval/result',auth,async(req,res)=>{
  onlyKeys(req.signed,['deviceId','action','timestamp','nonce','approvalId','approval']);const r=pending(req.signed.approvalId),approval=req.signed.approval;
  if(r.status!=='pending'||r.deviceId!==req.signed.deviceId||approval?.deviceId!==r.deviceId||approval?.planHash!==r.planHash||approval?.workflowId!==r.workflowId||approval?.nonce!==r.nonce||approval?.expiresAt!==r.expiresAt)throw Error('Device approval request mismatch or consumed');
  await gate.verify(r.plan,approval);
  // Recheck after async verification: concurrent replies cannot overwrite accepted evidence.
  healthy();if(r.expiresAt<=now()||r.status!=='pending'||!Object.hasOwn(db.devices,r.deviceId))throw Error('Device approval consumed or unpaired');
  r.status='approved';r.approval=JSON.parse(canonical(approval));r.receivedAt=now();save({event:'device_approval_accepted',deviceId:r.deviceId,approvalId:r.id,planHash:r.planHash,nonce:r.nonce,expiresAt:r.expiresAt});res.json({accepted:true,approvalId:r.id});
 });
 return {openAcceptance};
}
