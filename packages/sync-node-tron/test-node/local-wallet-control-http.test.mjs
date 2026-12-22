import test from 'node:test';import assert from 'node:assert/strict';import http from 'node:http';
import {createControlPairing}from '../scripts/local-wallet-control-pairing.mjs';import {createControlClient}from '../scripts/local-wallet-control-client.mjs';import {authorizeLocalWalletPost}from '../scripts/local-wallet-routes.mjs';
test('HTTP browser grant -> independent Cookie -> locked broadcast gate -> revoke across clients',async t=>{
 let locked=false,signatures=0,broadcasts=0;const sessions=new Map([['browser',{sessionId:'browser',userId:'owner',expiresAtMs:Date.now()+60000,csrfToken:'browser-csrf'}]]);
 const auth={issueSession:(userId,{notAfterMs})=>{const s={sessionId:'cli',userId,expiresAtMs:notAfterMs,csrfToken:'cli-csrf',token:'cli-token'};sessions.set('cli-token',s);return s;}};
 const pairing=createControlPairing({auth,store:{getSession:id=>[...sessions.values()].find(s=>s.sessionId===id)},ready:()=>!locked});
 let origin;
 const server=http.createServer(async(req,res)=>{
  const token=/lw_session_fixture=([^;]+)/.exec(req.headers.cookie??'')?.[1],s=sessions.get(token);
  const session=s&&!s.revokedAt?s:null;
  const send=(code,out,cookie)=>{res.writeHead(code,{'content-type':'application/json',...(cookie?{'set-cookie':cookie}:{})});res.end(JSON.stringify(out));};
  try{
   if(req.method==='GET')return send(200,{instance:'fixture',network:'Nile',owner:'A',authenticated:!!session,locked,broadcastEnabled:false});
   if(req.headers.origin!==origin||req.headers['content-type']!=='application/json')return send(403,{error:'origin'});
   let raw='';for await(const b of req)raw+=b;const body=JSON.parse(raw);
   authorizeLocalWalletPost({pathname:req.url,session,csrfHeader:req.headers['x-csrf-token'],requireCsrf:(s,csrf)=>{if(s.csrfToken!==csrf)throw Error('csrf');}});
   if(req.url==='/local-wallet/control/pair')return send(200,pairing.begin(session));
   if(req.url==='/local-wallet/control/connect'){const out=pairing.connect(body.code);return send(200,{csrfToken:out.session.csrfToken},'lw_session_fixture='+out.session.token+'; HttpOnly; SameSite=Strict');}
   if(req.url==='/local-wallet/lock'){locked=true;for(const s of sessions.values())s.revokedAt='now';pairing.clear();return send(200,{locked:true});}
   if(req.url==='/local-wallet/transfers')return send(500,{error:'broadcast disabled'});
   return send(404,{});
  }catch(e){return send(403,{error:e.message});}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>new Promise(resolve=>server.close(resolve)));origin='http://localhost:'+server.address().port;
 const send=(path,body,headers={})=>fetch(origin+path,{method:'POST',headers:{origin,'content-type':'application/json',...headers},body:JSON.stringify(body)});
 assert.equal((await send('/local-wallet/control/pair',{})).status,403);
 assert.equal((await send('/local-wallet/control/pair',{}, {cookie:'lw_session_fixture=browser'})).status,403);
 const grant=await (await send('/local-wallet/control/pair',{}, {cookie:'lw_session_fixture=browser','x-csrf-token':'browser-csrf'})).json();
 const client=createControlClient({origin,instance:'fixture',cookieName:'lw_session_fixture'}),cookie=await client.connect(grant.code);
 assert.notEqual(cookie.token,'browser');assert.equal((await client.inspect()).authenticated,true);
 await assert.rejects(client.call('/local-wallet/transfers',{recipient:'B',amount:'1',requestId:'fixture-id'}),/broadcast disabled/);assert.equal(signatures,0);assert.equal(broadcasts,0);
 await client.call('/local-wallet/lock',{});assert.equal((await client.inspect()).authenticated,false);
 await assert.rejects(client.call('/local-wallet/transfers',{}),/失效/);assert.ok(sessions.get('browser').revokedAt);assert.ok(sessions.get('cli-token').revokedAt);
});
