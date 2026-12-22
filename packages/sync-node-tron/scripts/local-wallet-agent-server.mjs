import {createAgentBindChannel}from './local-wallet-agent-bind.mjs';
import {inspectAgentTransfer}from './local-wallet-agent-signing.mjs';
import http from 'node:http';import fs from 'node:fs';import path from 'node:path';import {fileURLToPath}from 'node:url';import {randomBytes}from 'node:crypto';
import {createAgentConnections,createAgentVault,agentDigest,agentFail}from './local-wallet-agent-core.mjs';
import {createAgentStorage}from './local-wallet-agent-storage.mjs';
import {createAgentSigning,AGENT_CHAIN_ID,AGENT_TOKEN,agentTransferParams}from './local-wallet-agent-signing.mjs';
import {createChain,NILE_HOST}from './chain.mjs';
import {createAgentAuthorizationGate,normalizeAgentRegistryConfig}from './local-agent-registry.mjs';
import {addressBytes,base58FromHex41}from './local-wallet-keyfile.mjs';
import {parseCookieHeader}from './local-wallet-core.mjs';
import {readBody,openSystemBrowser}from './local-wallet-setup-web.mjs';

const here=path.dirname(fileURLToPath(import.meta.url)),root=path.resolve(here,'..');const opaque=()=>randomBytes(24).toString('base64url');
const cleanOwner=value=>base58FromHex41(addressBytes(value).toString('hex'));

/**
 * @param {{ port?: number, storage?: object, signing?: object, chain?: object, startupGate?: object|null, openBrowser?: Function, now?: Function, openOnStart?: boolean, pollMs?: number, autoRestoreOnStart?: boolean }} [opts]
 */
