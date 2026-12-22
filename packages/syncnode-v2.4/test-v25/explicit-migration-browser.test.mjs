import test from 'node:test';import assert from 'node:assert/strict';import https from 'node:https';
import fs from 'node:fs';
import os from 'node:os';
import {spawnSync} from 'node:child_process';
import path from 'node:path';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import selfsigned from 'selfsigned';
import {createV25App} from '../server/v25-workflow.mjs';
import {createAccountKeyVaults} from '../server/account-key-vaults.mjs';
import {harness,A,B,KEY_A} from '../../sync-node-tron/test-node/helpers/unified-workflow-harness.mjs';
import {pairedDevice} from '../../sync-node-tron/test-node/helpers/paired-device.mjs';
import {fakeAcl} from '../../sync-node-tron/test-node/helpers/fake-acl.mjs';
import {createOwnerKeyVault,OWNER_KEY_VAULT_FILE,AUTH_MODE_PASSWORD_V1} from '../../sync-node-tron/scripts/unified-workflow/owner-key-vault.mjs';
import {createOwnerMigration} from '../../sync-node-tron/scripts/unified-workflow/owner-migration.mjs';
import {authorizedBackupSource} from '../../sync-node-tron/scripts/unified-workflow/owner-backup-source.mjs';
import {createDeviceApprovalGate,createV24DeviceRegistry} from '../../sync-node-tron/scripts/unified-workflow/device-approval.mjs';
import {createUnifiedAuthorization} from '../../sync-node-tron/scripts/unified-workflow/unified-authorization.mjs';
import {Trx,TronWeb,ethers} from '../../sync-node-tron/scripts/unified-workflow/tron-adapters.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');const {expect}=createRequire(import.meta.url)('@playwright/test');

import {isolateWorkflowArtifacts} from './helpers/workflow-artifacts.mjs';
import {observeOwnerSession} from './helpers/owner-session-timeline.mjs';
import {withFailureDiagnostics} from './helpers/failure-diagnostics.mjs';
isolateWorkflowArtifacts();

