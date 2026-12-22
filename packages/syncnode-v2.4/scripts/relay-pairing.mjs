// Local operator tool for real-phone pairing with the running V2.4 relay (loopback admin API, TLS pinned to certs/cert.pem).
//   node scripts/relay-pairing.mjs code      (no-expiry, single-use; prints the code)
//   node scripts/relay-pairing.mjs qr        (no-expiry, single-use; writes a private QR payload and does not print the code)
//   node scripts/relay-pairing.mjs revoke    (voids every unused code)
//   node scripts/relay-pairing.mjs verify --platform ios --evidence-dir <absolute dir outside repo> [--since-minutes 15] [--app-sha256 <hex>] [--build <ref>]
// The admin token is read from ADMIN_TOKEN or ADMIN_TOKEN_FILE (SyncNode data-home v24/secrets, else legacy SyncNodeV24) and never printed.
import fs from 'node:fs';import https from 'node:https';import path from 'node:path';import {createHash,createPublicKey} from 'node:crypto';
import {parseArgs} from 'node:util';import {fileURLToPath} from 'node:url';
import {writePrivateFileExclusive} from '../../sync-node-tron/scripts/local-wallet-setup-vault.mjs';
import {assertPairDepositOrigins,chooseReusablePairing,pairingQrText} from './pairing-qr.mjs';
import {showPairingQr,watchPairingQr,writePairingQrImage} from './pairing-qr-display.mjs';
import {defaultAcl} from '../../sync-node-tron/scripts/local-wallet-keyfile.mjs';
import {dataPaths} from '../data-home/resolve.mjs';

const pkg=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),repoRoot=path.resolve(pkg,'../..');
const homePaths=dataPaths();
const {values,positionals}=parseArgs({allowPositionals:true,strict:true,options:{platform:{type:'string'},'evidence-dir':{type:'string'},'since-minutes':{type:'string'},'app-sha256':{type:'string'},build:{type:'string'},relay:{type:'string'},'public-origin':{type:'string'},'workflow-origin':{type:'string'}}});
const relay=new URL(values.relay||'https://127.0.0.1:8443');
if(relay.protocol!=='https:'||!['127.0.0.1','localhost'].includes(relay.hostname))throw Error('The admin API is only used over loopback');
// Public Funnel :8443 path-routes /enroll|/device → V2.4 and /api|/workflow → V2.5 :8785.
// Default workflowOrigin to the same public origin so Deposit reaches V2.5 via Funnel /api.
const publicOrigin=values['public-origin']||'https://syncnode.tail99c1b6.ts.net:8443';
const workflowOrigin=values['workflow-origin']||publicOrigin;
assertPairDepositOrigins(publicOrigin,workflowOrigin);
const ca=fs.readFileSync(path.join(pkg,'certs/cert.pem'));
const tokenFile=process.env.ADMIN_TOKEN_FILE||homePaths.adminTokenFile;
const adminToken=(process.env.ADMIN_TOKEN||fs.readFileSync(tokenFile,'utf8')).trim();
if(adminToken.length<32)throw Error('Relay admin token unavailable');

const call=(method,route,body)=>new Promise((resolve,reject)=>{
 const q=https.request({host:relay.hostname,port:relay.port||443,path:route,method,ca,headers:{authorization:'Bearer '+adminToken,'content-type':'application/json'}},r=>{
  let text='';r.on('data',b=>text+=b);r.on('end',()=>{let json=null;try{json=JSON.parse(text);}catch{}r.statusCode===200&&json?resolve(json):reject(Error(`Relay ${method} ${route}: HTTP ${r.statusCode} ${json?.error||''}`.trim()));});
 });q.on('error',reject);q.end(body?JSON.stringify(body):undefined);
});

// deviceId must be sha256 of a P-256 SubjectPublicKeyInfo, exactly as the relay and the V2.5 DeviceApproval gate derive it.
export function pairedDeviceRecord(device){
 const der=Buffer.from(String(device?.publicKey||''),'base64');let key;
 try{key=createPublicKey({key:der,format:'der',type:'spki'});}catch{throw Error('Paired public key is not SPKI DER');}
 if(key.asymmetricKeyType!=='ec'||key.asymmetricKeyDetails.namedCurve!=='prime256v1')throw Error('Paired key is not P-256');
 const id=createHash('sha256').update(der).digest('hex');
 if(id!==device.deviceId)throw Error('deviceId is not sha256(SPKI)');
 return {deviceId:id,publicKey:device.publicKey,curve:'P-256',registeredAt:device.registeredAt,lastSeen:device.lastSeen??null};
}

