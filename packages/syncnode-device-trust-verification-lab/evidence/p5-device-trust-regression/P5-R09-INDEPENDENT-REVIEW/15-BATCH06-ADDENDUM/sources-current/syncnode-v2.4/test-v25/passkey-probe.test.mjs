import test from 'node:test';import assert from 'node:assert/strict';import http from 'node:http';
import {createHash,randomBytes} from 'node:crypto';
import {createProbeApp} from '../server/passkey-probe-app.mjs';
import {classifyBrowser,createPasskeyProbe} from '../../sync-node-tron/scripts/unified-workflow/passkey-probe.mjs';
import {p256Passkey} from '../../sync-node-tron/test-node/helpers/p256-passkey.mjs';
import {A,B,KEY_A} from '../../sync-node-tron/test-node/helpers/unified-workflow-harness.mjs';
import {Trx,TronWeb} from '../../sync-node-tron/scripts/unified-workflow/tron-adapters.mjs';
import {withFailureDiagnostics} from './helpers/failure-diagnostics.mjs';
import {createRequire} from 'node:module';const require=createRequire(import.meta.url);const {chromium}=require('playwright');const {expect}=require('@playwright/test');

const origin='https://localhost:8785';
const env={userAgent:'test',secureContext:true,publicKeyCredential:true,platformAuthenticator:true};
const digestOf=bytes=>({length:bytes.length,digest:createHash('sha256').update(bytes).digest('hex')});
// The phone strips PRF bytes and sends only their length and SHA-256.
function strip(passkey,options,opts={}){
 const a=passkey.assert(options,opts),first=a.clientExtensionResults.prf?.results?.first;
 return {response:{...a,clientExtensionResults:{}},prf:first?digestOf(Buffer.from(first,'base64url')):{length:0}};
}
const probeOf=(extra={})=>createPasskeyProbe({rpId:'localhost',origin,verifyMessage:(m,s)=>Trx.verifyMessageV2(m,s),expectedOwner:A,...extra});

test('should report a compatible phone only when registration, UV, ES256, PRF and repeated PRF all verify server-side',async()=>{
 const probe=probeOf(),passkey=p256Passkey();
 const {id,options,walletMessage}=await probe.start(env);
 assert.ok(options.extensions.prf.eval.first);assert.equal(options.authenticatorSelection.userVerification,'required');
 const reg=await probe.register(id,{response:passkey.register(options)});
 assert.equal(reg.report.registration.verified,true);assert.equal(reg.report.registration.alg,-7);assert.equal(reg.report.registration.prfEnabled,true);
 assert.deepEqual({origin:reg.report.registration.origin,rpId:reg.report.registration.rpId,credentialId:reg.report.registration.credentialId},{origin,rpId:'localhost',credentialId:passkey.credentialId});
 const sent=[];
 for(let i=0;i<2;i++){const s=strip(passkey,i?reg.next:reg.options);sent.push(s.prf.digest);const out=await probe.assert(id,s);reg.next=out.options;}
 const beforeWallet=probe.report(id);
 assert.equal(beforeWallet.conclusion.walletSignature,null,'not tested is not a failure');assert.equal(beforeWallet.verdict.passkeyPrfReady,true);assert.equal(beforeWallet.verdict.singlePageReady,false);
 const out=await probe.wallet(id,{signature:await Trx.signMessageV2(walletMessage,KEY_A)});
 assert.deepEqual(out.report.conclusion,{webauthnRegistration:true,userVerification:true,es256:true,prfEnabled:true,prfSameCredentialAndInput:true,prf32Stable:true,originAndRpId:true,walletSignature:true,walletIsA:true});
 assert.deepEqual(out.report.verdict,{passkeyPrfReady:true,walletReady:true,singlePageReady:true});
 for(const a of out.report.assertions)assert.deepEqual([a.credentialId,a.origin,a.rpId,a.prfInputId],[passkey.credentialId,origin,'localhost',out.report.prf.inputId]);
 assert.equal(out.report.wallet.address,TronWeb.address.fromHex(A));assert.equal(out.report.expectedOwner,TronWeb.address.fromHex(A));
 const text=JSON.stringify(out.report);assert.doesNotMatch(text,/"first"|privateKey/);
 for(const d of sent)assert.equal(text.includes(d),false,'PRF digests stay out of reports');
});

