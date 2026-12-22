const $=id=>document.getElementById(id);let csrf='',state=null,peer=null,grant=null,pendingConnection=null,pendingSignature=null,busy=false;
const fragment=new URLSearchParams(location.hash.slice(1));const resume=fragment.get('resume'),claimedOrigin=fragment.get('origin'),nonce=fragment.get('nonce');history.replaceState(null,'',location.pathname);
const message=(s,error=false)=>{$('message').textContent=s;$('message').className=error?'error':'';};
async function api(path,body){const r=await fetch(path,{method:body===undefined?'GET':'POST',credentials:'same-origin',cache:'no-store',headers:body===undefined?undefined:{'content-type':'application/json','x-csrf-token':csrf},body:body===undefined?undefined:JSON.stringify(body)});const out=await r.json();if(!r.ok)throw Object.assign(Error(out.error??'本机操作未完成'),{code:out.code});return out;}
function autoLabel(a){
 if(!a?.configured)return '';
 if(a.state==='READY'&&a.canAutoUnlock)return `；自动解锁可用（grant ${a.registry?.grantId??'?'}）`;
 if(a.state==='MANUAL_LOCK_HOLD')return '；已配置自动解锁，但本进程已手动锁定（不会自动重开；可点自动解锁或重启代理）';
 if(a.state==='CONFIGURED_AWAITING_CHAIN'||a.chainAuthorized===false)return '；已配置，尚未获得有效链上授权，不能自动解锁';
 return a.problem?`；自动解锁不可用（${a.problem}）`:'；已配置自动解锁';
}
function render(){const v=state;if(grant&&v.connections===0){grant=null;$('connected-site').hidden=true;}const auto=autoLabel(v.autoUnlock);const status=v.locked?`钱包锁定${auto||''}`:`已解锁：${v.owner}（Nile；本地签名器${auto}）`;$('wallet-state').textContent=status;const j=v.job;$('job-state').textContent=j?({WAITING_CHROME:'等待 Chrome 完全退出。保存工作后从 Chrome 菜单选择“退出”；代理会自动读取并重新打开本页。',READING:'正在读取一致密文副本…',READY:`密文已读取。请输入原密码，核对 ${j.owner} 并解锁。`,DONE:'首次配置完成。后续可密码解锁，或保存本机自动解锁封装。',CANCELLED:'配置已取消。',EXPIRED:'配置已到期，请重新读取。',ERROR:`读取未完成：${j.error}`}[j.state]??j.state):'选择已有钱包解锁，或先完成上方首次配置。';}
async function refresh(){const s=await api('/api/session');csrf=s.csrfToken;state=s;render();return s;}
async function action(fn){if(busy)return;busy=true;try{await fn();await refresh();}catch(e){message(`${e.code??'未完成'}：${e.message}`,true);}finally{busy=false;}}
function fillWallets(wallets){$('wallets').replaceChildren(new Option('请选择已配置钱包',''));for(const w of wallets)$('wallets').add(new Option(w.owner,w.owner));}
$('profiles').onclick=()=>action(async()=>{const out=await api('/api/profiles',{owner:$('owner').value.trim()});$('profile').replaceChildren(new Option('请选择钱包配置',''));for(const p of out.profiles)$('profile').add(new Option(p.label,p.profile));const matched=out.profiles.filter(p=>p.matched);if(matched.length===1)$('profile').value=matched[0].profile;else if(out.profiles.length===1)$('profile').value=out.profiles[0].profile;message(out.profiles.length?'请选择原钱包所在的浏览器配置。':'未找到 Chrome 中的 TronLink，请先在此电脑安装并创建/导入原钱包。');});
$('read').onclick=()=>action(async()=>{if(!$('read-consent').checked)throw Error('请先勾选读取授权');await api('/api/setup/read',{owner:$('owner').value.trim(),profile:$('profile').value,consent:true,replace:$('replace').checked});message('已记录读取授权。若 Chrome 仍在运行，请保存工作并完全退出 Chrome；代理会自动恢复本页。');});
$('cancel-setup').onclick=()=>action(async()=>{await api('/api/setup/cancel',{});message('配置已取消。');});
$('refresh-wallets').onclick=()=>action(async()=>fillWallets((await api('/api/wallets',{})).wallets));
$('unlock-wallet').onclick=()=>action(async()=>{const password=$('password').value;$('password').value='';const job=state?.job?.state==='READY'?state.job:null;const enable=$('enable-auto-unlock').checked;let registry;if(enable){try{registry=JSON.parse($('registry-json').value);}catch{throw Object.assign(Error('链上授权配置 JSON 无效'),{code:'AUTHORIZATION_CONFIG'});}}const out=await api('/api/unlock',{password,...(job?{jobId:job.id,consentSave:$('save-consent').checked}:{owner:$('wallets').value}),...(enable?{enableAutoUnlock:true,consentAutoUnlock:true,registry}:{ })});const a=out.autoUnlock;if(enable&&a?.configured&&!a.canAutoUnlock)message(`已解锁 ${out.owner}。本机已保存 DPAPI 封装与强制链上策略，但尚未获得有效链上授权，不能自动解锁。`);else if(enable&&a?.canAutoUnlock)message(`已解锁 ${out.owner}；链上授权有效，自动解锁可用。每笔签名仍需本机确认。`);else message(`密码解密与原地址核对通过：${out.owner}。已启用本地签名器。`);fillWallets((await api('/api/wallets',{})).wallets);});
$('auto-unlock').onclick=()=>action(async()=>{const owner=$('wallets').value||state?.owner;if(!owner)throw Error('请选择已配置钱包');const out=await api('/api/auto-unlock',{owner});if(!out.autoUnlock?.canAutoUnlock&&out.autoUnlock?.state==='CONFIGURED_AWAITING_CHAIN')throw Object.assign(Error('已配置，尚未获得有效链上授权，不能自动解锁'),{code:'AUTHORIZATION'});message(`链上授权有效，已自动解锁：${out.owner}。每笔签名仍需本机确认。`);});
$('disable-auto-unlock').onclick=()=>action(async()=>{const owner=$('wallets').value||state?.owner;if(!owner)throw Error('请选择已配置钱包');if(!confirm('禁用后将删除本机 DPAPI 封装与强制链上授权策略，且立即锁定钱包。确定？'))return;await api('/api/auto-unlock/disable',{owner,confirm:true});message('已禁用自动解锁并锁定钱包。');fillWallets((await api('/api/wallets',{})).wallets);});
$('lock').onclick=()=>action(async()=>{await api('/api/lock',{});grant=null;message('钱包已锁定，网站连接已撤销。本进程内不会自动重开；封装仍保留。重启代理后若链上授权有效才会自动解锁。');});
$('shutdown').onclick=()=>action(async()=>{if(!confirm('锁定钱包并停止本机代理？'))return;await api('/api/shutdown',{});message('代理已停止。再次使用时双击启动器。');});
function reply(id,result,error){if(peer)peer.postMessage({type:'syncnode-agent-result',nonce,id,result,error},claimedOrigin);}
$('approve-site').onclick=()=>action(async()=>{if(!pendingConnection)return;grant=await api('/api/connections/approve',{requestId:pendingConnection.requestId,confirm:true});$('connection').hidden=true;$('connected-site').hidden=false;$('connected-site').textContent='已连接网站：'+claimedOrigin;peer.postMessage({type:'syncnode-agent-approved',nonce,permissions:grant.permissions,expiresAt:grant.expiresAt},claimedOrigin);message('已授权此网站；普通签名仍逐笔确认；独立自动执行策略可取消范围内确认。');});
$('reject-site').onclick=()=>{message('已拒绝网站连接。');window.close();};
$('approve-sign').onclick=()=>action(async()=>{const p=pendingSignature;if(!p)return;try{const out=await api('/api/sign/approve',{confirmationId:p.confirmationId,confirm:true});reply(p.id,out);message('已完成本笔签名并返回给已授权网站；代理没有广播。');}catch(e){reply(p.id,null,{code:e.code,message:e.message});throw e;}finally{pendingSignature=null;$('sign').hidden=true;}});
$('reject-sign').onclick=()=>action(async()=>{const p=pendingSignature;if(!p)return;await api('/api/sign/cancel',{confirmationId:p.confirmationId});reply(p.id,null,{code:'USER_REJECTED',message:'本人取消签名'});pendingSignature=null;$('sign').hidden=true;message('已取消，不签名。');});
window.addEventListener('message',async event=>{
 if(!nonce||event.source!==window.opener||event.origin!==claimedOrigin||event.data?.nonce!==nonce)return;
 const m=event.data;
 if(m.type==='syncnode-agent-hello'&&!peer){peer=event.source;try{pendingConnection=await api('/api/connections/request',{origin:event.origin,nonce});$('site').textContent=event.origin;$('connection').hidden=false;}catch(e){message(e.message,true);}return;}
 if(m.type!=='syncnode-agent-rpc'||typeof m.id!=='string'||m.id.length>100)return;
 if(!grant){reply(m.id,null,{code:'CONNECTION',message:'授权已失效，请在网站重新连接本机代理'});return;}
 if(pendingSignature||busy){reply(m.id,null,{code:'BUSY',message:'已有操作等待本人完成'});return;}
 busy=true;try{const out=await api('/api/rpc',{connectionId:grant.connectionId,method:m.method,params:m.params});if(m.method==='signTransfer'){pendingSignature={id:m.id,...out};$('terms').textContent=JSON.stringify(out.display,null,2);$('sign').hidden=false;$('sign').scrollIntoView({behavior:'smooth'});}else{reply(m.id,out);if(m.method==='requestSetup'){if(out.requestedOwner)$('owner').value=out.requestedOwner;$('setup').scrollIntoView({behavior:'smooth'});message('请在本机完成首次配置。若需退出 Chrome，配置后请在网站重新连接。');}if(['lock','disconnect'].includes(m.method))grant=null;}}catch(e){reply(m.id,null,{code:e.code??'AGENT_ERROR',message:e.message});}finally{busy=false;refresh().catch(()=>{});}
});
async function initialize(){
 await refresh();fillWallets((await api('/api/wallets',{})).wallets);
 if(resume){try{await api('/api/setup/resume',{token:resume});await refresh();message('密文已安全读取，请输入原密码完成配置。');}catch{message('恢复链接已过期或代理已重启，请重新选择原钱包并授权读取；已有钱包仍可直接解锁。',true);}}
 else {if(fragment.get('owner'))$('owner').value=fragment.get('owner');message('代理已就绪。首次配置请选择原钱包；已有钱包可直接密码解锁。');}
 if(location.pathname==='/connect'&&window.opener&&claimedOrigin&&nonce)window.opener.postMessage({type:'syncnode-agent-ready',nonce},claimedOrigin);
}
initialize().catch(()=>message('无法初始化代理，请重新启动代理后刷新本页。',true));
setInterval(()=>{if(!busy)refresh().catch(()=>message('本机代理已停止或连接中断。',true));},2000);

