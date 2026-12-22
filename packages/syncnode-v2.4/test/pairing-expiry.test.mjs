import {test} from 'node:test';import assert from 'node:assert/strict';import http from 'node:http';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {createHash,generateKeyPairSync,sign} from 'node:crypto';import {createApp} from '../server/app.mjs';

const adminToken='a'.repeat(40);
async function relay(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'syncnode-pairing-'));const server=http.createServer(createApp({dir,adminToken,pollMs:50}));
 await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>{server.closeAllConnections();server.close(()=>{fs.rmSync(dir,{recursive:true,force:true});r();});}));
 const call=(method,route,body,admin=true)=>new Promise((resolve,reject)=>{const q=http.request({host:'127.0.0.1',port:server.address().port,path:route,method,headers:{'content-type':'application/json',...(admin?{authorization:'Bearer '+adminToken}:{})}},r=>{let b='';r.on('data',c=>b+=c);r.on('end',()=>resolve({status:r.statusCode,body:JSON.parse(b)}));});q.on('error',reject);q.end(body===undefined?undefined:JSON.stringify(body));});
 return {call,dir};
}
const device=()=>{const keys=generateKeyPairSync('ec',{namedCurve:'prime256v1'}),publicKey=keys.publicKey.export({format:'der',type:'spki'}).toString('base64');
 return code=>{const payload=Buffer.from(JSON.stringify({action:'enroll',code,publicKey})).toString('base64');return {code,publicKey,payload,signature:sign('sha256',Buffer.from(payload,'base64'),keys.privateKey).toString('base64')};};};

test('should keep the default five-minute code and accept a no-expiry code until it is used once',async t=>{
 t.mock.timers.enable({apis:['Date'],now:Date.UTC(2026,10,9)});
 const {call}=await relay(t);
 const timed=(await call('POST','/admin/pairings',{})).body;assert.equal(timed.expires,Date.UTC(2026,10,9)+300000);
 const lasting=(await call('POST','/admin/pairings',{noExpiry:true})).body;assert.equal(lasting.expires,null);
 t.mock.timers.tick(30*86400000);
 assert.equal((await call('POST','/enroll',device()(timed.code),false)).status,401,'the default code still expires');
 const proof=device()(lasting.code);
 assert.equal((await call('POST','/enroll',proof,false)).status,200,'the no-expiry code works a month later');
 assert.equal((await call('POST','/enroll',device()(lasting.code),false)).status,401,'and only once');
});

test('should reject malformed pairing requests and let the operator revoke unused codes',async t=>{
 const {call,dir}=await relay(t);
 assert.equal((await call('POST','/admin/pairings',{noExpiry:true},false)).status,401);
 assert.equal((await call('POST','/admin/pairings',{noExpiry:'yes'})).status,400);
 assert.equal((await call('POST','/admin/pairings',{noExpiry:true,ttl:1})).status,400);
 const a=(await call('POST','/admin/pairings',{noExpiry:true})).body,b=(await call('POST','/admin/pairings',{})).body;
 assert.equal((await call('DELETE','/admin/pairings',undefined,false)).status,401);
 assert.deepEqual((await call('DELETE','/admin/pairings')).body,{revoked:2});
 for(const code of [a.code,b.code])assert.equal((await call('POST','/enroll',device()(code),false)).status,401,'revoked codes cannot pair');
 assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir,'state.json'),'utf8')).pairings,{});
});

test('should not treat a stored pairing without a valid expiry as unlimited',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'syncnode-pairing-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const code='legacy-code-'+'x'.repeat(32),slot=createHash('sha256').update(code).digest('hex');
 fs.writeFileSync(path.join(dir,'state.json'),JSON.stringify({pairings:{[slot]:{}},devices:{},tasks:{},results:{},nonces:{}}));
 const server=http.createServer(createApp({dir,adminToken}));await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>{server.closeAllConnections();server.close(r);}));
 const status=await new Promise((resolve,reject)=>{const q=http.request({host:'127.0.0.1',port:server.address().port,path:'/enroll',method:'POST',headers:{'content-type':'application/json'}},r=>{r.resume();resolve(r.statusCode);});q.on('error',reject);q.end(JSON.stringify(device()(code)));});
 assert.equal(status,401);
});
