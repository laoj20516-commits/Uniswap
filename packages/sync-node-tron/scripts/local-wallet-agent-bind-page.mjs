import {AGENT_BIND,inspectAgentBind,inspectSignedAgentBind}from './agent-bind-core.mjs';
import {chainIdFromGenesisBlockId}from './gov-core.mjs';
const $=id=>document.getElementById(id),ethers=globalThis.ethers;
let csrf='',plan=null,result=null,busy=false,epoch=0;
const txCheck=globalThis.TronWeb?.utils?.transaction?.txCheck??globalThis.TronWeb?.TronWeb?.utils?.transaction?.txCheck;
const say=(s,error=false)=>{$('message').textContent=s;$('message').className=error?'error':'';};
async function api(p,b){const r=await fetch(p,{method:b===undefined?'GET':'POST',credentials:'same-origin',cache:'no-store',headers:b===undefined?undefined:{'content-type':'application/json','x-csrf-token':csrf},body:b===undefined?undefined:JSON.stringify(b)});const o=await r.json();if(!r.ok)throw Error(o.error??'本机请求失败');return o;}
function controls(){$('prepare').disabled=busy;$('source').disabled=busy;$('sign').disabled=busy||!plan||!$('consent').checked;$('download').disabled=!result;const local=$('source').value==='KEYVAULT';$('password-box').hidden=!local;$('import-note').hidden=!local;$('source-note').textContent=local?'本机从已主动导入的KeyVault恢复原A密钥，仅签固定绑定；不会启用转账权限。':'原私钥留在TronLink；连接时必须选择原A，并使用Nile网络。';}
async function action(fn){if(busy)return;busy=true;controls();try{await fn();}catch(e){say(e.message,true);}finally{busy=false;controls();}}
async function invalidate(){epoch++;plan=null;result=null;$('password').value='';$('consent').checked=false;$('plan').textContent='待签计划已清除';$('result').textContent='尚未签名';controls();await api('/api/bind/cancel',{});}
$('source').onchange=()=>action(async()=>{await invalidate();say('已切换来源，请重新准备。');});
$('consent').onchange=controls;
$('prepare').onclick=()=>action(async()=>{plan=null;result=null;$('password').value='';$('consent').checked=false;$('result').textContent='尚未签名';if($('source').value==='TRONLINK')await wallet(true);plan=await api('/api/bind/prepare',{source:$('source').value});$('plan').textContent=JSON.stringify(plan.display,null,2);say('绑定范围与链上状态通过检查。尚未签名；请核对并勾选确认。');});
$('cancel').onclick=async()=>{try{await invalidate();say('已取消；服务不广播。已返回的签名无法撤回。');}catch(e){say(e.message,true);}};
async function wallet(connect=false){if(!window.tronLink||!window.tronWeb)throw Error('请安装或启用TronLink');if(connect){const reply=await window.tronLink.request({method:'tron_requestAccounts'});if(Number(reply?.code)!==200)throw Error('TronLink未同意连接或仍锁定');}const tw=window.tronWeb;if(!tw.ready||tw.defaultAddress?.base58!==AGENT_BIND.owner)throw Error('TronLink当前账户不是本轮A');const genesis=await tw.trx.getBlockByNumber(0);if(chainIdFromGenesisBlockId(genesis?.blockID)!==AGENT_BIND.chainId)throw Error('TronLink当前网络不是Nile');return tw;}
$('sign').onclick=()=>action(async()=>{
 if(!plan||!$('consent').checked)throw Error('先准备并明确确认');const p=plan,start=epoch;plan=null;
 inspectAgentBind(ethers,p.transaction,{txCheck});
 if(p.source==='TRONLINK'){
  const tw=await wallet();if(start!==epoch)throw Error('账户或网络已变化，请重新准备');inspectAgentBind(ethers,p.transaction,{txCheck});
  const signed=await tw.trx.sign(structuredClone(p.transaction));
  if(start!==epoch)throw Error('签名期间账户或网络变化；不提交结果');await wallet();
  inspectSignedAgentBind(ethers,p.transaction,signed,{txCheck});
  result=await api('/api/bind/check-signed',{planId:p.planId,signedTransaction:signed,confirm:true});
 }else{
  const password=$('password').value;$('password').value='';
  result=await api('/api/bind/sign-local',{planId:p.planId,password,confirm:true});
  inspectSignedAgentBind(ethers,p.transaction,result.signedTransaction,{txCheck});
 }
 if(start!==epoch){result=null;throw Error('签名期间已取消；不显示结果');}
 $('result').textContent=JSON.stringify(result,null,2);say('仅完成本笔签名，未广播；grant和自动策略未启用。');
});
$('download').onclick=()=>{if(!result)return;const url=URL.createObjectURL(new Blob([JSON.stringify(result,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='agent-bind-signed-'+result.txID+'.json';a.click();URL.revokeObjectURL(url);};
window.addEventListener('message',event=>{if(event.source!==window||event.origin!==location.origin)return;const a=event.data?.message?.action;if(['accountsChanged','setAccount','setNode','connect','disconnect'].includes(a)){epoch++;plan=null;$('password').value='';controls();}});
window.addEventListener('pagehide',()=>{epoch++;plan=null;result=null;$('password').value='';});
(async()=>{const s=await api('/api/session');csrf=s.csrfToken;$('scope').textContent=JSON.stringify(AGENT_BIND,null,2);controls();say('密钥来源入口已就绪；没有自动签名或广播。');})().catch(e=>say(e.message,true));