test('should mark each failing capability instead of passing it',async t=>{
 await t.test('PRF differs between assertions',async()=>{
  const probe=probeOf(),passkey=p256Passkey(),{id,options}=await probe.start(env);const reg=await probe.register(id,{response:passkey.register(options)});
  const one=await probe.assert(id,strip(passkey,reg.options));
  const two=await probe.assert(id,strip(passkey,one.options,{prfOutput:new Uint8Array(32).fill(7)}));
  assert.equal(two.report.prf.stableAcrossAssertions,false);assert.equal(two.report.conclusion.prf32Stable,false);assert.equal(two.report.verdict.passkeyPrfReady,false);
 });
 await t.test('second PRF from another passkey, even with the same input',async()=>{
  const probe=probeOf(),passkey=p256Passkey(),other=p256Passkey(),{id,options}=await probe.start(env);const reg=await probe.register(id,{response:passkey.register(options)});
  const one=await probe.assert(id,strip(passkey,reg.options));
  const two=await probe.assert(id,strip(other,one.options,{id:passkey.credentialId}));
  assert.equal(two.report.assertions[1].verified,false);assert.equal(two.report.assertions[1].credentialId,null);
  assert.deepEqual([two.report.conclusion.prfSameCredentialAndInput,two.report.conclusion.prf32Stable,two.report.verdict.passkeyPrfReady],[false,false,false]);
 });
 await t.test('no PRF and no UV',async()=>{
  const probe=probeOf(),passkey=p256Passkey(),{id,options}=await probe.start(env);
  const reg=await probe.register(id,{response:passkey.register(options,{prfEnabled:false,userVerified:false})});
  const a=await probe.assert(id,strip(passkey,reg.options,{withPrf:false,userVerified:false}));
  const b=await probe.assert(id,strip(passkey,a.options,{withPrf:false,userVerified:false}));
  assert.deepEqual([b.report.conclusion.prfEnabled,b.report.conclusion.userVerification,b.report.conclusion.prf32Stable,b.report.verdict.passkeyPrfReady],[false,false,false,false]);
 });
 await t.test('registration from another origin',async()=>{
  const probe=probeOf(),passkey=p256Passkey(),{id,options}=await probe.start(env);
  const reg=await probe.register(id,{response:passkey.register(options,{atOrigin:'https://evil.example'})});
  assert.equal(reg.report.registration.verified,false);assert.equal(reg.report.conclusion.webauthnRegistration,false);assert.equal(reg.options,undefined);
 });
 await t.test('forged assertion and wallet signature from another account',async()=>{
  const probe=probeOf(),passkey=p256Passkey(),{id,options,walletMessage}=await probe.start(env);const reg=await probe.register(id,{response:passkey.register(options)});
  const out=await probe.assert(id,strip(passkey,reg.options,{key:p256Passkey().privateKey}));assert.equal(out.report.assertions[0].verified,false);
  const w=await probe.wallet(id,{signature:await Trx.signMessageV2(walletMessage,'33'.repeat(32))});
  assert.equal(w.report.wallet.verified,true);assert.equal(w.report.wallet.address,TronWeb.address.fromHex(B));assert.equal(w.report.conclusion.walletIsA,false);assert.equal(w.report.verdict.walletReady,false);
 });
});

test('should refuse raw PRF output, replayed challenges, bad digests and unknown runs',async()=>{
 const probe=probeOf(),passkey=p256Passkey(),{id,options}=await probe.start(env);
 await assert.rejects(()=>probe.assert(id,{response:{},prf:{length:0}}),e=>e.code==='PROBE_STAGE');
 const reg=await probe.register(id,{response:passkey.register(options)});
 await assert.rejects(()=>probe.register(id,{response:passkey.register(options)}),e=>e.code==='PROBE_STAGE');
 await assert.rejects(()=>probe.assert(id,{response:passkey.assert(reg.options),prf:{length:0}}),e=>e.code==='PROBE_BAD_INPUT','raw PRF output');
 await assert.rejects(()=>probe.assert(id,{response:{},prf:{length:32,digest:'zz'}}),e=>e.code==='PROBE_BAD_INPUT');
 const ok=await probe.assert(id,strip(passkey,reg.options));assert.equal(ok.report.assertions[0].verified,true,'malformed requests did not consume the challenge');
 const replay=await probe.assert(id,strip(passkey,reg.options));assert.equal(replay.report.assertions[1].verified,false,'old challenge');
 await assert.rejects(()=>probe.register('nope',{response:{}}),e=>e.code==='PROBE_RUN_UNKNOWN');
 assert.throws(()=>createPasskeyProbe({rpId:'example.com',origin}),/does not serve this origin/);
});

