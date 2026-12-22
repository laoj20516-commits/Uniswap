import http from 'node:http';
import fs from 'node:fs';
import { randomBytes, createHash, timingSafeEqual } from 'node:crypto';
export function createSigningHttpServer({workflow,port=8768,accessToken=null}) {
 if(accessToken!==null&&!(typeof accessToken==='string'&&/^[a-fA-F0-9]{64}$/.test(accessToken)))throw Error('Custody access token must be 32 random bytes encoded as hex');
 const required=accessToken===null?null:createHash('sha256').update(accessToken).digest();
 const token=randomBytes(32).toString('hex'),sessions=new Map();let attempts=0,windowStart=Date.now();
 const server=http.createServer(async(req,res)=>{
  const reply=(status,value,type='application/json',extra={})=>res.writeHead(status,{'content-type':type,'cache-control':'no-store','x-content-type-options':'nosniff',
   'content-security-policy':`default-src 'none'; script-src 'nonce-${token}'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`,...extra}).end(type==='application/json'?JSON.stringify(value):value);
  try {
   const boundPort=port||server.address().port,origin=`http://127.0.0.1:${boundPort}`;
   if(req.headers.host!==`127.0.0.1:${boundPort}`)return reply(421,{error:'Unexpected host'});
   if(req.method==='GET'&&req.url==='/')return reply(200,fs.readFileSync(new URL('../tools/server-signing.html',import.meta.url),'utf8').replaceAll('__TOKEN__',token).replaceAll('__AUTH_REQUIRED__',String(required!==null)),'text/html; charset=utf-8');
   if(req.headers['x-signing-token']!==token)return reply(403,{error:'Invalid session'});
   const cookie=(req.headers.cookie??'').split(';').map(v=>v.trim()).find(v=>v.startsWith('syncnode_custody='))?.slice('syncnode_custody='.length);
   for(const [id,expires]of sessions)if(expires<=Date.now())sessions.delete(id);
   const authorized=required===null||sessions.has(cookie);
   if(req.url!=='/api/login'&&!authorized)return reply(401,{error:'Custody login required'});
   if(req.method==='GET'&&req.url==='/api/state')return reply(200,workflow.view());
   if(req.method!=='POST'||req.headers.origin!==origin||req.headers['content-type']!=='application/json')return reply(403,{error:'Same-origin JSON required'});
   let body='';for await(const chunk of req){body+=chunk;if(Buffer.byteLength(body)>4096)throw Error('Request too large');}
   const data=JSON.parse(body);
   if(req.url==='/api/login'){
    if(!required)return reply(400,{error:'Login is not enabled'});
    if(Date.now()-windowStart>60000){attempts=0;windowStart=Date.now();}
    if(++attempts>10)return reply(429,{error:'Too many login attempts'});
    if(!data||Object.keys(data).length!==1||typeof data.accessToken!=='string'||!timingSafeEqual(createHash('sha256').update(data.accessToken).digest(),required))return reply(403,{error:'Invalid credentials'});
    const session=randomBytes(32).toString('hex');sessions.clear();sessions.set(session,Date.now()+900000);
    return reply(200,{authenticated:true},'application/json',{'set-cookie':`syncnode_custody=${session}; HttpOnly; SameSite=Strict; Path=/; Max-Age=900`});
   }
   const route={'/api/request':'request','/api/confirm':'confirm','/api/reconcile':'reconcile','/api/chain':'chain','/api/advance':'advance'}[req.url];
   if(!route)return reply(404,{error:'Unknown route'});
   return reply(200,await workflow[route](data));
  }catch(error){return reply(400,{error:String(error)});}
 });
 server.requestTimeout=15000; return server;
}

