import http from 'node:http';import fs from 'node:fs';import path from 'node:path';import {randomBytes} from 'node:crypto';import {fileURLToPath} from 'node:url';
import {ensure,object,type Mode} from './core.js';import {LabService,NileReader} from './lab-service.js';import {loadInterceptionPolicy} from './interception-policy.js';import {loadRelayEnabled} from './relay.js';import {loadNetwork} from './network.js';
const root=fileURLToPath(new URL('../',import.meta.url)),mode=process.env.LAB_MODE??'SIMULATION';ensure(['SIMULATION','WALLET_TEST','NILE_TEST'].includes(mode),'Invalid LAB_MODE');
const policy=loadInterceptionPolicy(root),{interceptionDisabled}=policy,relay=loadRelayEnabled(root),network=loadNetwork(root);
if(network.mainnet)console.warn(`WARNING: TRON_ALLOW_MAINNET=true; the lab is pointed at a real-asset network (${network.host}). Transactions here spend real funds.`);
const lab=new LabService(mode as Mode,new NileReader(network),path.join(root,'cache',mode),Date.now,policy,relay,network);const token=randomBytes(32).toString('hex');
const port=8771,server=http.createServer(async(req,res)=>{
 const json=(status:number,value:unknown)=>res.writeHead(status,{'content-type':'application/json','cache-control':'no-store','x-content-type-options':'nosniff'}).end(JSON.stringify(value));
 try{
 ensure(req.headers.host===`127.0.0.1:${port}`,'Unexpected Host');const url=new URL(req.url??'/',`http://127.0.0.1:${port}`);
 if(url.pathname==='/api/config'&&req.method==='GET')return json(200,{mode,token,realBroadcastEnabled:mode==='NILE_TEST',interceptionDisabled,relayConfirm:relay,network:network.name,mainnet:network.mainnet,genesis:network.genesis,state:lab.view()});
 if(url.pathname.startsWith('/api/')){
  if(req.headers['x-lab-token']!==token)return json(403,{error:'Invalid local session'});
  if(req.method==='GET'&&url.pathname==='/api/wallet/capabilities'){
   try{
    const reportModule=new URL('../../sync-node-nile-orchestrator/src/wallet/capability-report.mjs',import.meta.url);
    const {readWalletCapabilityReport}=await import(reportModule.href);
    return json(200,await readWalletCapabilityReport());
   }catch{
    return json(503,{error:'Repository wallet capability evidence is unavailable or invalid'});
   }
  }
  if(req.method==='GET'&&url.pathname==='/api/state')return json(200,lab.view());
  if(req.method!=='POST'||!['http://127.0.0.1:8770','http://127.0.0.1:8771'].includes(req.headers.origin??'')||req.headers['content-type']!=='application/json')return json(403,{error:'Same-origin JSON required'});
  let body='';for await(const chunk of req){body+=chunk;if(Buffer.byteLength(body)>32768)throw Error('Request too large');}const b=object(JSON.parse(body));
  const routes:Record<string,()=>unknown>={'/api/connect':()=>lab.connect(b.account),'/api/prepare':()=>lab.prepare(b.to,b.amount),'/api/begin':()=>lab.begin(b.confirmation),'/api/signed':()=>lab.accept(b.tx),'/api/submit':()=>lab.submit(b.confirmation),'/api/rebuild':()=>lab.rebuild(),'/api/reconcile':()=>lab.reconcile(),'/api/cancel':()=>lab.cancel(),'/api/report':()=>{const report={...lab.report(b.simulation??null),localTests:fs.existsSync(path.join(root,'evidence/tests.json'))?(()=>{const t=JSON.parse(fs.readFileSync(path.join(root,'evidence/tests.json'),'utf8'));return{success:t.success,passed:t.numPassedTests,failed:t.numFailedTests,source:'local Vitest; not real-wallet validation'};})():null};const dir=path.join(root,'evidence/reports');fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(path.join(dir,'report-'+Date.now()+'.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});return report;}};
  ensure(Object.keys(b).every(k=>['account','to','amount','confirmation','tx','simulation'].includes(k)),'Unexpected request field');const route=routes[url.pathname];if(!route)return json(404,{error:'Unknown API'});return json(200,await route());
 }
 if(req.method!=='GET')return json(405,{error:'Method not allowed'});
 if(url.pathname==='/'){res.writeHead(302,{location:'/security-lab/'}).end();return;}
 ensure(url.pathname.startsWith('/security-lab/'),'Unknown page');const relative=decodeURIComponent(url.pathname.slice('/security-lab/'.length))||'index.html',dist=path.resolve(root,'dist'),file=path.resolve(dist,relative);ensure(file.startsWith(dist+path.sep)&&fs.existsSync(file)&&fs.statSync(file).isFile(),'Build the lab before starting');
 const type=path.extname(file),mime:Record<string,string>={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml'};res.writeHead(200,{'content-type':mime[type]??'application/octet-stream','cache-control':'no-store','x-content-type-options':'nosniff','content-security-policy':`default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self' ${network.host}${network.name==='NILE'?' https://api.nileex.io':''}; frame-ancestors 'none'; base-uri 'none'`}).end(fs.readFileSync(file));
 }catch(e){json(400,{error:String(e)});}
});server.requestTimeout=15000;server.on('error',e=>{lab.close();console.error(e.message);process.exitCode=1;});server.listen(port,'127.0.0.1',()=>console.log(JSON.stringify({url:`http://127.0.0.1:${port}/security-lab/`,mode,realBroadcastEnabled:mode==='NILE_TEST',interceptionDisabled,relayConfirm:relay})));
const close=()=>server.close(()=>{lab.close();process.exit(0);});process.on('SIGINT',close);process.on('SIGTERM',close);
