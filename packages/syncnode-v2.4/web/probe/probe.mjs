const $=id=>document.getElementById(id);
const decode=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
const encode=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
let run=null,assertOptions=null,walletMessage=null;
// The access token arrives in the link fragment (never sent in a request line) and is kept in memory only.
const accessToken=new URLSearchParams(location.hash.slice(1)).get('t')||'';
if(accessToken)history.replaceState(null,'',location.pathname);
async function api(route,body){const r=await fetch('/probe/api'+route,{method:'POST',headers:{'content-type':'application/json','x-probe-token':accessToken},body:JSON.stringify(body)});const data=await r.json();if(!r.ok)throw Object.assign(Error((data.code?data.code+'：':'')+(data.detail||data.error)),{code:data.code});return data;}
// Only the length and SHA-256 of the PRF output leave the phone; the bytes are zeroed right after hashing.
async function prfReport(buffer){
 if(!buffer)return {length:0};
 const bytes=new Uint8Array(buffer),digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));const out={length:bytes.length,digest:[...digest].map(b=>b.toString(16).padStart(2,'0')).join('')};
 bytes.fill(0);return out;
}
const LABELS={webauthnRegistration:'WebAuthn 注册（服务器验证）',userVerification:'用户验证 UV（Face ID / 指纹 / 锁屏密码）',es256:'ES256 公钥（KeyVault 要求）',prfEnabled:'PRF 扩展已启用',
 prfSameCredentialAndInput:'两次 PRF 来自同一凭据、同一输入，且凭据已由服务器验证',prf32Stable:'PRF 32 字节且两次一致（KeyVault 解锁所需）',originAndRpId:'Origin 与 RP ID 为正式域名',walletSignature:'同一页面钱包签名有效',walletIsA:'签名恢复地址是原钱包 A'};
function show(report){
 $('report').textContent=JSON.stringify(report,null,2);
 const v=report.verdict,line=(ok,text)=>{const li=document.createElement('li');li.className=ok===true?'ok':ok===false?'bad':'na';li.textContent=`${ok===true?'通过':ok===false?'未通过':'未测'} · ${text}`;return li;};
 $('summary').replaceChildren(...Object.entries(report.conclusion).map(([k,ok])=>line(ok,LABELS[k]||k)),line(v.passkeyPrfReady,'结论：本浏览器 Passkey + PRF 满足要求'),line(report.wallet?v.walletReady:null,'结论：本浏览器钱包签名满足要求（A：'+(report.expectedOwner||'未配置')+'）'));
}
// A run lives 15 minutes on the server. Reloading cannot recover (the token was removed from the address bar), so an
// expired run is replaced in place.
function action(name,fn){$(name).addEventListener('click',async()=>{$(name).disabled=true;try{await fn();}catch(e){
 if(e?.code==='PROBE_RUN_UNKNOWN'){run=null;assertOptions=null;walletMessage=null;await prepare();$('status').textContent=prepared?'本轮测试已超过 15 分钟失效，已重新准备，请从 1 重新开始':'本轮测试已失效，且无法重新连接探测服务';return;}
 $('status').textContent='失败：'+(e?.name&&e.name!=='Error'?e.name+'：':'')+String(e?.message||e).slice(0,200);}finally{$(name).disabled=false;}});}

const environment={userAgent:navigator.userAgent,secureContext:window.isSecureContext,publicKeyCredential:typeof window.PublicKeyCredential==='function',
 tronInjected:Boolean(window.tron),tronLinkInjected:Boolean(window.tronLink),tronWebInjected:Boolean(window.tronWeb)};