test('HTTPS browser R5.35: dual-file deposit, DeviceApproval InitializeOnly, V3 password unlock, then exact Owner plan',{timeout:90000},withFailureDiagnostics('explicit-migration-browser',async (t,ud)=>{
 // Unified failure diagnostics (P5 Batch05). The older inline diagnostics below are kept unchanged for comparability with the
 // earlier evidence; both are failure-only. TODO(follow-up): drop the inline copy once the unified output has been used in anger.
 ud.phase('setup-server-and-vault');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'explicit-migration-browser-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const cert=selfsigned.generate([{name:'commonName',value:'localhost'}],{keySize:2048,algorithm:'sha256'}),server=https.createServer({key:cert.private,cert:cert.cert});
 ud.watchServer(server,'https');
 await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>{server.closeAllConnections();server.close(r);}));const origin='https://localhost:'+server.address().port;
 // Observation only (P5 B03-03): server-side TLS/request timeline + event-loop lag, printed only if the first navigation fails.
 const diag=[],diagStart=Date.now();let lagMax=0,lagLast=Date.now();const note=e=>diag.push({ms:Date.now()-diagStart,...e});
 server.on('secureConnection',()=>note({ev:'tls-secure'}));server.on('tlsClientError',e=>note({ev:'tls-client-error',msg:String(e.message).slice(0,80)}));
 server.prependListener('request',(rq,rs)=>{note({ev:'req',url:rq.url});rs.on('finish',()=>note({ev:'res-finish',url:rq.url,status:rs.statusCode}));rs.on('close',()=>note({ev:'res-close',url:rq.url}));});
 // MON06 clock-jump sampling: wall clock (Date.now) vs monotonic (performance.now); a drift > 1 s means a clock step or host suspend/resume.
 let clockDriftMax=0;const clockBase={wall:Date.now(),mono:performance.now()};
 const lagTimer=setInterval(()=>{const n=Date.now(),l=n-lagLast-50;if(l>lagMax)lagMax=l;if(l>500)note({ev:'loop-lag',ms:l});lagLast=n;
  const drift=(n-clockBase.wall)-(performance.now()-clockBase.mono);if(Math.abs(drift)>Math.abs(clockDriftMax))clockDriftMax=Math.round(drift);if(Math.abs(drift)>1000){note({ev:'clock-jump',driftMs:Math.round(drift)});clockBase.wall=n;clockBase.mono=performance.now();}},50);t.after(()=>clearInterval(lagTimer));
 const device=pairedDevice(dir);let h,vault;const deviceGate=createDeviceApprovalGate({registry:createV24DeviceRegistry({stateFile:device.stateFile}),deviceOwners:{[device.deviceId]:[A]},requireBinding:true,now:()=>h.clock.now});
 const acl=fakeAcl(),password=randomBytes(24).toString('base64url');
 const backup=ethers.encryptKeystoreJsonSync(new ethers.Wallet('0x'+KEY_A),password,{scrypt:{N:16384,r:8,p:1}});
 const backupFile=path.join(dir,'authorized-backup.json'),passwordFile=path.join(dir,'authorized-backup.password');
 fs.writeFileSync(backupFile,backup);fs.writeFileSync(passwordFile,password+'\n');acl.restrict(backupFile);acl.restrict(passwordFile);
 const backupSource=authorizedBackupSource({file:backupFile,passwordFile});
 h=harness({deviceGate,allowBroadcast:false,keyCustody:()=>vault&&vault.status().configured===false?vault.acquisitionStatus():null});t.after(()=>h.store.close());
 const vaultDir=path.join(dir,'vault');
 vault=createOwnerKeyVault({explicitMigration:true,dir:vaultDir,serverKey:randomBytes(32),rpId:'localhost',origin,counterStore:h.store.counterStore,acl,repoRoot:null,keySource:backupSource});
 const migration=createOwnerMigration({vault,engine:h.engine,services:h.services,store:h.store,deviceGate,origin,backupSource,acl,repoRoot:null});
 const unified=createUnifiedAuthorization({vault,engine:h.engine,services:h.services,store:h.store,deviceGate,origin});
 const relayRows=new Map();const approvalRelay={async request(body){const id=randomUUID();relayRows.set(id,{...body,id,workflowId:body.plan.id,status:'pending'});return {id};},async read(id){return relayRows.get(id);}};
 const approveLatest=()=>{const r=[...relayRows.values()].at(-1);assert.ok(r);r.approval=device.approve({plan:r.plan,planHash:r.planHash},{workflowId:r.workflowId,nonce:r.nonce,expiresAt:r.expiresAt});r.status='approved';};
 const accountVaults=createAccountKeyVaults({root:path.join(dir,'account-vaults'),serverKey:randomBytes(32),origin,rpId:'localhost',acl,repoRoot:null,legacy:{vault,migration}});
 server.on('request',createV25App({engine:h.engine,services:h.services,origin,ownerVault:vault,accountVaults,unified,approvalRelay,migration,deviceRegistry:createV24DeviceRegistry({stateFile:device.stateFile}),deviceOwners:{[device.deviceId]:[A]},signerReady:true,deviceApprovalRequired:true}));
 ud.phase('browser-launch');
 const browser=await chromium.launch({headless:true,channel:process.platform==='win32'?'chrome':undefined});t.after(()=>browser.close());ud.watchBrowser(browser);const context=await browser.newContext({ignoreHTTPSErrors:true}),page=await context.newPage();ud.watchPage(page,'page');
 const errors=[],leaks=[];
 page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{
  const data=r.postData()??'',path=new URL(r.url()).pathname;
  if(path==='/api/owner-vault/password/unlock'){
   // Password may appear here once; reject any body that also carries key material.
   if(data.includes(KEY_A)||data.includes('"crypto"')||data.includes('"Ciphertext"')||data.includes('"ciphertext"'))leaks.push(path);
   return;
  }
  if(data.includes(password)||data.includes(KEY_A)||data.includes(backup))leaks.push(path);
 });
 await page.exposeFunction('fixtureWallet',text=>Trx.signMessageV2(text,KEY_A));
 await page.addInitScript(({owner})=>{
  window.tronLink={request:async()=>({code:200})};window.tronWeb={ready:true,defaultAddress:{base58:owner},trx:{getBlock:async()=>({blockID:'0000000000000000d698d4192c56cb6be724a558448e2684802de4d6cd8690dc'}),signMessageV2:text=>window.fixtureWallet(text)}};
 },{owner:TronWeb.address.fromHex(A)});
 // A rare net::ERR_ABORTED on this first navigation has been seen once under full-suite load; log the navigation if it recurs.
 const navigation=[],navStart=Date.now();
 page.on('requestfailed',r=>navigation.push({ms:Date.now()-navStart,failed:new URL(r.url()).pathname,why:r.failure()?.errorText,nav:r.isNavigationRequest()}));
 page.on('framenavigated',f=>{if(f===page.mainFrame())navigation.push({ms:Date.now()-navStart,navigated:f.url()});});
 page.on('response',r=>{if(r.request().isNavigationRequest())navigation.push({ms:Date.now()-navStart,navResponse:r.status(),url:r.url()});});
 // MON07 browser lifecycle (observation only; listeners do not alter test behaviour).
 browser.on('disconnected',()=>note({ev:'browser-disconnected'}));context.on('close',()=>note({ev:'context-close'}));page.on('close',()=>note({ev:'page-close'}));page.on('crash',()=>note({ev:'page-crash'}));
 ud.phase('initial-goto');ud.navStart('initial-goto');
 try{await page.goto(origin+'/workflow/');ud.phase('owner-session-and-migration');}catch(e){
  // Event-triggered diagnostics (B03-03 / MON01-MON10): printed ONLY on failure. Sanitized: no passwords, keys, tokens or request bodies.
  let procs;try{const o=spawnSync(process.platform==='win32'?'tasklist':'ps',process.platform==='win32'?['/fo','csv','/nh']:['-A','-o','comm='],{encoding:'utf8',timeout:5000}).stdout||'';procs={node:(o.match(/\bnode(\.exe)?\b/gi)||[]).length,chrome:(o.match(/\b(chrome|chromium)(\.exe)?\b/gi)||[]).length};}catch{procs='unavailable';}
  console.log('Workflow navigation',JSON.stringify(navigation));
  console.log('Workflow navigation server timeline',JSON.stringify({at:new Date().toISOString(),lagMaxMs:lagMax,clockDriftMaxMs:clockDriftMax,freeMB:Math.round(os.freemem()/1048576),totalMB:Math.round(os.totalmem()/1048576),cpus:os.cpus().length,loadavg:os.loadavg(),hostUptimeS:Math.round(os.uptime()),processCounts:procs,nodeVersion:process.version,server:diag}));
  console.log('Workflow navigation error',String(e&&e.stack||e).slice(0,2000));
  throw e;}
 await observeOwnerSession(page,()=>expect(page.locator('#wallet')).toContainText('已验证'));
 // Standalone InitializeOnly: no prepareActivation / recipient / reviewed before migration.
 await expect(page.locator('#migration-backup')).toContainText(createHash('sha256').update(backup).digest('hex'));
 await expect(page.locator('#device-id')).toHaveValue(device.deviceId);
 assert.equal(relayRows.size,0,'opening migration must not upload or create approval yet');await page.locator('#migration-begin').click();await expect(page.locator('#migration-summary')).toContainText('INITIALIZE_ONLY_NO_TRANSACTION');
 await expect(page.locator('#dual-status')).toContainText(/InitializeOnly.*(手机|DeviceApproval)/);
 // The commit runs a fresh single-use worker process (key isolation); its start-up follows host CPU load and is bounded
 // by the product's own worker limit, so wait for the commit itself instead of a wall-clock budget below that limit.
 const commitResponse=page.waitForResponse(r=>r.request().method()==='POST'&&/^\/api\/owner-migration\/[^/]+\/commit$/.test(new URL(r.url()).pathname),{timeout:0});
 await page.locator('#key-consent').check();approveLatest();
 // No second submit click: explicit consent + separate phone approval continue automatically.
 const commit=await commitResponse;assert.equal(commit.status(),200,await commit.text());
 await expect(page.locator('#dual-status')).toContainText('KeyVault 初始化完成');assert.equal(h.sent.length,0);assert.equal(vault.status().configured,true);assert.equal(vault.status().authMode,AUTH_MODE_PASSWORD_V1);
 assert.ok(!fs.readFileSync(path.join(vaultDir,OWNER_KEY_VAULT_FILE),'utf8').includes(KEY_A));
 // Explicit V3 password unlock (no Passkey)
 await page.locator('#vault-password').fill(password);await page.locator('#vault-unlock').click();
 await expect(page.locator('#unlock-status')).toContainText('已解锁');
 // Full permission plan only AFTER vault READY.
 await page.locator('#recipient').fill(TronWeb.address.fromHex(B));await page.locator('#prepare').click();await expect(page.locator('#status')).toHaveText('AWAITING_OWNER_APPROVAL');
 await page.locator('#reviewed').check();await expect(page.locator('#dual-status')).toContainText('配对手机');approveLatest();await page.locator('#dual-confirm').click();await expect(page.locator('#dual-status')).toContainText('READY_FOR_BROADCAST');
 await page.goto(origin+'/workflow/account-vault.html');await page.locator('#connect').click();
 await expect(page.locator('#status')).toContainText('已验证当前 Owner');
 await expect(page.locator('#report')).toContainText('"configured": true');
 await page.locator('#lock').click();await expect(page.locator('#status')).toContainText('本账户已锁定');
 assert.equal(vault.unlockStatus(A).unlocked,false);
 assert.equal(h.sent.length,0);assert.deepEqual(leaks,[]);assert.deepEqual(errors,[]);
}));
