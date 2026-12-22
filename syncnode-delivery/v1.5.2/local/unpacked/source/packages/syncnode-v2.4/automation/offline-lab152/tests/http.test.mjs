import {test,before,after} from 'node:test';import assert from 'node:assert/strict';import {spawn} from 'node:child_process';import {once} from 'node:events';
let proc;const base='http://127.0.0.1:18781';
before(async()=>{proc=spawn(process.execPath,['dist/server.js'],{env:{...process.env,PORT:'18781',HOST:'127.0.0.1',LAB_DB:':memory:'}});await once(proc.stdout,'data');});after(()=>proc.kill());
async function post(path,data,headers={}){return fetch(base+'/api/'+path,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(data)});}
test('HTTP full virtual lifecycle and resume',async()=>{const s=(await (await post('connect',{})).json()).result;assert.equal((await post('resume',{session:s})).status,200);assert.equal((await post('transact',{session:s,amount:1})).status,400);const c=(await (await post('challenge',{session:s})).json()).result;assert.equal((await post('authenticate',{session:s,challenge:c,confirmed:true})).status,200);const p=(await (await post('prepare',{session:s})).json()).result;assert.equal((await post('approve',{session:s,plan:p,confirmed:true})).status,200);assert.equal((await (await post('transact',{session:s,amount:10})).json()).result,990);assert.equal((await post('revoke',{session:s})).status,200);assert.equal((await post('transact',{session:s,amount:1})).status,400);});
test('foreign origin denied',async()=>assert.equal((await post('connect',{}, {Origin:'https://invalid.example'})).status,403));
test('null body denied',async()=>assert.equal((await post('connect',null)).status,400));
test('array body denied',async()=>assert.equal((await post('connect',[])).status,400));
test('unknown endpoint denied',async()=>assert.equal((await post('unknown',{})).status,404));
test('oversized body denied',async()=>assert.equal((await post('connect',{padding:'x'.repeat(9000)})).status,413));
test('dashboard CSP',async()=>assert.match((await fetch(base)).headers.get('content-security-policy'),/frame-ancestors 'none'/));
test('audit endpoint integrity',async()=>assert.equal((await (await fetch(base+'/api/audit')).json()).valid,true));