test('should record the browser and mint a new challenge after the provider ceremony stops',async()=>{
 const safari='Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
 const chromeIos='Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/126.0.6478.54 Mobile/15E148 Safari/604.1';
 const chatGpt='Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 ChatGPT';
 const androidWv='Mozilla/5.0 (Linux; Android 14; Pixel; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/126.0.0.0 Mobile Safari/537.36';
 assert.deepEqual(classifyBrowser(safari),{browserKind:'ios-safari',inAppBrowser:false});
 assert.deepEqual(classifyBrowser(chromeIos),{browserKind:'ios-chrome',inAppBrowser:false});
 assert.deepEqual(classifyBrowser(chatGpt),{browserKind:'ios-webview',inAppBrowser:true});
 assert.deepEqual(classifyBrowser(androidWv),{browserKind:'android-webview',inAppBrowser:true});
 const probe=probeOf(),passkey=p256Passkey();
 const {id,options}=await probe.start({...env,userAgent:chatGpt});
 assert.equal(probe.report(id).browser.inAppBrowser,true);
 await assert.rejects(()=>probe.ceremony(id,{stage:'pin',name:'NotAllowedError'}),e=>e.code==='PROBE_BAD_INPUT');
 const again=await probe.ceremony(id,{stage:'ceremony-cancelled',name:'NotAllowedError'});
 assert.equal(again.report.ceremony[0].stage,'ceremony-cancelled');
 assert.notEqual(again.options.challenge,options.challenge);
 const burned=await probe.register(id,{response:passkey.register(options)});
 assert.equal(burned.report.registration.verified,false,'the interrupted ceremony challenge is no longer accepted');
 const retry=await probe.ceremony(id,{stage:'server-rejected',name:'UnknownError'});
 assert.equal(retry.report.ceremony.length,2);
 assert.equal(retry.report.registration,null);
 const reg=await probe.register(id,{response:passkey.register(retry.options)});
 assert.equal(reg.report.registration.verified,true);
 assert.equal(reg.report.conclusion.prfEnabled,true,'PRF stays a separate check from the provider ceremony');
 await assert.rejects(()=>probe.ceremony(id,{stage:'ceremony-cancelled',name:'NotAllowedError'}),e=>e.code==='PROBE_STAGE');
 const text=JSON.stringify(reg.report);
 assert.equal(text.includes('Google'),false);
 assert.equal(text.includes(retry.options.extensions.prf.eval.first),false);
});

