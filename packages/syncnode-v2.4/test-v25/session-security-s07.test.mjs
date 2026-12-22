// S07 session security: one V2.5 instance, synthetic Owners A (global vault) and B (account vault), injected clock.
import test from 'node:test';import assert from 'node:assert/strict';import https from 'node:https';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {randomBytes,randomUUID} from 'node:crypto';
import selfsigned from 'selfsigned';
import {createV25App} from '../server/v25-workflow.mjs';
import {createAccountKeyVaults} from '../server/account-key-vaults.mjs';
import {harness,A,B,KEY_A,KEY_B} from '../../sync-node-tron/test-node/helpers/unified-workflow-harness.mjs';
import {fakeAcl} from '../../sync-node-tron/test-node/helpers/fake-acl.mjs';
import {createOwnerKeyVault} from '../../sync-node-tron/scripts/unified-workflow/owner-key-vault.mjs';
import {deriveVaultOwner} from '../../sync-node-tron/scripts/unified-workflow/owner-vault-signer.mjs';
import {createVault} from '../../sync-node-tron/scripts/local-wallet-vault.mjs';
import {base58FromHex41} from '../../sync-node-tron/scripts/local-wallet-keyfile.mjs';
import {hexAddress} from '../../sync-node-tron/scripts/unified-workflow/policy.mjs';
import {Trx} from '../../sync-node-tron/scripts/unified-workflow/tron-adapters.mjs';
import {isolateWorkflowArtifacts} from './helpers/workflow-artifacts.mjs';
isolateWorkflowArtifacts();

const KEYS={[A]:KEY_A,[B]:KEY_B};
const PASSWORD={[A]:'s07-lab-password-A-'+randomBytes(6).toString('hex'),[B]:'s07-lab-password-B-'+randomBytes(6).toString('hex')};
const MIN=60_000;

async function initializeVault(vault,key,password,origin){
 const owner=deriveVaultOwner(key).hex41;
 const context={id:'migration-'+randomUUID(),expiresAt:Date.now()+60000,ownerAddress:owner,authorizationPlanHash:'ab'.repeat(32),backupHash:'cd'.repeat(32)};
 const challenge={purpose:'SyncNode.V25.OwnerKeyMigration.InitializeOnly',ownerAddress:owner,migrationId:context.id,origin,expiresAt:context.expiresAt};
 await vault.initializeMigrationWithPassword(password,context,challenge,async()=>{},async p=>createVault({
  privateKeyHex:key,prfInput:Buffer.from(p.prfInput,'base64url'),prfOutput:Buffer.from(p.prfKey,'base64url'),
  recoveryKey:Buffer.from(p.recoveryKey,'base64url'),vaultId:p.vaultId,rpId:p.rpId,credentialId:p.credentialId,
  deriveOwner:deriveVaultOwner,expectedOwner:{hex41:owner},
 }));
}

const accountOf=(owner,ownerKeyAddress=owner)=>({address:owner,owner_permission:{type:0,id:0,permission_name:'owner',threshold:1,keys:[{address:ownerKeyAddress,weight:1}]},
 active_permission:[{type:2,id:2,permission_name:'active',threshold:1,operations:'7fff1fc0033e0000000000000000000000000000000000000000000000000000',keys:[{address:owner,weight:1}]}]});