const command=positionals[0];
if(command==='code'){
 const {code,expires}=await call('POST','/admin/pairings',{noExpiry:true});
 if(expires!==null)throw Error('Relay did not issue a no-expiry code; restart it with the current server code');
 console.log(`一次性配对码（不过期，用一次即作废；未用的码可用 revoke 作废）：\n${code}\n手机 App 中继地址：${publicOrigin}`);
}else if(command==='qr'){
 const secrets=homePaths.v24Secrets;
 const statePath=process.env.DATA_DIR?path.join(process.env.DATA_DIR,'state.json'):homePaths.v24StateFile;
 const pairings=JSON.parse(fs.readFileSync(statePath,'utf8').replace(/^\uFEFF/,'')).pairings??{};
 const stored=fs.existsSync(secrets)?fs.readdirSync(secrets).filter(name=>/^pairing-qr-.*\.json$/.test(name)).flatMap(name=>{
  const jsonPath=path.join(secrets,name);let payload;try{payload=JSON.parse(fs.readFileSync(jsonPath,'utf8'));}catch{return [];}
  if(payload?.origin!==publicOrigin||!/^[A-Za-z0-9_-]{43}$/.test(payload.code))return [];
  return [{codeHash:createHash('sha256').update(payload.code).digest('hex'),mtime:fs.statSync(jsonPath).mtimeMs,jsonPath,pngPath:jsonPath.replace(/\.json$/,'.png')}];
 }):[];
 const reusable=chooseReusablePairing(stored,pairings,Date.now());
 const acl=defaultAcl();
 let jsonPath,image,created=false;
 if(reusable){
  // Always re-encode payload so workflowOrigin tracks current V2.5 deposit origin (not a stale V2.4-only QR).
  const prior=JSON.parse(fs.readFileSync(reusable.jsonPath,'utf8'));
  const payload=pairingQrText(publicOrigin,prior.code,workflowOrigin);
  fs.writeFileSync(reusable.jsonPath,payload+'\n');
  acl.restrict(reusable.jsonPath);
  jsonPath=reusable.jsonPath;
  image=await writePairingQrImage({dir:secrets,fileName:path.basename(reusable.pngPath),text:payload,acl});
 }else{
  const {code,expires}=await call('POST','/admin/pairings',{noExpiry:true});
  if(expires!==null)throw Error('Relay did not issue a no-expiry code; restart it with the current server code');
  const payload=pairingQrText(publicOrigin,code,workflowOrigin);
  const fileName=`pairing-qr-${new Date().toISOString().replace(/[:.]/g,'-')}.json`;
  jsonPath=writePrivateFileExclusive({dir:secrets,fileName,text:payload+'\n',acl,repoRoot}).file;
  image=await writePairingQrImage({dir:secrets,fileName:fileName.replace(/\.json$/,'.png'),text:payload,acl});
  created=true;
 }
 const statusPath=path.join(secrets,'pairing-window-status.json');
 fs.writeFileSync(statusPath,`${JSON.stringify({valid:true})}\n`);
 await new Promise((resolve,reject)=>{
  const png=fs.readFileSync(image);
  const q=https.request({host:relay.hostname,port:relay.port||443,path:'/admin/pairing-image',method:'POST',ca,headers:{authorization:'Bearer '+adminToken,'content-type':'image/png','content-length':png.length}},r=>{
   let text='';r.on('data',b=>text+=b);r.on('end',()=>{let json=null;try{json=JSON.parse(text);}catch{}r.statusCode===200&&json?.published===true?resolve():reject(Error(`Relay POST /admin/pairing-image: HTTP ${r.statusCode}`));});
  });q.on('error',reject);q.end(png);
 });
 showPairingQr(image,statusPath);
 watchPairingQr({jsonPath,statusPath,statePath});
 console.log(`${created?'已生成新的一次性配对二维码':'沿用尚未使用的一次性配对二维码'}，已在本机显示（凭证不在此输出中）：\n${jsonPath}\n${image}\nV2.4 relay origin: ${publicOrigin}\nV2.5 deposit workflowOrigin: ${workflowOrigin}\n新用户：手机用 Safari 打开 ${publicOrigin}/pwa/（可添加到主屏幕），完成「欢迎」后再扫此码；Zero IPA，不要求 Sideloadly/TestFlight（见 docs/NEW-USER-FIRST-RUN.zh-CN.md）`);
}else if(command==='revoke'){
 const {revoked}=await call('DELETE','/admin/pairings');
 console.log(`已作废未使用的配对码：${revoked} 个（已配对的设备不受影响）`);
}else if(command==='verify'){
 if(!['ios','android'].includes(values.platform))throw Error('--platform ios|android is required');
 const evidenceDir=values['evidence-dir'];if(typeof evidenceDir!=='string'||!path.isAbsolute(evidenceDir))throw Error('--evidence-dir must be an absolute path outside the repository');
 const since=Date.now()-Number(values['since-minutes']||15)*60000;
 const state=await call('GET','/admin/state');
 const fresh=Object.values(state.devices||{}).filter(d=>Number(d.registeredAt)>=since);
 if(fresh.length!==1)throw Error(`Expected exactly one device paired in the window, found ${fresh.length}`);
 const device=pairedDeviceRecord(fresh[0]);
 if(values['app-sha256']&&!/^[0-9a-f]{64}$/.test(values['app-sha256']))throw Error('--app-sha256 must be 64 lowercase hex');
 const evidence={kind:'V24_RELAY_PAIRING',platform:values.platform,checkedAt:new Date().toISOString(),relayPublicOrigin:publicOrigin,
  device:{...device,registeredAtIso:new Date(device.registeredAt).toISOString()},app:{sha256:values['app-sha256']||null,build:values.build||null},
  pairedDevicesOnRelay:Object.keys(state.devices||{}).length};
 const fileName=`pairing-${values.platform}-${evidence.checkedAt.replace(/[:.]/g,'-')}-${device.deviceId.slice(0,8)}.json`;
 writePrivateFileExclusive({dir:evidenceDir,fileName,text:JSON.stringify(evidence,null,2)+'\n',acl:defaultAcl(),repoRoot});
 console.log(`已配对设备 ${device.deviceId}（P-256，${evidence.device.registeredAtIso}）\n证据：${path.join(evidenceDir,fileName)}`);
}else throw Error('Usage: relay-pairing.mjs code | qr | revoke | verify --platform ios|android --evidence-dir <dir>');