const CEREMONY_MS=120000;
const CEREMONY_NAMES=new Set(['NotAllowedError','AbortError','TimeoutError','NotSupportedError','InvalidStateError','SecurityError','TypeError']);
function ceremonyFault(error,timedOut){
 const name=CEREMONY_NAMES.has(error?.name)?error.name:'UnknownError';
 if(timedOut||name==='TimeoutError')return {stage:'ceremony-timeout',name:name==='TimeoutError'?name:'AbortError'};
 if(name==='NotAllowedError'||name==='AbortError')return {stage:'ceremony-cancelled',name};
 if(name==='NotSupportedError'||name==='InvalidStateError'||name==='SecurityError'||name==='TypeError')return {stage:'ceremony-unavailable',name};
 return {stage:'ceremony-unavailable',name};
}
function ceremonyStatus(fault){
 const where=environment.inAppBrowser?'当前页面在应用内浏览器中打开。':'';
 if(fault.stage==='ceremony-timeout')return where+'系统凭据界面超过 2 分钟没有完成。可以再点 1，在当前浏览器重试；也可以把下面的链接粘贴到 Safari 或 Chrome。';
 if(fault.stage==='ceremony-cancelled')return where+'注册停在系统凭据界面（'+fault.name+'）。提供程序的 PIN 和生物识别由系统负责。可以再点 1 重试；如果键盘无法输入，用 Safari 或 Chrome 打开同一链接。';
 return where+'这个浏览器没有完成 WebAuthn 注册（'+fault.name+'）。可以再点 1，或改用 Safari / Chrome。';
}
function systemBrowserURL(){return location.origin+'/probe/#t='+accessToken;}
$('system-browser').addEventListener('click',async()=>{
 const url=systemBrowserURL();
 try{await navigator.clipboard.writeText(url);$('handoff').textContent='';$('status').textContent='链接已复制。在 Safari 或 Chrome 的地址栏粘贴打开。';}
 catch{$('handoff').textContent=url;$('status').textContent='请长按下面的链接，复制到 Safari 或 Chrome。';}
});
// Some browsers never settle these capability queries; a missing answer is recorded as unknown.
const within=(promise,ms=2000)=>Promise.race([promise,new Promise(r=>setTimeout(()=>r(undefined),ms))]);
try{environment.platformAuthenticator=await within(PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable());}catch{}
try{environment.conditionalMediation=await within(PublicKeyCredential.isConditionalMediationAvailable?.());}catch{}
try{if(typeof PublicKeyCredential.getClientCapabilities==='function')environment.clientCapabilities=await within(PublicKeyCredential.getClientCapabilities());}catch{}
environment.inAppBrowser=/ChatGPT|Instagram|FBAN|FBAV|Line\/|MicroMessenger|TikTok|Musical\.ly|Snapchat/i.test(navigator.userAgent)||(/iPhone|iPad|iPod/.test(navigator.userAgent)&&!/Safari\//.test(navigator.userAgent)&&!/CriOS\/|FxiOS\/|EdgiOS\//.test(navigator.userAgent));
$('env').textContent=`安全上下文：${environment.secureContext?'是':'否'} · WebAuthn：${environment.publicKeyCredential?'有':'无'} · 平台认证器：${environment.platformAuthenticator?'可用':'不可用/未知'} · PRF 能力声明：${environment.clientCapabilities?.['extension:prf']===true?'有':environment.clientCapabilities?'无':'浏览器未提供'} · 钱包注入：${environment.tronInjected||environment.tronLinkInjected||environment.tronWebInjected?'有':'无'} · 页面：${environment.inAppBrowser?'应用内浏览器':'系统或独立浏览器'}`;

// Options are fetched ahead of the tap: Safari requires create()/get() to run directly from the user gesture.
let prepared=null;
const prepare=async()=>{prepared=null;try{prepared=await api('/start',{environment});}catch(e){$('status').textContent='无法连接探测服务：'+e.message;}};
await prepare();if(prepared)$('status').textContent='已就绪，先点 1';
action('register',async()=>{
 if(!environment.secureContext||!navigator.credentials?.create)throw Error('此浏览器没有安全上下文或不支持 WebAuthn 注册');
 if(!prepared){await prepare();throw Error('注册参数已重新获取，请再点一次 1');}
 const started=prepared;prepared=null;run=started.id;walletMessage=started.walletMessage;assertOptions=null;
 const o=started.options;
 const publicKey={...o,challenge:decode(o.challenge),user:{...o.user,id:decode(o.user.id)},excludeCredentials:(o.excludeCredentials||[]).map(c=>({...c,id:decode(c.id)})),extensions:{...o.extensions,prf:{eval:{first:decode(o.extensions.prf.eval.first)}}}};
 $('status').textContent='系统会打开当前的 Passkey 提供程序。若 PIN 键盘无法输入，点「用系统浏览器继续」。';
 const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),CEREMONY_MS);let c;
 try{c=await navigator.credentials.create({publicKey,signal:controller.signal});}
 catch(error){
  const fault=ceremonyFault(error,controller.signal.aborted);
  const out=await api(`/${run}/ceremony`,fault);
  prepared={id:run,options:out.options,walletMessage};show(out.report);
  throw Object.assign(Error(ceremonyStatus(fault)),{name:fault.name});
 }
 finally{clearTimeout(timer);}
 if(!c)throw Error('注册已取消');
 const ext=c.getClientExtensionResults?.()||{},r=c.response;
 const response={id:c.id,rawId:encode(c.rawId),type:c.type,response:{clientDataJSON:encode(r.clientDataJSON),attestationObject:encode(r.attestationObject),transports:typeof r.getTransports==='function'?r.getTransports():[]},clientExtensionResults:{prf:{enabled:ext.prf?.enabled===true}},...(c.authenticatorAttachment?{authenticatorAttachment:c.authenticatorAttachment}:{})};
 const out=await api(`/${run}/register`,{response,prfAtCreate:await prfReport(ext.prf?.results?.first)});
 if(!out.report.registration?.verified){
  const retry=await api(`/${run}/ceremony`,{stage:'server-rejected',name:'UnknownError'});
  prepared={id:run,options:retry.options,walletMessage};show(retry.report);
  $('status').textContent='服务器未接受这次注册。已换一张新挑战，可以再点 1。';
  return;
 }
 assertOptions=out.options||null;show(out.report);
 $('status').textContent='注册已由服务器验证。现在点 2，连续做两次';
});

