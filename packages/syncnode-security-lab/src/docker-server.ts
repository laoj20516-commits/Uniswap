import http from'node:http';import fs from'node:fs';import path from'node:path';import{fileURLToPath}from'node:url';import{randomBytes}from'node:crypto';import{object,ensure}from'./core.js';import{localReport,runDockerAcceptance}from'./docker-local.js';
const root=fileURLToPath(new URL('../',import.meta.url)),token=randomBytes(32).toString('hex'),origin='http://127.0.0.1:8772';let busy=false,lastError='';
const server=http.createServer(async(req,res)=>{const send=(code:number,v:unknown)=>res.writeHead(code,{'content-type':'application/json','cache-control':'no-store'}).end(JSON.stringify(v));try{
 ensure(req.headers.host==='127.0.0.1:8772','Unexpected Host');
 if(req.method==='GET'&&(req.url==='/docker-lab/'||req.url==='/')){res.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-store','content-security-policy':`default-src 'none'; script-src 'nonce-${token}'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'`}).end(fs.readFileSync(path.join(root,'docker/dashboard.html'),'utf8').replaceAll('__TOKEN__',token));return;}
 if(req.headers['x-local-token']!==token)return send(403,{error:'Invalid session'});
 if(req.method==='GET'&&req.url==='/api/state')return send(200,{busy,lastError,report:localReport()});
 if(req.method==='GET'&&req.url==='/api/report')return send(200,localReport());
 if(req.method!=='POST'||req.url!=='/api/run'||req.headers.origin!==origin||req.headers['content-type']!=='application/json')return send(403,{error:'Same-origin request required'});
 let text='';for await(const chunk of req){text+=chunk;ensure(Buffer.byteLength(text)<=1024,'Request too large');}const body=object(JSON.parse(text));ensure(Object.keys(body).length===1&&body.confirmation==='RUN LOCAL TRON INCLUDING PERMISSION RESTRICTION','Explicit local permission test confirmation required');ensure(!busy,'Local tests already running');busy=true;lastError='';void runDockerAcceptance(true).catch(e=>{lastError=String(e);}).finally(()=>{busy=false;});return send(202,{busy:true});
}catch(e){send(400,{error:String(e)});}});server.requestTimeout=15000;server.listen(8772,'127.0.0.1',()=>console.log(JSON.stringify({url:origin+'/docker-lab/',network:'DOCKER_LOCAL_TRON',nile:false})));
process.on('SIGINT',()=>{if(busy){console.log('Wait for active local test to finish before stopping');return;}server.close(()=>process.exit(0));});