// BF05-02: failure-only diagnostics (observation only; silent when the test passes, assertions and timeout unchanged).
test('should only serve the public host and origin, and run the page end to end in a browser',{timeout:60000},withFailureDiagnostics('passkey-probe-browser',async (t,diag)=>{
 diag.phase('setup-and-server-checks');
 const passkey=p256Passkey({rpId:'probe.localhost',origin:'https://probe.localhost'});
 let skew=0;const probe=createPasskeyProbe({rpId:'probe.localhost',origin:'https://probe.localhost',now:()=>Date.now()+skew,verifyMessage:(m,s)=>Trx.verifyMessageV2(m,s),expectedOwner:A});
 const accessToken=randomBytes(32).toString('base64url');
 assert.throws(()=>createProbeApp({probe,origin:'https://probe.localhost'}),/access token/);
 const saved=[];const app=createProbeApp({probe,origin:'https://probe.localhost',accessToken,saveEvidence:r=>{saved.push(r);return 'probe-test.json';}});
 const server=http.createServer(app);diag.watchServer(server,'probe-http');await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>{server.closeAllConnections();server.close(r);}));
 const port=server.address().port;
 const call=(path,{host='probe.localhost',origin:o='https://probe.localhost',token=accessToken,body}={})=>new Promise((resolve,reject)=>{const q=http.request({host:'127.0.0.1',port,path,method:body?'POST':'GET',headers:{host,...(o?{origin:o}:{}),...(token?{'x-probe-token':token}:{}),'content-type':'application/json'}},r=>{let text='';r.on('data',b=>text+=b);r.on('end',()=>resolve({status:r.statusCode,text}));});q.on('error',reject);q.end(body?JSON.stringify(body):undefined);});
 assert.equal((await call('/probe/',{host:'localhost:'+port})).status,421);
 assert.equal((await call('/probe/api/start',{origin:'https://evil.example',body:{environment:env}})).status,403);
 assert.equal((await call('/probe/api/start',{token:null,body:{environment:env}})).status,401,'public visitors without the token get nothing');
 assert.equal((await call('/probe/api/start',{token:accessToken.slice(0,-1)+(accessToken.endsWith('A')?'B':'A'),body:{environment:env}})).status,401);
 assert.equal((await call('/probe/api/start',{body:{environment:env,extra:1}})).status,400);
 assert.equal((await call('/probe/')).status,200);
 const started=JSON.parse((await call('/probe/api/start',{body:{environment:{...env,userAgent:'Mozilla/5.0 (iPhone) ChatGPT'}}})).text);
 const ceremony=JSON.parse((await call(`/probe/api/${started.id}/ceremony`,{body:{stage:'ceremony-cancelled',name:'NotAllowedError'}})).text);
 assert.equal(ceremony.report.browser.browserKind,'ios-webview');
 assert.notEqual(ceremony.options.challenge,started.options.challenge);
 assert.equal((await call(`/probe/api/${started.id}/ceremony`,{body:{stage:'pin',name:'NotAllowedError'}})).status,400);

 // The browser reaches the loopback server under the public host name; TLS is the front proxy's job in production.
 diag.phase('chromium-launch');
 const browser=await chromium.launch({headless:true,channel:process.platform==='win32'?'chrome':undefined});t.after(()=>browser.close());diag.watchBrowser(browser);
 diag.phase('context-and-page-setup');
 const context=await browser.newContext();const page=await context.newPage(),errors=[],bodies=[];diag.watchPage(page,'probe');
 page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(r.url().includes('/probe/api/'))bodies.push(r.postData()||'');});
 await page.route('https://probe.localhost/**',async route=>{const u=new URL(route.request().url());const res=await new Promise((resolve,reject)=>{const q=http.request({host:'127.0.0.1',port,path:u.pathname+u.search,method:route.request().method(),headers:{...route.request().headers(),host:'probe.localhost'}},r=>{const chunks=[];r.on('data',c=>chunks.push(c));r.on('end',()=>resolve({status:r.statusCode,headers:r.headers,body:Buffer.concat(chunks)}));});q.on('error',reject);q.end(route.request().postDataBuffer()||undefined);});await route.fulfill(res);});
 await page.exposeFunction('fixtureRegister',o=>passkey.register(o));await page.exposeFunction('fixtureAssertion',o=>passkey.assert(o));await page.exposeFunction('fixtureSign',m=>Trx.signMessageV2(m,KEY_A));
 await page.addInitScript(()=>{
  const encode=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');const decode=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0)).buffer;
  Object.defineProperty(window,'isSecureContext',{value:true});
  window.tronWeb={trx:{signMessageV2:m=>window.fixtureSign(m)}};
  Object.defineProperty(navigator,'credentials',{value:{
   create:async({publicKey:p})=>{const a=await window.fixtureRegister({challenge:encode(p.challenge)});return {id:a.id,rawId:decode(a.rawId),type:a.type,authenticatorAttachment:'platform',response:{clientDataJSON:decode(a.response.clientDataJSON),attestationObject:decode(a.response.attestationObject),getTransports:()=>a.response.transports},getClientExtensionResults:()=>({prf:{enabled:true}})};},
   get:async({publicKey:p})=>{const a=await window.fixtureAssertion({...p,challenge:encode(p.challenge),extensions:{prf:{eval:{first:encode(p.extensions.prf.eval.first)}}}});return {id:a.id,rawId:decode(a.rawId),type:a.type,response:Object.fromEntries(Object.entries(a.response).map(([k,v])=>[k,decode(v)])),getClientExtensionResults:()=>({prf:{results:{first:decode(a.clientExtensionResults.prf.results.first)}}})};},
  }});
 });
 diag.phase('first-navigation');diag.navStart('first-navigation');
 await page.goto('https://probe.localhost/probe/#t='+accessToken);await expect(page).toHaveURL('https://probe.localhost/probe/');await expect(page.locator('#env')).toContainText('安全上下文：是',{timeout:10000});await expect(page.locator('#status')).toHaveText('已就绪，先点 1');
 diag.phase('register');
 await page.locator('#register').click();await expect(page.locator('#status')).toContainText('注册已由服务器验证');
 diag.phase('assert-1');
 await page.locator('#assert').click();await expect(page.locator('#status')).toContainText('第 1 次认证');
 diag.phase('assert-2');
 await page.locator('#assert').click();await expect(page.locator('#status')).toContainText('第 2 次认证：服务器验证通过，PRF 32 字节');
 diag.phase('wallet');
 await page.locator('#wallet').click();await expect(page.locator('#status')).toContainText('钱包签名已验证');
 diag.phase('finish-save');
 await page.locator('#finish').click();await expect(page.locator('#status')).toContainText('probe-test.json');
 assert.equal(saved.length,1);assert.equal(Object.values(saved[0].conclusion).every(v=>v===true),true);
 await page.locator('#finish').click();await expect(page.locator('#status')).toContainText('PROBE_ALREADY_SAVED');assert.equal(saved.length,1,'one report per run');
 skew+=16*60000;await page.locator('#assert').click();await expect(page.locator('#status')).toHaveText('本轮测试已超过 15 分钟失效，已重新准备，请从 1 重新开始');
 await page.locator('#register').click();await expect(page.locator('#status')).toContainText('注册已由服务器验证');
 assert.equal(bodies.some(b=>b.includes(accessToken)),false,'token travels only in a header');
 assert.equal(bodies.some(b=>/"results"/.test(b)),false,'PRF output never sent');assert.deepEqual(errors,[]);
}));