export async function startLocalWalletAgent({port=18790,storage=createAgentStorage({root}),signing=null,chain=createChain({host:NILE_HOST,expectedChainId:AGENT_CHAIN_ID}),startupGate=null,openBrowser=openSystemBrowser,now=Date.now,openOnStart=false,pollMs=1000,autoRestoreOnStart=true}={}){
 if(!Number.isInteger(port)||port<0||port>65535)agentFail('PORT','端口无效');
 function gateFor(ownerHex41){
  if(typeof storage.autoUnlock==='function'){
   const policy=storage.autoUnlock(base58FromHex41(ownerHex41)).requirePolicy(ownerHex41);
   if(policy)return createAgentAuthorizationGate({chain,config:policy.registry});
  }
  return startupGate;
 }
 const authorization={
  preflight:async ownerHex41=>{const g=gateFor(ownerHex41);return g?g.preflight(ownerHex41):null;},
  check:async params=>{const g=gateFor(params.ownerHex41);return g?g.check(params):{grantId:null,status:'LOCAL_ONLY'};},
 };
 const baseSigning=signing??createAgentSigning({chain,authorization});
 // Policy on disk → every sign path must hit the gate (never fall back to local-only even if a test stub skips it).
 const activeSigning={
  preflight:baseSigning.preflight,
  sign:(...a)=>baseSigning.sign(...a),
  check:async(tx,owner)=>{
   const display=await baseSigning.check(tx,owner);
   const g=gateFor(owner);
   if(g){const grant=await g.check({ownerHex41:owner,tokenHex41:AGENT_TOKEN,...agentTransferParams(tx)});return {...display,chainGrantId:grant.grantId??display.chainGrantId};}
   return display;
  },
 };
 // Policy / startupGate first; tests may still inject signing.preflight when no policy is configured.
 const preflight=async ownerHex41=>{const g=gateFor(ownerHex41);if(g)await g.preflight(ownerHex41);else if(typeof baseSigning.preflight==='function'&&baseSigning.preflight)await baseSigning.preflight(ownerHex41);};
 const connections=createAgentConnections({now}),vault=createAgentVault({unlockKey:storage.unlockKey,now}),sessions=new Map();
 const bindChannel=createAgentBindChannel({chain,storage,now});
 const bindCall=async fn=>{try{return await fn();}catch(e){agentFail('AGENT_BIND',String(e.message??'绑定步骤未完成').slice(0,300));}};
 let job=null,wallets=[],polling=false,preparingSign=false,stopping=false,origin='',timer,lastGeneration=0,restoring=false;
 // After an explicit lock, the same process must not background-restore; restart or explicit /api/auto-unlock / password unlock may.
 let suppressAutoRestore=false;
 const pendingSigns=new Map();let autoSigning=false;
 const executionFor=owner=>{if(typeof storage.execution!=='function')agentFail('AUTO_EXECUTION','此存储不支持自动执行');return storage.execution(owner);};
 const executionPolicy=owner=>{const policy=storage.autoUnlock?.(owner).requirePolicy(owner);if(!policy)agentFail('AUTO_EXECUTION','自动执行要求受保护的强制链上策略');return policy;};
 function pauseExecution(){if(typeof storage.execution==='function')for(const w of storage.wallets())executionFor(w.owner).pause();}

 const lock=({manual=false}={})=>{bindChannel.clear();vault.lock();connections.clear();pendingSigns.clear();if(manual){suppressAutoRestore=true;pauseExecution();}};
 const autoStatusSync=owner=>{try{return typeof storage.autoUnlock==='function'?storage.autoUnlock(owner).status(owner):{configured:false};}catch(e){return {configured:false,problem:e.code??'AUTO_UNLOCK_FILE',chainAuthorized:false,canAutoUnlock:false};}};
 async function autoStatus(owner){
  const base=autoStatusSync(owner);
  if(!base.configured)return {...base,chainAuthorized:false,canAutoUnlock:false,state:'NONE'};
  try{
   const policy=storage.autoUnlock(owner).requirePolicy(owner);
   await createAgentAuthorizationGate({chain,config:policy.registry}).preflight(policy.ownerHex41);
   return {...base,chainAuthorized:true,canAutoUnlock:!suppressAutoRestore,state:suppressAutoRestore?'MANUAL_LOCK_HOLD':'READY'};
  }catch(e){
   return {...base,chainAuthorized:false,canAutoUnlock:false,state:'CONFIGURED_AWAITING_CHAIN',problem:e.code??'AUTHORIZATION',detail:String(e.message??'').slice(0,200)};
  }
 }
 async function publicVault(){const s=vault.status();const owner=s.owner?base58FromHex41(s.owner):null;const listed=wallets.find(w=>w.autoUnlock);return {...s,owner,network:'Nile',chainId:AGENT_CHAIN_ID,broadcastEnabled:false,manualLockHold:suppressAutoRestore,autoUnlock:owner?await autoStatus(owner):(listed?await autoStatus(listed.owner):{configured:false,chainAuthorized:false,canAutoUnlock:false,state:'NONE'})};}
 const publicJob=session=>job&&job.session===session?{id:job.id,owner:job.owner,profile:job.profile,state:job.state,error:job.error,replace:job.replace}:null;
 const sessionFor=(req,res)=>{for(const[k,v]of sessions)if(v.expiresAt<=now())sessions.delete(k);const cookieName='syncnode_agent_'+new URL(origin).port;const cookie=parseCookieHeader(req.headers.cookie)[cookieName];let session=sessions.get(cookie);if(session&&session.expiresAt<=now()){sessions.delete(cookie);session=null;}if(!session){if(sessions.size>=64)agentFail('BUSY','本机会话过多');const token=opaque();session={id:token,csrf:opaque(),expiresAt:now()+8*3600000};sessions.set(token,session);res.setHeader('Set-Cookie',`${cookieName}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800`);}return session;};
 const json=(res,status,body)=>{res.writeHead(status,{'content-type':'application/json; charset=utf-8'});res.end(JSON.stringify(body));};
 async function poll(){if(polling||stopping||!job||job.state!=='WAITING_CHROME')return;if(job.expiresAt<=now()){job.state='EXPIRED';job.snapshot=null;return;}polling=true;const current=job;try{if(storage.countChrome()!==0)return;current.state='READING';current.snapshot=await storage.read(current.profile);if(job!==current||current.expiresAt<=now()||current.state==='CANCELLED'){current.snapshot=null;return;}current.state='READY';if(current.reopen){const token=opaque();current.resumeHash=agentDigest(token);openBrowser(origin+'/#resume='+token);}}catch(e){current.state=e.code==='CHROME_RUNNING'?'WAITING_CHROME':'ERROR';current.error=e.code??'READ_FAILED';}finally{polling=false;}}
 async function restoreOwner(owner,{explicit=false,preserveConnections=false}={}){
  if(typeof storage.autoUnlock!=='function')agentFail('AUTO_UNLOCK_POLICY','此测试存储不支持自动解锁');
  if(suppressAutoRestore&&!explicit)agentFail('LOCKED','已手动锁定；本进程内不会自动解锁。请输入密码、点“按本机策略自动解锁”，或重启代理。');
  if(restoring)agentFail('BUSY','正在自动解锁');
  restoring=true;const restoreGeneration=vault.status().generation;let key=null;
  try{
   const auto=storage.autoUnlock(owner),policy=auto.requirePolicy(owner);
   if(!policy)agentFail('AUTO_UNLOCK_POLICY','尚未启用自动解锁');
   const gate=createAgentAuthorizationGate({chain,config:policy.registry});
   key=await auto.restore({owner,authorization:gate});
   if(vault.status().generation!==restoreGeneration)agentFail('CANCELLED','恢复期间钱包授权已变化');
   if(!preserveConnections)connections.clear();pendingSigns.clear();suppressAutoRestore=false;
   return vault.unlockFromKey(key,policy.ownerHex41);
  }finally{key?.fill(0);restoring=false;}
 }
 async function ensureUnlocked(ownerHex,{explicit=false,preserveConnections=false}={}){
  const s=vault.status();if(!s.locked){if(ownerHex&&s.owner!==ownerHex)agentFail('OWNER','已解锁的不是目标账户');return s;}
  if(!ownerHex)agentFail('LOCKED','请先在本机解锁钱包');
  await restoreOwner(base58FromHex41(ownerHex),{explicit,preserveConnections});
  return vault.status();
 }
 const server=http.createServer(async(req,res)=>{
  res.setHeader('cache-control','no-store');res.setHeader('connection','close');res.setHeader('x-content-type-options','nosniff');res.setHeader('referrer-policy','no-referrer');res.setHeader('content-security-policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
  try{
   if(req.headers.host!==new URL(origin).host)agentFail('HOST','仅接受本机 localhost');
   const url=new URL(req.url,origin);
   if(req.method==='GET'){
    // Full browser import graph for /agent-bind (page → agent-bind-core → gov/native-permission → native-account → wallet-execute).
    const bindAssets={'/agent-bind':'local-wallet-agent-bind.html','/local-wallet-agent-bind-page.mjs':'local-wallet-agent-bind-page.mjs','/agent-bind-core.mjs':'agent-bind-core.mjs','/gov-core.mjs':'gov-core.mjs','/native-permission-core.mjs':'native-permission-core.mjs','/native-account-core.mjs':'native-account-core.mjs','/wallet-execute-core.mjs':'wallet-execute-core.mjs','/vendor/ethers.umd.min.js':path.join(root,'node_modules','ethers','dist','ethers.umd.min.js'),'/vendor/TronWeb.js':path.join(root,'node_modules','tronweb','dist','TronWeb.js')};
    const asset=bindAssets[url.pathname];if(asset){
     if(url.pathname==='/agent-bind')res.setHeader('content-security-policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self' https://nile.trongrid.io https://api.nileex.io; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
     res.setHeader('content-type',asset.endsWith('.html')?'text/html; charset=utf-8':'text/javascript; charset=utf-8');res.end(fs.readFileSync(path.isAbsolute(asset)?asset:path.join(here,asset)));return;
    }
   }
   if(req.method==='GET'&&['/','/connect','/local-wallet-agent-page.mjs','/local-wallet-agent-sdk.mjs'].includes(url.pathname)){
    const name=['/','/connect'].includes(url.pathname)?'local-wallet-agent.html':url.pathname.slice(1);res.setHeader('content-type',name.endsWith('.html')?'text/html; charset=utf-8':'text/javascript; charset=utf-8');res.end(fs.readFileSync(path.join(here,name)));return;
   }
   if(req.method==='GET'&&url.pathname==='/api/info')return json(res,200,{product:'SyncNode Local Wallet Agent',version:1,network:'Nile'});
   if(req.headers['sec-fetch-site']==='cross-site'||req.headers.origin&&req.headers.origin!==origin)agentFail('FORBIDDEN','跨来源调用被拒绝，请使用连接窗口');
   if(req.method!=='POST'&&!(req.method==='GET'&&url.pathname==='/api/session'))agentFail('ROUTE','未知代理接口');
   const session=sessionFor(req,res);
   if(req.method==='GET'&&url.pathname==='/api/session')return json(res,200,{csrfToken:session.csrf,...await publicVault(),job:publicJob(session.id),wallets,connections:connections.count()});
   if(req.method!=='POST'||req.headers.origin!==origin||!String(req.headers['content-type']).startsWith('application/json')||req.headers['x-csrf-token']!==session.csrf)agentFail('FORBIDDEN','本机授权或来源校验失败');
   const b=JSON.parse(await readBody(req,65536));if(!b||Object.getPrototypeOf(b)!==Object.prototype)agentFail('REQUEST','请求无效');
   switch(url.pathname){
    case '/api/bind/info':return json(res,200,bindChannel.info());
    case '/api/bind/status':return json(res,200,await bindCall(()=>bindChannel.status()));
    case '/api/bind/cancel':bindChannel.clear();return json(res,200,{cancelled:true,broadcast:false});
    case '/api/bind/prepare':return json(res,200,await bindCall(()=>bindChannel.prepare(session.id,b.source)));
    case '/api/bind/check-signed':return json(res,200,await bindCall(()=>bindChannel.verifyWallet(session.id,b)));
    case '/api/bind/sign-local':{
     if(typeof b.password!=='string'||!b.password||Buffer.byteLength(b.password)>1024)agentFail('PASSWORD','请输入原TronLink密码');
     const password=Buffer.from(b.password,'utf8');b.password='';
     try{return json(res,200,await bindCall(()=>bindChannel.signLocal(session.id,{planId:b.planId,password,confirm:b.confirm===true})));}finally{password.fill(0);}
    }
    case '/api/profiles':return json(res,200,{profiles:storage.profiles(b.owner?cleanOwner(b.owner):null)});
    case '/api/wallets':wallets=storage.wallets();return json(res,200,{wallets});
    case '/api/setup/read':{
     if(b.consent!==true)agentFail('CONSENT','请明确授权读取本机钱包密文');const owner=cleanOwner(b.owner);if(!storage.profiles().some(p=>p.profile===b.profile))agentFail('PROFILE','请选择本机已有的 TronLink 配置');
     await preflight(addressBytes(owner).toString('hex'));
     if(job&&['WAITING_CHROME','READING','READY'].includes(job.state)&&job.expiresAt>now())agentFail('BUSY','请先完成或取消当前配置');
     lock({manual:true});job={id:opaque(),session:session.id,owner,profile:b.profile,replace:b.replace===true,state:'WAITING_CHROME',expiresAt:now()+10*60000,reopen:storage.countChrome()>0,snapshot:null};await poll();return json(res,200,{job:publicJob(session.id)});
    }
    case '/api/setup/resume':{if(!job||typeof b.token!=='string'||!job.resumeHash||agentDigest(b.token)!==job.resumeHash||job.expiresAt<=now()||job.state!=='READY')agentFail('RESUME','恢复链接已失效');job.resumeHash=null;job.session=session.id;return json(res,200,{job:publicJob(session.id)});}
    case '/api/setup/cancel':{if(job?.session===session.id){job.state='CANCELLED';job.snapshot=null;job.resumeHash=null;}return json(res,200,{ok:true});}
    case '/api/unlock':{
     if(typeof b.password!=='string'||!b.password||Buffer.byteLength(b.password)>1024)agentFail('PASSWORD','请输入原 TronLink 密码');
     const password=Buffer.from(b.password,'utf8');b.password='';let blob,owner,profile,save=false,currentJob=null;
     try{
      if(b.jobId){if(!job||job.id!==b.jobId||job.session!==session.id||job.state!=='READY'||job.expiresAt<=now()||b.consentSave!==true)agentFail('SETUP','请重新读取并明确同意导入');currentJob=job;({owner,profile,snapshot:blob}=job);save=true;}
      else{owner=cleanOwner(b.owner);blob=storage.load(owner);}
      // Policy on disk forces chain preflight; no password-only bypass.
      await preflight(addressBytes(owner).toString('hex'));
      connections.clear();pendingSigns.clear();suppressAutoRestore=false;await vault.unlock(blob,password,addressBytes(owner).toString('hex'));
      if(save){try{if(job!==currentJob||job.state!=='READY'||job.expiresAt<=now())agentFail('CANCELLED','配置已取消或过期');storage.save(blob,owner,profile,job.replace);job.snapshot=null;job.state='DONE';wallets=storage.wallets();}catch(e){lock({manual:true});throw e;}}
      if(b.enableAutoUnlock===true){
       if(typeof storage.autoUnlock!=='function')agentFail('AUTO_UNLOCK_POLICY','此环境不支持自动解锁');
       storage.autoUnlock(owner).enable({owner,password,registry:b.registry,consent:b.consentAutoUnlock===true,replace:b.replaceAutoUnlock===true});
       wallets=storage.wallets();
      }
      return json(res,200,await publicVault());
     }finally{password.fill(0);}
    }
    case '/api/execution/status':{const owner=cleanOwner(b.owner);return json(res,200,executionFor(owner).status());}
    case '/api/execution/pause':{const owner=cleanOwner(b.owner);executionFor(owner).pause();return json(res,200,executionFor(owner).status());}
    case '/api/execution/configure':{
     const owner=cleanOwner(b.owner),s=vault.status();if(s.locked||s.owner!==addressBytes(owner).toString('hex')||suppressAutoRestore)agentFail('LOCKED','先在本机解锁目标钱包');
     if(b.confirm!==true)agentFail('CONSENT','请明确授权自动签名');
     const policy=executionPolicy(owner),gate=createAgentAuthorizationGate({chain,config:policy.registry});
     const limits=b.policy;if(!limits||typeof limits!=='object')agentFail('AUTO_EXECUTION','请填写自动执行策略');
     await gate.check({ownerHex41:s.owner,tokenHex41:AGENT_TOKEN,recipientHex41:addressBytes(limits.recipient).toString('hex'),amount:BigInt(limits.maxPerTransfer)});
     if(vault.status().generation!==s.generation)agentFail('CANCELLED','配置期间钱包状态已变化');
     return json(res,200,executionFor(owner).configure({...limits,ownerHex41:s.owner,recipientHex41:addressBytes(limits.recipient).toString('hex'),tokenHex41:AGENT_TOKEN,chainId:AGENT_CHAIN_ID},{registry:policy.registry,confirm:true}));
    }
    case '/api/auto-unlock':{
     const owner=cleanOwner(b.owner);await restoreOwner(owner,{explicit:true});wallets=storage.wallets();return json(res,200,await publicVault());
    }
    case '/api/auto-unlock/disable':{
     const owner=cleanOwner(b.owner);if(typeof storage.autoUnlock!=='function')agentFail('AUTO_UNLOCK_POLICY','此环境不支持自动解锁');
     if(b.confirm!==true)agentFail('CONSENT','请确认禁用');
     if(typeof storage.execution==='function')executionFor(owner).pause();
     storage.autoUnlock(owner).disable({owner,confirm:true});
     if(vault.status().owner===addressBytes(owner).toString('hex'))lock({manual:true});
     wallets=storage.wallets();return json(res,200,await publicVault());
    }
    case '/api/lock':lock({manual:true});return json(res,200,await publicVault());
    case '/api/connections/request':return json(res,200,connections.request(session.id,b.origin,b.nonce));
    case '/api/connections/approve':if(b.confirm!==true)agentFail('CONSENT','请确认网站授权');return json(res,200,connections.approve(session.id,b.requestId));
    case '/api/rpc':{
     connections.require(session.id,b.connectionId);
     if(b.method==='status')return json(res,200,await publicVault());
     if(b.method==='disconnect'){connections.revoke(session.id,b.connectionId);return json(res,200,{disconnected:true});}
     if(b.method==='lock'){lock({manual:true});return json(res,200,{locked:true,manualLockHold:true});}
     if(b.method==='requestSetup')return json(res,200,{requiresLocalSetup:true,...(b.params?.owner?{requestedOwner:cleanOwner(b.params.owner)}:{})});
     if(b.method==='autoSignTransfer'){
      if(autoSigning||preparingSign||pendingSigns.size)agentFail('BUSY','已有签名请求处理中');
      if(suppressAutoRestore)agentFail('LOCKED','已手动锁定，自动执行已暂停');
      autoSigning=true;let ticket=null,execution=null;
      try{
       const tx=structuredClone(b.params?.transaction),ownerHex=addressBytes(b.params?.owner).toString('hex'),owner=base58FromHex41(ownerHex);
       const configured=executionPolicy(owner),site=connections.require(session.id,b.connectionId);
       // Parse actual protobuf/JSON before touching DPAPI, even when a custom signing adapter is supplied.
       inspectAgentTransfer(tx,ownerHex,{now:now()});
       await activeSigning.check(tx,ownerHex);
       execution=executionFor(owner);
       ticket=execution.reserve({txID:tx.txID,ownerHex41:ownerHex,tokenHex41:AGENT_TOKEN,...agentTransferParams(tx),siteOrigin:site.origin,feeSun:tx.raw_data.fee_limit,registry:configured.registry});
       const s=await ensureUnlocked(ownerHex,{preserveConnections:true});
       // Preserve this already-approved website connection during policy-authorized recovery.
       connections.require(session.id,b.connectionId);
       await activeSigning.check(tx,s.owner);execution.assertActive(ticket,executionPolicy(owner).registry);
       const signed=await vault.use(s.generation,key=>activeSigning.sign(tx,key));
       await activeSigning.check(tx,s.owner);execution.assertActive(ticket,executionPolicy(owner).registry);
       if(suppressAutoRestore||vault.status().generation!==s.generation)agentFail('CANCELLED','签名期间已锁定或状态变化');
       connections.require(session.id,b.connectionId);execution.finish(ticket,'SIGNED');
       return json(res,200,{signedTransaction:signed,txID:tx.txID,network:'Nile',automatic:true,broadcast:false,policyId:ticket.id});
      }catch(e){if(ticket)try{execution.finish(ticket,'FAILED_OR_UNKNOWN');}catch{}throw e;}finally{autoSigning=false;}
     }
     if(b.method!=='signTransfer')agentFail('METHOD','此权限不支持该操作');
     let s=vault.status();
     if(s.locked){
      if(suppressAutoRestore)agentFail('LOCKED','已手动锁定；本进程内不会自动解锁。请输入密码、点“按本机策略自动解锁”，或重启代理。');
      const configured=wallets.filter(w=>w.autoUnlock);
      if(configured.length===1)s=await ensureUnlocked(addressBytes(configured[0].owner).toString('hex'));
      else agentFail('LOCKED','请先在本机解锁钱包');
     }
     if(pendingSigns.size||preparingSign||autoSigning)agentFail('BUSY','已有交易等待本人确认');preparingSign=true;
     try{const tx=structuredClone(b.params?.transaction),display=await activeSigning.check(tx,s.owner);connections.require(session.id,b.connectionId);if(vault.status().generation!==s.generation)agentFail('CANCELLED','钱包授权已变化');
     const confirmationId=opaque();pendingSigns.set(confirmationId,{session:session.id,connectionId:b.connectionId,tx,display,generation:s.generation,expiresAt:now()+60000});return json(res,200,{confirmationId,display});}finally{preparingSign=false;}
    }
    case '/api/sign/cancel':{const p=pendingSigns.get(b.confirmationId);if(p?.session===session.id)pendingSigns.delete(b.confirmationId);return json(res,200,{cancelled:true});}
    case '/api/sign/approve':{
     const p=pendingSigns.get(b.confirmationId);if(!p||p.session!==session.id||p.expiresAt<=now()||b.confirm!==true)agentFail('CONFIRMATION','交易确认已失效');pendingSigns.delete(b.confirmationId);connections.require(session.id,p.connectionId);
     const expectedOwner=p.display?.from?addressBytes(p.display.from).toString('hex'):null;
     let s=vault.status();
     if(s.locked){
      if(suppressAutoRestore)agentFail('LOCKED','已手动锁定；本进程内不会自动解锁');
      if(!expectedOwner)agentFail('LOCKED','钱包已锁定');
      s=await ensureUnlocked(expectedOwner);
     }
     if(s.locked||!s.owner||(expectedOwner&&s.owner!==expectedOwner))agentFail('LOCKED','钱包已锁定或账户已变化');
     await activeSigning.check(p.tx,s.owner);
     const signed=await vault.use(vault.status().generation,key=>activeSigning.sign(p.tx,key));connections.require(session.id,p.connectionId);return json(res,200,{signedTransaction:signed,txID:p.tx.txID,network:'Nile'});
    }
    case '/api/shutdown':lock({manual:true});json(res,200,{stopped:true});setTimeout(()=>close(),50);return;
    default:agentFail('ROUTE','未知代理接口');
   }
  }catch(e){const code=typeof e.code==='string'?e.code:'AGENT_ERROR';json(res,['FORBIDDEN','HOST'].includes(code)?403:400,{code,error:['AGENT_ERROR','ERR_INVALID_ARG_TYPE','ERR_INVALID_ARG_VALUE'].includes(code)?'本机请求未完成':String(e.message).slice(0,400)});}
 });
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',resolve);});origin=`http://localhost:${server.address().port}`;
 wallets=storage.wallets();
 if(autoRestoreOnStart){
  const configured=wallets.filter(w=>w.autoUnlock);
  if(configured.length===1){try{await restoreOwner(configured[0].owner);}catch{/* leave locked; UI /api/auto-unlock can retry */}}
 }
 let resolveDone;const done=new Promise(r=>resolveDone=r);async function close(){if(stopping)return;stopping=true;clearInterval(timer);lock();job=null;sessions.clear();await new Promise(r=>server.close(r));resolveDone();}
 timer=setInterval(()=>{const current=vault.status();if(current.generation!==lastGeneration){lastGeneration=current.generation;if(current.locked){connections.clear();pendingSigns.clear();}}if(job&&job.expiresAt<=now()&&job.state!=='DONE'){job.snapshot=null;job.state='EXPIRED';job.resumeHash=null;}for(const[k,p]of pendingSigns)if(p.expiresAt<=now())pendingSigns.delete(k);poll().catch(()=>{});},pollMs);timer.unref();
 if(openOnStart)openBrowser(origin+'/');return {origin,port:server.address().port,close,done,poll,restoreOwner};
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{
  const args=process.argv.slice(2),flag=args.indexOf('--registry-config'),configFile=flag>=0?args[flag+1]:null;if(flag>=0&&!configFile)agentFail('AUTHORIZATION_CONFIG','--registry-config 需要文件路径');
  const port=Number(args.find((a,i)=>!a.startsWith('--')&&i!==flag+1)??18790);
  const chain=createChain({host:NILE_HOST,expectedChainId:AGENT_CHAIN_ID});
  const startupGate=configFile?createAgentAuthorizationGate({chain,config:normalizeAgentRegistryConfig(JSON.parse(fs.readFileSync(configFile,'utf8')))}):null;
  const agent=await startLocalWalletAgent({port,openOnStart:true,chain,startupGate});
  for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>agent.close());
  await agent.done;
 }catch(e){
  if(e.code==='EADDRINUSE'){try{const r=await fetch('http://localhost:18790/api/info',{signal:AbortSignal.timeout(1500)});const p=await r.json();if(p.product==='SyncNode Local Wallet Agent'){openSystemBrowser('http://localhost:18790/');process.exitCode=0;}else process.exitCode=2;}catch{process.exitCode=2;}}
  else{console.error(['AUTHORIZATION_CONFIG','AUTO_UNLOCK_POLICY','DPAPI'].includes(e.code)?`${e.code} ${e.message}`:'AGENT_START_FAILED');process.exitCode=2;}
 }
}
