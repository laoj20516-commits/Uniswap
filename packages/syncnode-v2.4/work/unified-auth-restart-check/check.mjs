import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import express from 'express';
import {createUnifiedAuthentication, internalSignature} from '../../server/unified-authentication.mjs';
const file='/scratch/request.json';
const replay=existsSync(file);
const fixture=replay?JSON.parse(readFileSync(file,'utf8')):{key:randomBytes(32).toString('hex'), token:randomBytes(32).toString('base64url'), nonce:randomBytes(32).toString('base64url'), timestamp:String(Date.now())};
const hmacKey=Buffer.from(fixture.key,'hex');
const auth=createUnifiedAuthentication({origin:'https://localhost',database:'/scratch/auth.sqlite',enrollmentToken:fixture.token,hmacKey,now:()=>Number(fixture.timestamp)});
const app=express(); auth.mount(app);
const server=await new Promise(resolve=>{const instance=app.listen(0,'127.0.0.1',()=>resolve(instance));});
try {
 const base='http://127.0.0.1:'+server.address().port;
 const path='/api/unified-auth/internal/status', method='POST', body=Buffer.from('isolated acceptance');
 const {timestamp,nonce}=fixture;
 const signature=internalSignature({method,path,timestamp,nonce,body},hmacKey);
 const result=await fetch(base+path,{method,body,headers:{'content-type':'application/octet-stream','x-syncnode-timestamp':timestamp,'x-syncnode-nonce':nonce,'x-syncnode-signature':signature}});
 assert.equal(result.status,replay?409:200);
 const session=await(await fetch(base+'/api/unified-auth/session')).json();
 assert.equal(session.systemAuthenticated,false); assert.equal(session.transactionExecution,false); assert.equal(session.broadcast,false);
 if(!replay)writeFileSync(file,JSON.stringify(fixture),{mode:0o600});
 console.log(replay?'restart: replay rejected; no session or transaction capabilities':'first run: message accepted; no session or transaction capabilities');
} finally {await new Promise(resolve=>server.close(resolve));auth.close();}
