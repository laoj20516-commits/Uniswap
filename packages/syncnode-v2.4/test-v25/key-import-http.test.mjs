import test from 'node:test';import assert from 'node:assert/strict';import https from 'node:https';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {randomBytes,randomUUID,sign} from 'node:crypto';
import selfsigned from 'selfsigned';import {createApp} from '../server/app.mjs';import {createV25App} from '../server/v25-workflow.mjs';
import {createV24ApprovalClient} from '../server/v24-approval-client.mjs';
import {harness,A,KEY_A} from '../../sync-node-tron/test-node/helpers/unified-workflow-harness.mjs';
import {pairedDevice} from '../../sync-node-tron/test-node/helpers/paired-device.mjs';
import {fakeAcl} from '../../sync-node-tron/test-node/helpers/fake-acl.mjs';
import {createDeviceApprovalGate,createV24DeviceRegistry} from '../../sync-node-tron/scripts/unified-workflow/device-approval.mjs';
import {createUnifiedAuthorization} from '../../sync-node-tron/scripts/unified-workflow/unified-authorization.mjs';
import {createOwnerKeyVault,OWNER_KEY_VAULT_FILE} from '../../sync-node-tron/scripts/unified-workflow/owner-key-vault.mjs';
import {Trx,TronWeb,ethers} from '../../sync-node-tron/scripts/unified-workflow/tron-adapters.mjs';
import {createRequire} from 'node:module';const require=createRequire(import.meta.url);const {chromium}=require('playwright');const {expect}=require('@playwright/test');

import {withFailureDiagnostics} from './helpers/failure-diagnostics.mjs';
import {isolateWorkflowArtifacts} from './helpers/workflow-artifacts.mjs';
import {observeOwnerSession} from './helpers/owner-session-timeline.mjs';
isolateWorkflowArtifacts();

