import http from 'node:http';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {freshLocalRequest} from '../scripts/local-wallet-control-client.mjs';
import test from 'node:test';import assert from 'node:assert/strict';import {createControlClient}from '../scripts/local-wallet-control-client.mjs';
const config={instance:'test-a',network:'Nile',owner:'owner-A',authenticated:true,locked:false,broadcastEnabled:false};
function setup(overrides={}){const calls=[];const client=createControlClient({origin:'http://localhost:8793',instance:'test-a',cookieName:'lw_session_test-a',fetchImpl:async(url,opts)=>{calls.push({url,opts});if(url.endsWith('/auth/session'))return {ok:true,json:async()=>({...config,...overrides})};return {ok:true,json:async()=>({ok:true,csrfToken:'new-csrf'}),headers:{getSetCookie:()=>['lw_session_other=bad; HttpOnly','lw_session_test-a=new-token; HttpOnly']}};}});return {client,calls};}
test('connect obtains its own server-issued Cookie and sends CSRF on authenticated commands',async()=>{const f=setup();const s=await f.client.connect('synthetic-code');assert.equal(s.token,'new-token');await f.client.call('/local-wallet/lock',{});const call=f.calls.at(-1);assert.equal(call.opts.headers.cookie,'lw_session_test-a=new-token');assert.equal(call.opts.headers['x-csrf-token'],'new-csrf');assert.equal(call.opts.headers.origin,'http://localhost:8793');assert.equal(call.opts.redirect,'error');});
test('management refuses a different server instance before exchanging a grant',async()=>{const f=setup({instance:'other'});await assert.rejects(f.client.connect('code'),/指定/);assert.equal(f.calls.length,1);});
test('session file cannot be used across origins or instances',()=>{const f=setup();assert.throws(()=>f.client.bind({instance:'other',origin:'http://localhost:8793',cookieName:'lw_session_test-a',token:'token',csrfToken:'csrf'}),/不匹配/);});
test('revoked session refuses command before state change',async()=>{const f=setup({authenticated:false});f.client.bind({instance:'test-a',origin:'http://localhost:8793',cookieName:'lw_session_test-a',owner:'owner-A',token:'token',csrfToken:'csrf'});await assert.rejects(f.client.call('/local-wallet/transfers',{}),/失效/);assert.equal(f.calls.length,1);});
test('owner changes refuse command',async()=>{const f=setup();f.client.bind({instance:'test-a',origin:'http://localhost:8793',cookieName:'lw_session_test-a',owner:'owner-B',token:'token',csrfToken:'csrf'});await assert.rejects(f.client.call('/local-wallet/transfers',{}),/已变化/);assert.equal(f.calls.length,1);});
test('remote origins are not accepted',()=>{assert.throws(()=>createControlClient({origin:'https://example.com',instance:'test-a',cookieName:'lw_session_test-a'}),/localhost/);});


test('all management requests explicitly close their connections without automatic retries',async()=>{
 const f=setup();await f.client.connect('synthetic-code');await f.client.inspect();assert.ok(f.calls.every(c=>c.opts.headers.connection==='close'));
});

test('fresh loopback transport survives a synchronous pause beyond server keep-alive timeout',async t=>{
 const code=`const http=require('node:http');let n=0;const server=http.createServer((req,res)=>{res.setHeader('content-type','application/json');res.end(JSON.stringify({connection:++n,close:req.headers.connection,host:req.headers.host}));});server.keepAliveTimeout=5000;server.listen(0,'127.0.0.1',()=>process.send(server.address().port));`;
 const child=spawn(process.execPath,['-e',code],{stdio:['ignore','ignore','pipe','ipc'],windowsHide:true});
 t.after(()=>{child.kill();});
 const [port]=await once(child,'message');
 const a=await freshLocalRequest(`http://localhost:${port}/status`);const first=await a.json();
 assert.equal(first.close,'close');assert.equal(first.host,`localhost:${port}`);
 // Mirrors CLI's blocking PowerShell ACL work; server lives in a separate process and continues timing out sockets.
 Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,6500);
 const b=await freshLocalRequest(`http://localhost:${port}/status`);assert.equal((await b.json()).connection,2);
});

test('transport never follows redirects or sends localhost credentials to remote targets',async t=>{
 await assert.rejects(freshLocalRequest('https://example.com/'),/localhost/);
 const server=http.createServer((req,res)=>{res.writeHead(302,{location:'http://example.com/'});res.end();});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>new Promise(resolve=>server.close(resolve)));
 await assert.rejects(freshLocalRequest(`http://localhost:${server.address().port}/redirect`),/重定向/);
});


test('failed POST is not retried automatically',async t=>{
 let requests=0;
 const server=http.createServer((req,res)=>{requests++;req.socket.destroy();});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>new Promise(resolve=>server.close(resolve)));
 await assert.rejects(freshLocalRequest(`http://localhost:${server.address().port}/submit`,{method:'POST',body:'{}'}));
 assert.equal(requests,1);
});