async function lab(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'s07-session-'));
 const closers=[];
 t.after(async()=>{for(const c of closers.reverse())await c();fs.rmSync(dir,{recursive:true,force:true});});
 const cert=selfsigned.generate([{name:'commonName',value:'localhost'}],{keySize:2048,algorithm:'sha256',extensions:[{name:'subjectAltName',altNames:[{type:2,value:'localhost'}]}]});
 const serverKey=randomBytes(32),acl=fakeAcl(),auditFile=path.join(dir,'session-security.jsonl');
 const accounts={[A]:accountOf(A),[B]:accountOf(B)};
 const h=harness();closers.push(()=>h.store.close());
 h.chain.getAccount=async owner=>{const a=accounts[hexAddress(owner)];if(!a)throw Error('unknown fixture account');return structuredClone(a);};
 const clock=h.clock,now=()=>clock.now;
 // One hold on the next Owner-authority read lets a test land a logout while a request is mid-authentication.
 let hold=null,refuseIdentity=false;
 const services={...h.services,
  async verifyIdentity(...args){if(refuseIdentity){refuseIdentity=false;return {verified:false};}return h.services.verifyIdentity(...args);},
  async ownerFingerprint(owner){if(hold){const g=hold;hold=null;g.entered();await g.released;}return h.services.ownerFingerprint(owner);}};
 const holdNextAuthorityRead=()=>{let entered,release;const g={released:new Promise(r=>release=r)};const reached=new Promise(r=>g.entered=r);hold=g;return {reached,release};};

 async function boot(){
  const server=https.createServer({key:cert.private,cert:cert.cert});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  closers.push(()=>new Promise(r=>{server.closeAllConnections();server.close(r);}));
  const origin='https://localhost:'+server.address().port;
  const legacyVault=createOwnerKeyVault({dir:path.join(dir,'legacy-vault'),serverKey,origin,rpId:'localhost',acl,repoRoot:null,explicitMigration:true,now});
  const accountVaults=createAccountKeyVaults({root:path.join(dir,'accounts'),serverKey,origin,rpId:'localhost',legacy:{vault:legacyVault},acl,repoRoot:null,now});
  closers.push(()=>{legacyVault.unlockSessions.close();for(const o of [A,B])accountVaults.peek(o)?.vault.unlockSessions?.close();});
  server.on('request',createV25App({engine:h.engine,services,origin,ownerVault:legacyVault,accountVaults,sessionAuditFile:auditFile,now}));
  const api=(method,url,body,token)=>new Promise((resolve,reject)=>{
   // Connect over IPv4 directly: the in-process KDF blocks the loop longer than the IPv6→IPv4 fallback allows.
   const target=new URL(url,origin);
   const q=https.request({hostname:'127.0.0.1',servername:'localhost',port:target.port,path:target.pathname+target.search,method,ca:cert.cert,headers:{origin,'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})}},r=>{
    let text='';r.on('data',b=>text+=b);r.on('end',()=>{let body=null;try{body=text?JSON.parse(text):null;}catch{body={raw:text};}resolve({status:r.statusCode,body});});
   });
   q.on('error',reject);q.end(body===undefined?undefined:JSON.stringify(body));
  });
  const login=async owner=>{
   const c=(await api('POST','/api/session/challenge',{owner})).body;
   const r=await api('POST','/api/session',{id:c.id,signatures:[await Trx.signMessageV2(c.message,KEYS[owner])]});
   assert.equal(r.status,200,JSON.stringify(r.body));assert.equal(r.body.owner,owner);return r.body.token;
  };
  return {origin,api,login,legacyVault,accountVaults};
 }
 const audit=()=>fs.existsSync(auditFile)?fs.readFileSync(auditFile,'utf8').trim().split('\n').filter(Boolean).map(l=>JSON.parse(l)):[];
 return {dir,clock,accounts,boot,audit,auditFile,holdNextAuthorityRead,refuseNextIdentity:()=>{refuseIdentity=true;}};
}

// Every credential the suite handles; none may surface in a log line, the audit file or an error body.
const secrets=new Set([...Object.values(KEYS),...Object.values(PASSWORD)]);
const remember=(...values)=>{for(const v of values)if(typeof v==='string'&&v)secrets.add(v);return values[0];};

