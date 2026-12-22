import {createRun,compatibility} from '../runtime.mjs'
const ttl=process.env.LAB_TEST_CLOCK==='1' ? 1500 : 60000
let run=createRun(Date.now,ttl)
const compatibilityReport=await compatibility()
import {createServer} from 'node:http';import {readFileSync} from 'node:fs';import {Lab} from './lab.js';
const lab=new Lab(process.env.LAB_DB||':memory:');const port=Number(process.env.PORT||8080);const host='127.0.0.1';
createServer(async(req,res)=>{res.setHeader('Content-Security-Policy',"default-src 'self'; object-src 'none'; frame-ancestors 'none'; connect-src 'self'");res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Cache-Control','no-store');const json=(v:unknown,status=200)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(v));};try{const url=req.url||'';
if(url==='/simulation'){
  if(req.headers.host!=='127.0.0.1:'+port) return json({error:'INVALID_HOST'},403)
  if(req.method==='GET')return json({...run.report(),compatibility:compatibilityReport})
  if(req.headers.origin!=='http://127.0.0.1:'+port)return json({error:'ORIGIN_DENIED'},403)
}
if(req.method==='GET'){const files:Record<string,string>={'/':'index.html','/app.js':'app.js','/simulation.js':'simulation.js','/style.css':'style.css'};if(files[url]){res.setHeader('Content-Type',url==='/'?'text/html; charset=utf-8':url.endsWith('.js')?'text/javascript':'text/css');res.end(readFileSync('web/'+files[url]));return;}if(url==='/api/status')return json(lab.status());if(url==='/api/audit')return json(lab.audit());return json({error:'NOT_FOUND'},404);}if(req.method!=='POST'||!req.headers['content-type']?.startsWith('application/json'))return json({error:'BAD_REQUEST'},400);if(req.headers.origin&&req.headers.origin!==`http://${req.headers.host}`)return json({error:'ORIGIN_DENIED'},403);let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>8192)return json({error:'TOO_LARGE'},413);}const b=JSON.parse(raw);if(!b||typeof b!=='object'||Array.isArray(b))return json({error:'BAD_BODY'},400);if(url==='/simulation'){
  if(b.action==='restart'){
    const current=run.report()
    if(b.id!==current.id || current.stage==='WAITING')return json({error:'STALE_OR_PENDING'},409)
    run.close()
    run=createRun(Date.now,ttl)
    return json(run.report())
  }
  return json(run.act(b.action,b.id))
}
const s=b.session;let result:unknown;switch(url){case '/api/connect':result=lab.connect();break;case '/api/resume':result=lab.resume(s);break;case '/api/challenge':result=lab.begin(s);break;case '/api/authenticate':lab.authenticate(s,b.challenge,b.confirmed===true);break;case '/api/prepare':result=lab.prepare(s);break;case '/api/approve':lab.approve(s,b.plan,b.confirmed===true);break;case '/api/transact':result=lab.transact(s,b.amount);break;case '/api/revoke':lab.revoke(s);break;case '/api/disconnect':lab.check(s);lab.disconnect();break;default:return json({error:'NOT_FOUND'},404);}json({result,status:lab.status()});}catch(e){json({error:e instanceof Error?e.message:'ERROR'},400);}}).listen(port,host,()=>console.log(`Virtual-only lab: http://${host}:${port}`));
