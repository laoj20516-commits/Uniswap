import {connectTronLink} from './tronlink.mjs';
import {backupDigest} from './migration.mjs';
import {createCustodyContinuation} from './custody-continuation.mjs';
import {depositKeystore} from './shared/deposit-client.js';
import {readChosenV3} from './shared/v3-file.js';
import {validateV3,matchesExpectedOwner} from './shared/keystore-v3.js';
const $=id=>document.getElementById(id);
const busy=new Set();
let token=null,provider=null,generation=0,timer=null,context=null,request=null,next=null,detach=()=>{};
const canonical=value=>value===null||typeof value!=='object'?JSON.stringify(value):Array.isArray(value)?'['+value.map(canonical).join(',')+']':'{'+Object.keys(value).sort().map(key=>JSON.stringify(key)+':'+canonical(value[key])).join(',')+'}';
function reset(){const oldToken=token;if(oldToken){void fetch('/api/account-vault/lock',{method:'POST',headers:{authorization:'Bearer '+oldToken,'content-type':'application/json'},body:'{}',keepalive:true}).catch(()=>{});void fetch('/api/session',{method:'DELETE',headers:{authorization:'Bearer '+oldToken},keepalive:true}).catch(()=>{});}generation++;token=null;provider=null;context=null;request=null;next=null;clearInterval(timer);timer=null;$('password').value='';$('file').value='';$('handoff-consent').checked=false;$('consent').checked=false;$('consent').disabled=true;for(const id of ['begin','unlock','lock','cancel','handoff'])$(id).disabled=true;$('report').textContent='';$('plan').textContent='';$('owner').textContent='会话已停止，请重新连接';detach();detach=()=>{};}
async function api(route,method='GET',body){
 const session=token,gen=generation;
 const response=await fetch('/api'+route,{method,cache:'no-store',headers:{...(session?{authorization:'Bearer '+session}:{}),...(body?{'content-type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});
 const data=await response.json();if(generation!==gen||token!==session)throw Error('账户会话已改变');
 if(!response.ok)throw Error(data.code||data.error||'请求失败');return data;
}
async function refresh(){const status=await api('/account-vault/status');$('report').textContent=JSON.stringify(status,null,2);$('begin').disabled=Boolean(context)||status.configured||!status.backupReady||!status.migrationAvailable;$('unlock').disabled=!status.configured;$('lock').disabled=!status.configured;$('handoff').disabled=status.configured;for(const id of busy)$(id).disabled=true;return status;}
function action(id,work){$(id).onclick=async()=>{if(busy.has(id))return;busy.add(id);$(id).disabled=true;try{await work();}catch(error){$('status').textContent=error.message;}finally{busy.delete(id);if(id==='connect')$(id).disabled=false;else if(token)await refresh().catch(()=>{});}};}
action('connect',async()=>{
 reset();const gen=generation;
 provider=await connectTronLink(window);if(gen!==generation)throw Error('会话已停止');
 const wallet=provider;detach=wallet.observeChanges(()=>{reset();$('status').textContent='钱包账户或网络改变，已停止本次操作';});
 const challenge=await api('/session/challenge','POST',{owner:wallet.owner});
 const signature=await wallet.signMessage(challenge.message);if(gen!==generation)throw Error('会话已停止');
 const session=await api('/session','POST',{id:challenge.id,signatures:[signature]});token=session.token;
 $('owner').textContent=wallet.owner;await refresh();$('status').textContent='已验证当前 Owner；仅显示本账户密钥库。';
});
action('begin',async()=>{
 const status=await refresh(),deviceId=$('device').value.trim();
 if(!/^[0-9a-f]{64}$/.test(deviceId))throw Error('请输入本账户已绑定的 deviceId');
 const result=await api('/account-vault/migration/options','POST',{deviceId,backupHash:status.backupHash});
 context=result.migration;request=result.deviceRequestId;const captured=context,gen=generation;
 $('plan').textContent=JSON.stringify(result.plan,null,2);$('consent').checked=false;$('consent').disabled=false;$('cancel').disabled=false;
 next=createCustodyContinuation({isCurrent:()=>context===captured&&generation===gen&&captured.expiresAt>Date.now(),isConsented:()=>$('consent').checked,
  isApproved:async()=>(await api('/account-vault/migration/'+captured.id+'/device/'+encodeURIComponent(request))).approved,
  commit:async()=>{
   const consent={migrationId:captured.id,intentHash:await backupDigest(canonical(captured)),consentToServerCustody:true,scope:'INITIALIZE_ONLY_NO_TRANSACTION'};
   if(context!==captured||generation!==gen||!$('consent').checked)throw Error('托管同意已失效');
   await api('/account-vault/migration/'+captured.id+'/commit','POST',{consent,deviceRequestId:request});
   clearInterval(timer);timer=null;context=null;next=null;$('consent').checked=false;$('consent').disabled=true;$('cancel').disabled=true;
   await refresh();$('status').textContent='本账户初始化完成，请单独解锁。';
  }});
 clearInterval(timer);timer=setInterval(()=>{if(next)void next().catch(error=>{$('status').textContent=error.message;clearInterval(timer);timer=null;});},2500);
 $('status').textContent='请审阅并同意本次托管方案，在绑定手机上单独批准 DeviceApproval。';
});
action('handoff',async()=>{
 const gen=generation,session=token;
 try{
  if(!$('handoff-consent').checked)throw Error('请先明确同意本次加密交接');
  const status=await refresh(),text=await readChosenV3($('file').files?.[0]);
  const meta=validateV3(text);
  if(meta.address&&!matchesExpectedOwner(meta.address,{hex41:status.owner,base58:provider.owner}))throw Error('V3 声明地址不属于当前 Owner');
  const backupHash=await backupDigest(text),password=$('password').value;
  if(!password)throw Error('请输入所选 V3 的密码');
  if(gen!==generation||session!==token||!$('handoff-consent').checked)throw Error('交接授权已失效');
  await depositKeystore({workflowOrigin:location.origin,keystore:text,password,backupHash,accountToken:session});
  if(gen!==generation||session!==token)return;
  $('status').textContent='本账户 V3 已核验并加密交接；下一步准备独立托管方案。';
 }finally{$('password').value='';$('file').value='';$('handoff-consent').checked=false;}
});
$('consent').onchange=()=>{if(next)void next().catch(error=>{$('status').textContent=error.message;});};
action('cancel',async()=>{const id=context?.id;context=null;next=null;clearInterval(timer);timer=null;$('consent').checked=false;$('consent').disabled=true;$('cancel').disabled=true;if(id)await api('/account-vault/migration/'+id,'DELETE',{});$('status').textContent='已取消；已提交的初始化不会由网页取消回滚。';});
action('unlock',async()=>{try{await api('/account-vault/unlock','POST',{password:$('password').value});$('status').textContent='本账户已解锁；未签署交易。';}finally{$('password').value='';}});
action('lock',async()=>{await api('/account-vault/lock','POST',{});$('status').textContent='本账户已锁定。';});
window.addEventListener('pagehide',()=>{reset();});
