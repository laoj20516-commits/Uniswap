import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from './server.mjs';
test('concurrent read-only requests and refusal of unlisted paths',async()=>{
 const s=createServer(); await new Promise(r=>s.listen(0,'127.0.0.1',r));
 const base=`http://127.0.0.1:${s.address().port}`;
 try {
 for(const batch of Array.from({length:10})) {
 const replies=await Promise.all(Array.from({length:20},()=>fetch(base+'/api/v1/capabilities').then(r=>r.json())));
 for(const c of replies){assert.equal(c.version,4);assert.equal(c.realLaunch,false);assert.equal(c.liveSdk,false);assert.equal(c.productionReady,false);}
 }
 for(const path of ['/server.mjs','/package.json','/api/v1/capabilities?live=true','/missing'])assert.equal((await fetch(base+path)).status,404);
 for(const method of ['POST','PUT','DELETE','PATCH'])assert.equal((await fetch(base+'/api/v1/capabilities',{method})).status,405);
 const r=await fetch(base);assert.match(r.headers.get('permissions-policy'),/payment=\(\)/);
 }finally{ s.closeAllConnections();await new Promise(r=>s.close(r)); }
});