function executionOwner(){const owner=$('wallets').value||state?.owner;if(!owner)throw Error('请选择已配置钱包');return owner;}
$('execution-status').onclick=()=>action(async()=>{$('execution-state').textContent=JSON.stringify(await api('/api/execution/status',{owner:executionOwner()}),null,2);});
$('execution-pause').onclick=()=>action(async()=>{$('execution-state').textContent=JSON.stringify(await api('/api/execution/pause',{owner:executionOwner()}),null,2);message('自动执行已暂停，重启不会恢复；重新配置需要本机明确确认。');});
$('execution-enable').onclick=()=>action(async()=>{
 const policy={siteOrigin:$('execution-origin').value.trim(),recipient:$('execution-recipient').value.trim(),maxPerTransfer:$('execution-per').value.trim(),maxTotal:$('execution-total').value.trim(),maxCount:Number($('execution-count').value),maxFeeSun:Number($('execution-fee').value),expiresAt:Date.now()+Number($('execution-hours').value)*3600000};
 if(!$('execution-consent').checked)throw Error('请勾选自动签名授权');
 if(!confirm(`允许 ${policy.siteOrigin} 向 ${policy.recipient} 自动签名？单笔 ${policy.maxPerTransfer}、累计 ${policy.maxTotal} 最小单位，最多 ${policy.maxCount} 笔；网站可广播已签交易。重新配置会重新授予额度。`))return;
 $('execution-state').textContent=JSON.stringify(await api('/api/execution/configure',{owner:executionOwner(),policy,confirm:true}),null,2);message('自动签名策略已保存；仅匹配策略的 autoSignTransfer 请求免逐笔确认。代理不广播。');
});
