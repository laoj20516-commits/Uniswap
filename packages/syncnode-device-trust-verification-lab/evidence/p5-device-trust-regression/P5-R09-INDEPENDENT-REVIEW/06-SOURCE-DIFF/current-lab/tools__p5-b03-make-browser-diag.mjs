// P5 Batch03 B03-03: build an INSTRUMENTED temporary copy of explicit-migration-browser.test.mjs (never edits the
// original). Adds only observation: server TLS/connection/request timings, event-loop lag and a Chrome net-log.
// The copy is written next to the original (relative imports) as zz-b03-browser-diag.tmp.test.mjs and must be deleted
// by the caller. The test assertions and flow are untouched.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const V2 = path.resolve(here, '../../syncnode-v2.4/test-v25');
const src = fs.readFileSync(path.join(V2, 'explicit-migration-browser.test.mjs'), 'utf8');

const must = (text, needle) => {
  if (text.split(needle).length !== 2) throw new Error(`anchor not unique: ${needle.slice(0, 60)}`);
};
let out = src;

const a1 = "const origin='https://localhost:'+server.address().port;";
must(out, a1);
out = out.replace(a1, a1 + `
 const DIAG=[];const t0=Date.now();const dlog=(e)=>DIAG.push({ms:Date.now()-t0,...e});
 server.on('connection',s=>{const id=DIAG.length;dlog({ev:'tcp-connection',id});s.on('close',()=>dlog({ev:'tcp-close',id}));});
 server.on('secureConnection',()=>dlog({ev:'tls-secure'}));server.on('tlsClientError',e=>dlog({ev:'tls-client-error',msg:String(e.message).slice(0,80)}));
 server.prependListener('request',(rq,rs)=>{dlog({ev:'req',url:rq.url});rs.on('finish',()=>dlog({ev:'res-finish',url:rq.url,status:rs.statusCode}));rs.on('close',()=>dlog({ev:'res-close',url:rq.url}));});
 let lagMax=0,lagLast=Date.now();const lagTimer=setInterval(()=>{const n=Date.now(),l=n-lagLast-50;if(l>lagMax)lagMax=l;if(l>500)dlog({ev:'loop-lag',ms:l});lagLast=n;},50);
 t.after(()=>clearInterval(lagTimer));
 const netlog=path.join(process.env.B03_DIAG_DIR||os.tmpdir(),'netlog-'+process.pid+'.json');`);

const a2 = "chromium.launch({headless:true,channel:process.platform==='win32'?'chrome':undefined})";
must(out, a2);
out = out.replace(a2, "chromium.launch({headless:true,channel:process.platform==='win32'?'chrome':undefined,args:['--log-net-log='+netlog,'--net-log-capture-mode=Default']})");

const a3 = "try{await page.goto(origin+'/workflow/');}catch(e){console.log('Workflow navigation',JSON.stringify(navigation));throw e;}";
must(out, a3);
out = out.replace(a3, `try{await page.goto(origin+'/workflow/');}catch(e){console.log('Workflow navigation',JSON.stringify(navigation));console.log('B03DIAG',JSON.stringify({pid:process.pid,netlog,lagMax,server:DIAG,failedAtMs:Date.now()-t0,heapMB:Math.round(process.memoryUsage().rss/1048576),freeMB:Math.round(os.freemem()/1048576)}));throw e;}
 console.log('B03DIAG-OK',JSON.stringify({pid:process.pid,lagMax,firstNavMs:Date.now()-navStart,freeMB:Math.round(os.freemem()/1048576)}));`);

fs.writeFileSync(path.join(V2, 'zz-b03-browser-diag.tmp.test.mjs'), out);
console.log('written zz-b03-browser-diag.tmp.test.mjs');