action('assert',async()=>{
 if(!run||!assertOptions)throw Error('请先完成第 1 步注册');
 const o=assertOptions;
 const publicKey={...o,challenge:decode(o.challenge),allowCredentials:o.allowCredentials.map(c=>({...c,id:decode(c.id)})),extensions:{prf:{eval:{first:decode(o.extensions.prf.eval.first)}}}};
 const c=await navigator.credentials.get({publicKey});if(!c)throw Error('认证已取消');
 const r=c.response,prf=await prfReport(c.getClientExtensionResults?.()?.prf?.results?.first);
 const response={id:c.id,rawId:encode(c.rawId),type:c.type,response:{clientDataJSON:encode(r.clientDataJSON),authenticatorData:encode(r.authenticatorData),signature:encode(r.signature),...(r.userHandle?{userHandle:encode(r.userHandle)}:{})},clientExtensionResults:{}};
 const out=await api(`/${run}/assert`,{response,prf});assertOptions=out.options;show(out.report);
 const n=out.report.assertions.length,last=out.report.assertions[n-1];
 $('status').textContent=`第 ${n} 次认证：${last.verified?'服务器验证通过':'服务器未通过'}，PRF ${last.prfLength?last.prfLength+' 字节':'未返回'}${n<2?'。请再点一次 2':'。可点 3（钱包浏览器）或 4'}`;
});

action('wallet',async()=>{
 if(!run||!walletMessage)throw Error('请先完成第 1 步');
 if(window.tron?.request)await window.tron.request({method:'eth_requestAccounts'});else if(window.tronLink?.request)await window.tronLink.request({method:'tron_requestAccounts'});
 const w=window.tron?.tronWeb||window.tronWeb||window.tronLink?.tronWeb;if(!w?.trx?.signMessageV2)throw Error('此浏览器没有注入 TRON 钱包；系统浏览器可跳过此步');
 const signature=await w.trx.signMessageV2(walletMessage);
 const out=await api(`/${run}/wallet`,{signature});show(out.report);
 const result=out.report.wallet;
 $('status').textContent=!result.verified?'钱包签名未通过验证':result.isA?`钱包签名已验证，恢复地址是原钱包 A：${result.address}`:`钱包签名有效，但恢复地址 ${result.address} 不是原钱包 A（${out.report.expectedOwner}）`;
});

action('finish',async()=>{
 if(!run)throw Error('请先完成第 1 步');
 const out=await api(`/${run}/finish`,{});show(out.report);
 $('status').textContent=out.saved?`报告已保存到服务器：${out.saved.fileName}`:'报告已生成（服务器未配置保存目录）';
});