test('Owner KeyVault: HTTPS browser requires R5.35 unlock and cannot import through Passkey',{timeout:90000},withFailureDiagnostics('key-import-http-owner-keyvault',async (t,diag)=>{
 diag.phase('setup-servers-and-vault');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'key-import-http-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));const device=pairedDevice(dir),adminToken=randomBytes(32).toString('base64url');
 const cert=selfsigned.generate([{name:'commonName',value:'localhost'}],{keySize:2048,algorithm:'sha256',extensions:[{name:'subjectAltName',altNames:[{type:2,value:'localhost'}]}]});
 let serverCount=0;async function server(app){const s=https.createServer({key:cert.private,cert:cert.cert},app);await new Promise(r=>s.listen(0,'127.0.0.1',r));diag.watchServer(s,'https-'+(++serverCount));t.after(()=>new Promise(r=>{s.closeAllConnections();s.close(r);}));return s;}
 const relay=await server(createApp({dir,adminToken,pollMs:1})),relayOrigin='https://localhost:'+relay.address().port;
 const web=await server(),origin='https://localhost:'+web.address().port;
 const call=(base,method,url,body,token)=>new Promise((resolve,reject)=>{const q=https.request(new URL(url,base),{method,ca:cert.cert,headers:{origin,'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})}},r=>{let text='';r.on('data',b=>text+=b);r.on('end',()=>resolve({status:r.statusCode,body:JSON.parse(text)}));});q.on('error',reject);q.end(body?JSON.stringify(body):undefined);});
 const acl=fakeAcl(),backupFile=path.join(dir,'authorized-backup.json'),passwordFile=path.join(dir,'authorized-backup.password');
 fs.writeFileSync(backupFile,ethers.encryptKeystoreJsonSync(new ethers.Wallet('0x'+KEY_A),'test-credential',{scrypt:{N:1024,r:8,p:1}}));
 fs.writeFileSync(passwordFile,'test-credential\n');acl.restrict(backupFile);acl.restrict(passwordFile);
 let h,vault;const deviceGate=createDeviceApprovalGate({registry:createV24DeviceRegistry({stateFile:device.stateFile}),deviceOwners:{[device.deviceId]:[A]},requireBinding:true,now:()=>h.clock.now});h=harness({deviceGate,keyCustody:()=>vault&&vault.status().configured===false?vault.acquisitionStatus():null});t.after(()=>h.store.close());
 const vaultDir=path.join(dir,'owner-key-vault'),vaultFile=path.join(vaultDir,OWNER_KEY_VAULT_FILE);
 vault=createOwnerKeyVault({keySource:{type:'authorized-v3-backup',file:backupFile,passwordFile},dir:vaultDir,serverKey:randomBytes(32),rpId:'localhost',origin,counterStore:h.store.counterStore,acl,repoRoot:null});
 const unified=createUnifiedAuthorization({store:h.store,engine:h.engine,services:h.services,vault,deviceGate,origin});
 const bridge=createV24ApprovalClient({origin:relayOrigin,ca:cert.cert,adminToken});
 web.on('request',createV25App({engine:h.engine,services:h.services,origin,ownerVault:vault,unified,approvalRelay:bridge,deviceOwners:{[device.deviceId]:[A]},deviceRegistry:createV24DeviceRegistry({stateFile:device.stateFile}),broadcastEnabled:true,signerReady:true,deviceApprovalRequired:true}));

 const status=(await call(origin,'GET','/api/status')).body.ownerVault;
 assert.equal(status.configured,false);assert.equal(status.keyImport,true);assert.equal(status.owner,null);
 assert.equal(status.keyAcquisition.supported,true);assert.equal(status.keyAcquisition.kdf,'scrypt');assert.equal(status.keyAcquisition.credentialConfigured,true);assert.equal(status.keyAcquisition.fileName,'authorized-backup.json');
 assert.equal((await call(origin,'POST','/api/owner-vault/session/options',{})).status,404,'an empty KeyVault cannot log in by passkey');
 const challenge=(await call(origin,'POST','/api/session/challenge',{owner:A})).body;
 const token=(await call(origin,'POST','/api/session',{id:challenge.id,signatures:[await Trx.signMessageV2(challenge.message,KEY_A)]})).body.token;
 const view=(await call(origin,'POST','/api/workflows',h.request,token)).body;

 diag.phase('browser-launch');
 const browser=await chromium.launch({headless:true,channel:process.platform==='win32'?'chrome':undefined});t.after(()=>browser.close());diag.watchBrowser(browser);
 const context=await browser.newContext({ignoreHTTPSErrors:true});const page=await context.newPage(),browserErrors=[],keyBearingRequests=[];diag.watchPage(page,'page');
 page.on('pageerror',e=>browserErrors.push(e.message));page.on('request',r=>{if((r.postData()||'').includes(KEY_A))keyBearingRequests.push(new URL(r.url()).pathname);});
 await page.exposeFunction('fixtureSignMessage',text=>Trx.signMessageV2(text,KEY_A));
 await page.addInitScript(({owner})=>{
  window.tronLink={request:async()=>({code:200})};
  window.tronWeb={ready:true,defaultAddress:{base58:owner},trx:{getBlock:async()=>({blockID:'0000000000000000d698d4192c56cb6be724a558448e2684802de4d6cd8690dc'}),signMessageV2:text=>window.fixtureSignMessage(text),sign:async()=>{throw Error('Unexpected transaction signature');}}};
 },{owner:TronWeb.address.fromHex(A)});

 diag.phase('initial-goto');diag.navStart('initial-goto');
 await page.goto(origin+'/workflow/');diag.phase('unlock-and-dual-approval');await expect(page.locator('#vault-login')).toBeHidden();await expect(page.locator('#key-vault-revoke')).toBeHidden();
 await observeOwnerSession(page,()=>expect(page.locator('#wallet')).toContainText('已验证会话'));
 await page.locator('#workflow').fill(view.id);await page.locator('#read').click();await expect(page.locator('#status')).toHaveText('AWAITING_OWNER_APPROVAL');
 await expect(page.locator('#key-custody')).toContainText('AUTHORIZED_V3_BACKUP');await expect(page.locator('#key-custody')).toContainText('解密凭据已入库');
 await page.locator('#reviewed').check();await page.locator('#device-id').fill(device.deviceId);
 const received=page.waitForResponse(r=>r.url().endsWith('/unified/options')&&r.request().method()==='POST');await page.locator('#dual-request').click();const o=await (await received).json();
 assert.equal(o.keyImport,true);await expect(page.locator('#key-import')).toBeHidden();

 const signed=payload=>{const data=Buffer.from(JSON.stringify(payload));return {deviceId:device.deviceId,payload:data.toString('base64'),signature:sign('sha256',data,device.privateKey).toString('base64')};};
 const envelopeFor=action=>({deviceId:device.deviceId,action,timestamp:Date.now(),nonce:randomUUID()});
 assert.equal((await call(relayOrigin,'POST','/device/approval/poll',signed(envelopeFor('/device/approval/poll')))).body.approval.planHash,view.planHash);
 const deviceApproval=device.approve(view,{workflowId:view.id,nonce:o.context.nonce,expiresAt:o.context.expiresAt});
 assert.equal((await call(relayOrigin,'POST','/device/approval/result',signed({...envelopeFor('/device/approval/result'),approvalId:o.deviceRequestId,approval:deviceApproval}))).status,200);

 await page.locator('#dual-confirm').click();
 await expect(page.locator('#status')).toHaveText('请先用 V3 Keystore 密码解锁（15 分钟会话）');
 const legacy=await call(origin,'POST','/api/unified/'+o.context.id+'/passkey/register',{response:{}},token);
 assert.equal(legacy.status,404);assert.equal(legacy.body.code,'PASSKEY_DEPRECATED');
 assert.equal(fs.existsSync(vaultFile),false);assert.equal(h.sent.length,0);
 assert.deepEqual(keyBearingRequests,[]);assert.deepEqual(browserErrors,[]);
}));