test('S07 session security on one V2.5 instance',{timeout:300000},async t=>{
 const logged=[];
 for(const name of ['log','info','warn','error','debug'])t.mock.method(console,name,(...args)=>{logged.push(args.map(a=>typeof a==='string'?a:JSON.stringify(a)).join(' '));});
 const L=await lab(t);
 let s=await L.boot();
 await initializeVault(s.legacyVault,KEY_A,PASSWORD[A],s.origin);
 await initializeVault(s.accountVaults.get(B).vault,KEY_B,PASSWORD[B],s.origin);
 const bVault=()=>s.accountVaults.peek(B).vault;
 const bodies=[];
 const api=async(...args)=>{const r=await s.api(...args);bodies.push(JSON.stringify(r.body));return r;};

 await t.test('S07-01 creation, expiry and logout agree: an expired or closed session is refused everywhere',async()=>{
  const token=remember(await s.login(B));
  assert.equal((await api('GET','/api/account-vault/status',undefined,token)).status,200);
  L.clock.now+=30*MIN;
  assert.equal((await api('GET','/api/account-vault/status',undefined,token)).status,401);
  const closed=L.audit().filter(e=>e.event==='session_closed'&&e.reason==='expired');
  assert.equal(closed.length,1);assert.equal(closed[0].owner,base58FromHex41(B));
  const again=remember(await s.login(B));
  assert.equal((await api('DELETE','/api/session',undefined,again)).status,200);
  assert.equal((await api('GET','/api/account-vault/status',undefined,again)).status,401);
  assert.equal((await api('DELETE','/api/session',undefined,again)).status,401);
 });

 await t.test('S07-01/06 an unlock never outlives the last session of its Owner',async()=>{
  const b1=remember(await s.login(B));
  L.clock.now+=10*MIN;
  const b2=remember(await s.login(B));
  L.clock.now+=18*MIN;
  const unlock=await api('POST','/api/account-vault/unlock',{password:PASSWORD[B]},b2);
  assert.equal(unlock.status,200,JSON.stringify(unlock.body));remember(unlock.body.unlockToken);
  L.clock.now+=3*MIN;
  await api('GET','/api/status');
  assert.equal((await api('GET','/api/account-vault/status',undefined,b1)).status,401);
  assert.equal(bVault().unlockStatus(B).unlocked,true,'b2 is still live, so the Owner keeps the unlock');
  L.clock.now+=10*MIN;
  await api('GET','/api/status');
  assert.equal((await api('GET','/api/account-vault/status',undefined,b2)).status,401);
  assert.equal(bVault().unlockStatus(B).unlocked,false,'no session of B is left, so the unlock is erased before its own TTL');
  assert.throws(()=>bVault().requireUnlock(unlock.body.unlockToken),{code:'UNLOCK_EXPIRED'});
 });

 await t.test('S07-06 logout erases the account-vault unlock at once; the old unlock token cannot revoke after re-login',async()=>{
  const token=remember(await s.login(B));
  const unlock=await api('POST','/api/account-vault/unlock',{password:PASSWORD[B]},token);
  assert.equal(unlock.status,200);const unlockToken=remember(unlock.body.unlockToken);
  assert.equal((await api('DELETE','/api/session',undefined,token)).status,200);
  assert.equal(bVault().unlockStatus(B).unlocked,false);
  const fresh=remember(await s.login(B));
  const revoke=await api('POST','/api/account-vault/revoke',{unlockToken,confirm:true},fresh);
  assert.equal(revoke.status,400);
  assert.equal(bVault().status().configured,true);
  assert.equal((await api('DELETE','/api/session',undefined,fresh)).status,200);
 });

 await t.test('S07-06 a changed on-chain Owner permission ends the session and erases the unlock',async()=>{
  const unlocked=await api('POST','/api/owner-vault/password/unlock',{password:PASSWORD[A]});
  assert.equal(unlocked.status,200,JSON.stringify(unlocked.body));
  const token=remember(unlocked.body.token),unlockToken=remember(unlocked.body.unlockToken);
  assert.equal(s.legacyVault.unlockStatus(A).unlocked,true);
  const original=L.accounts[A];
  L.accounts[A]=accountOf(A,B);
  try{
   const r=await api('GET','/api/account-vault/status',undefined,token);
   assert.equal(r.status,401);assert.match(r.body.error,/authority changed/);
   assert.equal(s.legacyVault.unlockStatus(A).unlocked,false);
   assert.throws(()=>s.legacyVault.requireUnlock(unlockToken),{code:'UNLOCK_EXPIRED'});
   assert.ok(L.audit().some(e=>e.event==='session_closed'&&e.reason==='authority_changed'&&e.owner===base58FromHex41(A)));
  }finally{L.accounts[A]=original;}
 });

 await t.test('S07-01 a refused password login leaves no unlock behind',async()=>{
  L.refuseNextIdentity();
  const r=await api('POST','/api/owner-vault/password/unlock',{password:PASSWORD[A]});
  assert.equal(r.status,401);assert.equal(r.body.token,undefined);assert.equal(r.body.unlockToken,undefined);
  assert.equal(s.legacyVault.unlockStatus(A).unlocked,false);
  assert.ok(L.audit().some(e=>e.event==='session_login_rejected'&&e.channel==='PASSWORD_UNLOCK'&&e.reason==='SIGNATURE_REJECTED'));
 });

 await t.test('S07-07 a logout that lands while a request is authenticating stops that request',async()=>{
  const token=remember(await s.login(B));
  const gate=L.holdNextAuthorityRead();
  const inflight=api('GET','/api/account-vault/status',undefined,token);
  await gate.reached;
  assert.equal((await api('DELETE','/api/session',undefined,token)).status,200);
  gate.release();
  assert.equal((await inflight).status,401);
 });

 await t.test('S07-07 concurrent sign-ins of one Owner get distinct sessions; closing one leaves the other',async()=>{
  const tokens=await Promise.all(Array.from({length:6},()=>s.login(A)));
  remember(...tokens);
  assert.equal(new Set(tokens).size,6);
  const [first,...rest]=tokens;
  assert.equal((await api('DELETE','/api/session',undefined,first)).status,200);
  assert.equal((await api('GET','/api/account-vault/status',undefined,first)).status,401);
  for(const tk of rest)assert.equal((await api('GET','/api/account-vault/status',undefined,tk)).status,200);
  await Promise.all(rest.map(tk=>api('DELETE','/api/session',undefined,tk)));
 });

 await t.test('S07-10/07 password guessing is throttled before the KDF, also under concurrent attempts',async()=>{
  const wrong=Array.from({length:10},(_,i)=>api('POST','/api/owner-vault/password/unlock',{password:'wrong-guess-'+i}));
  const statuses=(await Promise.all(wrong)).map(r=>r.status).sort();
  assert.deepEqual(statuses,[...Array(5).fill(400),...Array(5).fill(429)]);
  const blocked=await api('POST','/api/owner-vault/password/unlock',{password:PASSWORD[A]});
  assert.equal(blocked.status,429);assert.equal(blocked.body.code,'UNLOCK_THROTTLED');assert.equal(blocked.body.token,undefined);
  assert.ok(blocked.body.retryAfterMs>0&&blocked.body.retryAfterMs<=30_000);
  assert.equal(s.legacyVault.unlockStatus(A).unlocked,false);
  L.clock.now+=30_000;
  const ok=await api('POST','/api/owner-vault/password/unlock',{password:PASSWORD[A]});
  assert.equal(ok.status,200,JSON.stringify(ok.body));remember(ok.body.token,ok.body.unlockToken);
  assert.equal((await api('POST','/api/owner-vault/password/unlock',{password:'wrong-after-reset'})).status,400,'a correct password resets the count');
  assert.equal((await api('DELETE','/api/session',undefined,ok.body.token)).status,200);
  // The account vault has its own counter and an authenticated route; it is limited the same way.
  const token=remember(await s.login(B));
  for(let i=0;i<5;i++)assert.equal((await api('POST','/api/account-vault/unlock',{password:'wrong-'+i},token)).status,400);
  const limited=await api('POST','/api/account-vault/unlock',{password:PASSWORD[B]},token);
  assert.equal(limited.status,429);assert.equal(limited.body.unlockToken,undefined);
  L.clock.now+=30_000;
  assert.equal((await api('GET','/api/account-vault/status',undefined,token)).status,200);
  const unlocked=await api('POST','/api/account-vault/unlock',{password:PASSWORD[B]},token);
  assert.equal(unlocked.status,200);remember(unlocked.body.unlockToken);
  assert.equal((await api('DELETE','/api/session',undefined,token)).status,200);
 });

 await t.test('S07-03 a session acts only for its own Owner',async()=>{
  const [ta,tb]=[remember(await s.login(A)),remember(await s.login(B))];
  const unlockA=await api('POST','/api/account-vault/unlock',{password:PASSWORD[A]},ta);
  assert.equal(unlockA.status,200);remember(unlockA.body.unlockToken);
  assert.equal((await api('POST','/api/account-vault/unlock',{password:PASSWORD[A]},tb)).status,400);
  assert.equal((await api('POST','/api/account-vault/unlock',{password:PASSWORD[B],owner:A},tb)).status,400);
  const cross=await api('POST','/api/account-vault/revoke',{unlockToken:unlockA.body.unlockToken,confirm:true},tb);
  assert.equal(cross.status,400);
  assert.equal(bVault().status().configured,true);assert.equal(s.legacyVault.status().configured,true);
  // B's logout does not close A's session or erase A's unlock.
  assert.equal((await api('DELETE','/api/session',undefined,tb)).status,200);
  assert.equal((await api('GET','/api/account-vault/status',undefined,ta)).body.owner,A);
  assert.equal(s.legacyVault.unlockStatus(A).unlocked,true);
  assert.equal((await api('DELETE','/api/session',undefined,ta)).status,200);
  assert.equal(s.legacyVault.unlockStatus(A).unlocked,false);
 });

 await t.test('S07-04 revoking a vault needs the session, a live unlock and explicit confirmation together',async()=>{
  const token=remember(await s.login(B));
  const unlock=await api('POST','/api/account-vault/unlock',{password:PASSWORD[B]},token);
  const unlockToken=remember(unlock.body.unlockToken);
  assert.equal((await api('POST','/api/account-vault/revoke',{confirm:true},token)).status,400);
  assert.equal((await api('POST','/api/account-vault/revoke',{unlockToken},token)).status,400);
  assert.equal((await api('POST','/api/account-vault/revoke',{unlockToken,confirm:true})).status,401);
  assert.equal(bVault().status().configured,true);
  assert.equal((await api('DELETE','/api/session',undefined,token)).status,200);
 });

 await t.test('S07-05 consumed or dead credentials are refused',async()=>{
  const c=(await api('POST','/api/session/challenge',{owner:B})).body;
  const signatures=[await Trx.signMessageV2(c.message,KEY_B)];
  const first=await api('POST','/api/session',{id:c.id,signatures});
  assert.equal(first.status,200);remember(first.body.token);
  assert.equal((await api('POST','/api/session',{id:c.id,signatures})).status,401,'a login challenge is single-use');
  const expired=(await api('POST','/api/session/challenge',{owner:B})).body;
  L.clock.now+=5*MIN;
  assert.equal((await api('POST','/api/session',{id:expired.id,signatures:[await Trx.signMessageV2(expired.message,KEY_B)]})).status,401);
  const unlock=await api('POST','/api/account-vault/unlock',{password:PASSWORD[B]},first.body.token);
  const unlockToken=remember(unlock.body.unlockToken);
  assert.equal((await api('POST','/api/account-vault/lock',{},first.body.token)).status,200);
  assert.equal((await api('POST','/api/account-vault/revoke',{unlockToken,confirm:true},first.body.token)).status,400);
  assert.equal((await api('DELETE','/api/session',undefined,first.body.token)).status,200);
  assert.equal((await api('GET','/api/account-vault/status',undefined,first.body.token)).status,401);
  assert.equal(bVault().status().configured,true);
 });

 await t.test('S07-10 sensitive routes refuse every missing, forged, closed or expired session',async()=>{
  const closed=remember(await s.login(B));await api('DELETE','/api/session',undefined,closed);
  const expired=remember(await s.login(B));L.clock.now+=31*MIN;
  const credentials={none:undefined,malformed:'not-a-token',forged:randomBytes(32).toString('base64url'),closed,expired};
  const routes=[
   ['GET','/api/session/evidence'],['DELETE','/api/session'],
   ['GET','/api/account-vault/status'],['POST','/api/account-vault/unlock',{password:PASSWORD[B]}],
   ['POST','/api/account-vault/lock',{}],['POST','/api/account-vault/revoke',{unlockToken:'x'.repeat(43),confirm:true}],
   ['POST','/api/account-vault/migration/options',{deviceId:'0'.repeat(64),backupHash:'0'.repeat(64)}],
   ['GET','/api/owner-migration/handoff-status'],['POST','/api/owner-migration/options',{deviceId:'0'.repeat(64),backupHash:'0'.repeat(64)}],
   ['POST','/api/device-binding/options',{deviceId:'0'.repeat(64)}],['POST','/api/device-binding/unbind/options',{deviceId:'0'.repeat(64)}],
   ['POST','/api/wallet/transfer/prepare',{recipient:base58FromHex41(A),asset:'TRX',amount:'1'}],
   ['POST','/api/r565/activation-proof',{proof:{},expected:{}}],
   ['POST','/api/workflows','{}'],
  ];
  for(const [method,url,body] of routes)for(const [label,token] of Object.entries(credentials)){
   const r=await api(method,url,typeof body==='string'?JSON.parse(body):body,token);
   assert.equal(r.status,401,`${method} ${url} with ${label} session`);
  }
  assert.equal(bVault().status().configured,true);assert.equal(s.legacyVault.status().configured,true);
 });

 await t.test('S07-08 a restart restores no session and no unlock',async()=>{
  const token=remember(await s.login(B));
  const unlock=await api('POST','/api/account-vault/unlock',{password:PASSWORD[B]},token);
  const unlockToken=remember(unlock.body.unlockToken);
  const pw=await api('POST','/api/owner-vault/password/unlock',{password:PASSWORD[A]});
  remember(pw.body.token,pw.body.unlockToken);
  s=await L.boot();
  assert.equal((await api('GET','/api/account-vault/status',undefined,token)).status,401);
  assert.equal((await api('GET','/api/account-vault/status',undefined,pw.body.token)).status,401);
  const fresh=remember(await s.login(B));
  assert.equal((await api('GET','/api/account-vault/status',undefined,fresh)).body.ownerUnlock.unlocked,false);
  assert.equal((await api('POST','/api/account-vault/revoke',{unlockToken,confirm:true},fresh)).status,400);
  assert.throws(()=>s.legacyVault.requireUnlock(pw.body.unlockToken),{code:'UNLOCK_EXPIRED'});
  assert.equal(bVault().status().configured,true);
 });

 await t.test('S07-09/02 security events are audited per Owner without any credential',async()=>{
  const events=L.audit();
  const kinds=new Set(events.map(e=>e.event+(e.reason?':'+e.reason:'')));
  for(const k of ['session_opened','session_login_rejected:CHALLENGE_EXPIRED_OR_CONSUMED','session_closed:logout','session_closed:expired',
   'session_closed:authority_changed','unlock_succeeded','unlock_rejected','unlock_locked'])assert.ok(kinds.has(k),k);
  const throttled=events.filter(e=>e.event==='unlock_rejected'&&e.code==='UNLOCK_THROTTLED');
  assert.ok(throttled.some(e=>e.scope==='OWNER_VAULT')&&throttled.some(e=>e.scope==='ACCOUNT_VAULT'));
  for(const e of events){
   assert.ok([base58FromHex41(A),base58FromHex41(B),null].includes(e.owner),JSON.stringify(e));
   assert.doesNotMatch(Object.keys(e).join(','),/token|password|signature|secret|key/i);
  }
  const opened=events.filter(e=>e.event==='session_opened');
  assert.equal(new Set(opened.map(e=>e.sessionId)).size,opened.length);
  const surfaces={audit:fs.readFileSync(L.auditFile,'utf8'),console:logged.join('\n'),responses:bodies.filter(b=>!/"token"|"unlockToken"/.test(b)).join('\n')};
  for(const [where,text] of Object.entries(surfaces))for(const secret of secrets)assert.ok(!text.includes(secret),`credential leaked into ${where}`);
  assert.ok(secrets.size>20);
 });
});
