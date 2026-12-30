import {connectTronLink} from './tronlink.mjs?rev=autorun-v1';
import {connectNativeWalletConnect,createWalletConnectionLock} from './walletconnect-native.mjs?rev=mobile-launch-v1';
import {connectWalletConnect} from './walletconnect.mjs?rev=desktop-scan-v6';
import {discoverTronWallets} from './wallet-discovery.mjs?rev=autorun-v1';
import {inspectWallet} from './wallet-inspect.mjs?rev=autorun-v1';
let stopWalletEvents=()=>{};
import {backupDigest} from './migration.mjs?rev=autorun-v1';
import {createCustodyContinuation} from './custody-continuation.mjs?rev=autorun-v1';
import {
  consumeWorkflowAutorun,
  setPresetWcPairId,
  takePresetWcPairId,
} from './workflow-autorun.mjs?rev=autorun-v3';
import {fetchDesktopPipeline,renderDesktopPipeline,runCurrentDesktopStep} from './desktop-pipeline.mjs?rev=desktop-v11';
import {refreshDelegatedStatus,createDelegatedPlan,confirmDelegatedPlan} from './delegated-exec.mjs?rev=desktop-v10';
let migrationContext=null,migrationDeviceRequestId=null,unlockToken=null,unlockExpiresAt=null,unlockTimer=null;
const $=id=>document.getElementById(id);let token=null,provider=null,current=null,last={};
const SESSION_KEY='syncnode-v25-session';
const WALLET_LOGOUT_KEY='syncnode-v25-wallet-logout';
let walletAutoAttachPaused=false;
try{walletAutoAttachPaused=sessionStorage.getItem(WALLET_LOGOUT_KEY)==='1';}catch{}
let walletSessionTimer;
let walletSendReview=null,walletSendTimer,walletSendRevision=0;
let transferInFlight=false;
function showWalletAccount(session){
 clearTimeout(walletSessionTimer);
 const valid=Boolean(session?.token&&session.owner&&session.expiresAt>Date.now());
 $('wallet-topbar').hidden=!valid;
 if(!valid){
  $('wallet-menu').open=false;
  $('wallet-session-detail').open=false;
  $('wallet-send').open=false;
  resetWalletSend();
  $('wallet-send-form').reset();
  $('wallet-send-result').textContent='';
  $('wallet-menu-feedback').hidden=true;
  $('wallet-menu-feedback').textContent='';
  $('wallet-menu-short').textContent='';
  $('wallet-menu-address').textContent='';
  return;
 }
 $('wallet-menu-short').textContent=session.owner.slice(0,7)+'…'+session.owner.slice(-5);
 $('wallet-menu-address').textContent=session.owner;
 $('wallet-menu-expires').textContent=new Date(session.expiresAt).toLocaleString();
 $('wallet-menu-status').textContent=provider?.signMessage ? '已连接 · Owner 会话已验证' : 'Owner 会话已验证 · 钱包通道待接入';
 walletSessionTimer=setTimeout(()=>{if(token===session.token)walletChanged();},session.expiresAt-Date.now());
}
$('wallet-menu').addEventListener('toggle',()=>{
 if(!$('wallet-menu').open)return;
 const permissions=provider?.permissions;
 $('wallet-menu-address-permission').textContent=permissions?.readAddress?'允许获取当前钱包地址':'当前账户地址已通过 Owner 登录验证';
 const signing=permissions ? [
  permissions.requestMessageSignature?'登录消息':null,
  permissions.requestTransactionSignature?'交易':null,
 ].filter(Boolean) : null;
 $('wallet-menu-sign-permission').textContent=signing
  ? (signing.length?'允许向当前钱包请求签名（'+signing.join('、')+'）':'当前会话未批准签名请求')
  : '签名请求由钱包确认';
});
$('wallet-menu').addEventListener('keydown',event=>{
 if(event.key==='Escape'&&$('wallet-menu').open){
  $('wallet-menu').open=false;
  $('wallet-menu-trigger').focus();
 }
});
function walletMenuFeedback(message){
 const element=$('wallet-menu-feedback');
 element.textContent=message;
 element.hidden=false;
}
$('wallet-menu-copy').addEventListener('click',async()=>{
 try{
  await navigator.clipboard.writeText($('wallet-menu-address').textContent);
  walletMenuFeedback('地址已复制');
 }catch{
  walletMenuFeedback('无法访问剪贴板，可以选中上方地址后复制');
 }
});
$('wallet-menu-logout').addEventListener('click',async()=>{
 const activeToken=token;
 if(!activeToken)return;
 const button=$('wallet-menu-logout');
 button.disabled=true;
 try{
  await api('/session',{method:'DELETE'});
  if(token===activeToken){
   walletAutoAttachPaused=true;
   try{sessionStorage.setItem(WALLET_LOGOUT_KEY,'1');}catch{}
   walletChanged(true);
   $('wallet').textContent='已退出 Owner 登录';
   $('connect-wc').focus();
  }
 }catch(error){
  if(token===activeToken)walletMenuFeedback(error.message||'退出登录失败，请重试');
 }finally{button.disabled=false;}
});
function persistWalletSession(session){
 showWalletAccount(session);
 if(session?.token)walletAutoAttachPaused=false;
 try{
  if(!session?.token){sessionStorage.removeItem(SESSION_KEY);return;}
  sessionStorage.removeItem(WALLET_LOGOUT_KEY);
  sessionStorage.setItem(SESSION_KEY,JSON.stringify({
   token:session.token,
   owner:session.owner||'',
   expiresAt:session.expiresAt||0,
  }));
 }catch{/* ignore */}
}
function readPersistedWalletSession(){
 try{
  const saved=JSON.parse(sessionStorage.getItem(SESSION_KEY)||'null');
  if(!saved?.token||!saved.expiresAt||saved.expiresAt<=Date.now())return null;
  return saved;
 }catch{return null;}
}
function fillDelegatedRecipient(ownerB58){
 const rec=$('delegated-recipient');
 if(!rec||rec.value.trim())return;
 if(typeof ownerB58==='string'&&/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(ownerB58))rec.value=ownerB58;
}
let pendingTransfer=null;
try{pendingTransfer=JSON.parse(sessionStorage.getItem('syncnode-v25-intent')||'null');}catch{pendingTransfer=null;}
const clearIntent=()=>{pendingTransfer=null;sessionStorage.removeItem('syncnode-v25-intent');};
if(pendingTransfer&&typeof pendingTransfer.workflow==='string'&&pendingTransfer.terms){$('workflow').value=pendingTransfer.workflow;$('recipient').value=pendingTransfer.terms.recipient||'';$('amount').value=pendingTransfer.terms.amount||'';$('fee').value=pendingTransfer.terms.feeLimitSun||'';$('status').textContent='有未决转账，请连接原账户并核对；不会自动重发';}
const show=result=>{last=result;$('result').textContent=JSON.stringify(result,null,2);$('status').textContent=result.dryRun===true||result.status==='DRY_RUN'?'DRY_RUN（仅校验，未广播）':result.state||result.status||'已返回结果';};
async function api(route,{method='GET',body}={}){const requestToken=token;const r=await fetch('/api'+route,{method,headers:{...(body?{'content-type':'application/json'}:{}),...(requestToken?{authorization:'Bearer '+requestToken}:{})},body:body?JSON.stringify(body):undefined});const data=await r.json();if(!r.ok){if(r.status===401&&token===requestToken){walletChanged();persistWalletSession(null);$('wallet').textContent='会话失效，请重新连接';}throw Object.assign(Error(data.detail||data.error),{status:r.status});}return data;}
const id=()=>{const v=$('workflow').value.trim();if(!v)throw Error('请先准备计划或填写工作流 ID');return encodeURIComponent(v);};
const live=()=>{const yes=$('live').checked;if(yes&&!runtime?.broadcastEnabled)throw Error('当前服务端未启用真实广播，只可 dry-run');return yes;};
const workflowStorageKey=owner=>'syncnode-v25-workflow:'+owner;
function rememberWorkflow(owner,workflowId){
 if(!owner||!workflowId)return;
 try{sessionStorage.setItem(workflowStorageKey(owner),workflowId);}catch{}
}
function restoreWorkflowId(owner){
 if(!owner||$('workflow').value.trim())return;
 try{$('workflow').value=sessionStorage.getItem(workflowStorageKey(owner))||'';}catch{}
}
const take=(row,{refreshWalletSend=true}={})=>{current=row;$('workflow').value=row.id;rememberWorkflow($('owner').value,row.id);$('plan').textContent=JSON.stringify(row.plan,null,2);$('key-custody').textContent=custodyLine(row.plan?.keyCustody);$('backup-check').textContent=backupLine(row.plan?.backupCompatibility);$('reviewed').checked=false;show(row);if(refreshWalletSend&&$('wallet-menu').open&&$('wallet-send').open)scheduleWalletSendReview();};
function action(name,fn){$(name).addEventListener('click',async()=>{$(name).disabled=true;try{await fn();}catch(e){$('status').textContent=e.message;}finally{$(name).disabled=false;}});}
let runtime;
try{runtime=await api('/status');$('runtime').textContent=`${runtime.evidenceMode==='LOCAL_FIXTURE'?'本地夹具（非链上验收） · ':''}Nile · ${runtime.broadcastEnabled?'允许明确批准后的提交':'广播关闭 / dry-run'} · 签名器 ${runtime.signerReady?'已配置':'未配置'} · WalletConnect ${runtime.walletConnect?.enabled?'已启用':'未配置 projectId'} · R5.35 口令解锁`;$('signer').value=runtime.signerDisplayAddress||runtime.signerAddress||'';if($('delegated-spender'))$('delegated-spender').value=runtime.signerDisplayAddress||runtime.signerAddress||'';}catch(e){$('runtime').textContent=e.message;}
const CONTRACT_NAMES={31:'TriggerSmartContract'};
let unified=null,deviceRequestId=null,stream=null;
try{const r52=await api('/r52/status');$('r52').hidden=!r52.enabled;if(r52.enabled){$('activate').hidden=true;}}catch{}
const custodyLine=k=>!k?'':k.problem?'密钥获取已暂停：'+k.detail:`密钥来源 ${k.type}：备份 ${k.fileName}，sha256 ${k.sha256}，${k.bytes} 字节，KDF ${k.kdf}（${k.kdfWork}），声明地址 ${k.addressDeclared??'未声明'}，解密凭据${k.credentialConfigured?'已入库':'未配置'}`;
const backupLine=b=>!b?'':`整机备份 ${b.backupType}（${b.backupId}）：完整性 ${b.integrity}，钱包 App ${b.walletIncluded}，加密 ${b.encrypted?'是':'否'}，可直接导出私钥：否，结论 ${b.recoveryStatus}`;

function clearPasswordField(){const el=$('vault-password');if(el)el.value='';}
function renderUnlockStatus(){
 const el=$('unlock-status');if(!el)return;
 if(!unlockToken||!unlockExpiresAt||unlockExpiresAt<=Date.now()){el.textContent='尚未解锁或已过期 — 请输入 V3 Keystore 密码';return;}
 const sec=Math.max(0,Math.floor((unlockExpiresAt-Date.now())/1000));
 el.textContent=`已解锁 · 剩余 ${Math.floor(sec/60)}分${sec%60}秒（过期需重新输入 V3 Keystore 密码）`;
}
function startUnlockTicker(){
 if(unlockTimer)clearInterval(unlockTimer);
 unlockTimer=setInterval(()=>{
  if(!unlockExpiresAt||unlockExpiresAt<=Date.now()){unlockToken=null;unlockExpiresAt=null;clearInterval(unlockTimer);unlockTimer=null;}
  renderUnlockStatus();
 },1000);
 renderUnlockStatus();
}
function setUnlock(session){
 unlockToken=session.unlockToken;unlockExpiresAt=session.unlockExpiresAt??session.expiresAt;startUnlockTicker();
 try{sessionStorage.setItem('syncnode-unlock-expires',String(unlockExpiresAt));}catch{}
}

const showMigrationBackup=()=>{const k=runtime?.ownerVault?.keyAcquisition;$('migration-backup').textContent=k?custodyLine(k):'尚未读取本机授权备份状态';};
const setHandoffTurn=(text)=>{const el=$('handoff-turn');if(el)el.textContent=text||'现在轮到…';};
const showVault=()=>{const v=runtime?.ownerVault;if(v?.migrationOwner)$('migration-owner').textContent=v.migrationOwner;else if(v?.owner)$('migration-owner').textContent=v.owner;$('key-import').hidden=!(v?.explicitMigration&&!v.configured);$('password-unlock-panel').hidden=!v?.configured;$('key-vault-revoke').hidden=!(v?.keyImport&&v.configured);if(v?.ownerUnlock){if(v.ownerUnlock.unlocked&&v.ownerUnlock.expiresAt){unlockExpiresAt=v.ownerUnlock.expiresAt;renderUnlockStatus();}else if(!unlockToken)renderUnlockStatus();}showMigrationBackup();};showVault();
window.addEventListener('pagehide',()=>{clearPasswordField();});
if(runtime?.ownerVault?.keyAcquisition)$('key-custody').textContent=custodyLine(runtime.ownerVault.keyAcquisition);
const endKeyImport=()=>{$('key-consent').checked=false;migrationContext=null;migrationDeviceRequestId=null;$('key-import').hidden=true;};

let handoffTimer=null,phoneApproveWait=null;
let continueCustody=null;
async function refreshHandoff(){
 if(!token)return null;
 const sessionToken=token;
 const requestId=migrationDeviceRequestId;
 try{
  const q=migrationDeviceRequestId?'?deviceRequestId='+encodeURIComponent(migrationDeviceRequestId):'';
  const h=await api('/owner-migration/handoff-status'+q);
  if(token!==sessionToken||requestId!==migrationDeviceRequestId)return null;
  setHandoffTurn(h.turnLabel||h.turn);
  if(h.boundDeviceCount===1&&/^[0-9a-f]{64}$/i.test(h.suggestedDeviceId||'')&&!$('device-id').value.trim()){
   $('device-id').value=h.suggestedDeviceId;
   requestAfterReview();
  }
  if(h.turn==='WINDOWS_INIT_ONLY'&&h.depositReady)$('dual-status').textContent='Deposit 已就绪。现在轮到 Windows：点「一键发起 InitializeOnly」（无需准备完整计划）。';
  else if(h.turn==='PHONE_APPROVE')$('dual-status').textContent='已发起 InitializeOnly。现在轮到手机：批准 DeviceApproval。';
  else if(h.turn==='WINDOWS_COMMIT')$('dual-status').textContent='手机已批准。现在轮到 Windows：勾选托管同意并提交迁移。';
  else if(h.turn==='DEVICE_BINDING_REQUIRED')$('dual-status').textContent='DeviceApproval 受阻：此账户尚未绑定批准设备，需要已配对设备的持有人先批准绑定。';
  if(h.turn==='KEYVAULT_READY'&&handoffTimer){clearInterval(handoffTimer);handoffTimer=null;}
  return h;
 }catch{return null;}
}
function startHandoffPolling(){
 if(handoffTimer)clearInterval(handoffTimer);
 handoffTimer=setInterval(()=>{void refreshHandoff();},2500);
 void refreshHandoff();
}
function startPhoneApproveWatch(){
 if(phoneApproveWait)clearInterval(phoneApproveWait);
 phoneApproveWait=setInterval(async()=>{
  if(!migrationContext||!migrationDeviceRequestId||!token)return;
  try{
   const requestId=migrationDeviceRequestId;
   const device=await api('/owner-migration/'+migrationContext.id+'/device/'+encodeURIComponent(requestId));
   if(device.approved&&requestId===migrationDeviceRequestId){
    if($('key-consent').checked&&continueCustody){await continueCustody();return;}
    clearInterval(phoneApproveWait);phoneApproveWait=null;
    setHandoffTurn('现在轮到 Windows：勾选托管同意并提交迁移，再用 V3 密码解锁');
    $('dual-status').textContent='手机已批准。请审阅本次方案并勾选托管同意；随后自动初始化，不签署链上交易。';
   }
  }catch{/* keep waiting */}
 },2500);
}

action('migration-begin',async()=>{
 // R5.36 #2: InitializeOnly is independent of prepareActivation / full USDT plan review.
 if(!token)throw Error('请先连接 Owner（TronLink 会话）');
 if(!window.isSecureContext||location.protocol!=='https:')throw Error('首次迁移仅允许 HTTPS 安全页面');
 if(runtime?.ownerVault?.migrationOwner&&$('owner').value!==runtime.ownerVault.migrationOwner)throw Error('当前钱包不是本次指定的 Owner');
 await refreshHandoff();
 const deviceId=$('device-id').value.trim();if(!/^[0-9a-f]{64}$/.test(deviceId))throw Error('请填写已绑定的 64 位 hex deviceId（或等待自动填充）');
 runtime=await api('/status');showMigrationBackup();
 const liveBackup=runtime.ownerVault?.keyAcquisition;if(!liveBackup?.supported)throw Error(liveBackup?.detail||'请先通过 Safari PWA / 本机 accept 将 V3 入库到 Windows');
 const out=await api('/owner-migration/options',{method:'POST',body:{deviceId,backupHash:liveBackup.sha256}});
 migrationContext=out.migration;migrationDeviceRequestId=out.deviceRequestId;
 const capturedContext=migrationContext,capturedToken=token,capturedRequest=migrationDeviceRequestId;
 continueCustody=createCustodyContinuation({
  isCurrent:()=>migrationContext===capturedContext&&token===capturedToken&&migrationDeviceRequestId===capturedRequest&&capturedContext.expiresAt>Date.now(),
  isConsented:()=>$('key-consent').checked,
  isApproved:async()=>(await api('/owner-migration/'+capturedContext.id+'/device/'+encodeURIComponent(capturedRequest))).approved,
  commit:commitMigration,
 });
 $('migration-summary').textContent=JSON.stringify(out.plan,null,2);$('key-consent').checked=false;
 setHandoffTurn('现在轮到手机：自动轮询并批准 InitializeOnly');
 $('dual-status').textContent='已发起独立 InitializeOnly。请审阅上方方案并勾选托管同意；手机批准 DeviceApproval 后自动初始化。不签署链上交易。';
 startPhoneApproveWatch();
});
async function commitMigration(){
 if(!migrationContext||!$('key-consent').checked)throw Error('请先独立授权首次迁移并勾选托管同意');
 if(!window.isSecureContext||location.protocol!=='https:')throw Error('首次迁移仅允许 HTTPS 安全页面');
 if(runtime?.ownerVault?.migrationOwner&&$('owner').value!==runtime.ownerVault.migrationOwner)throw Error('当前钱包不是本次指定的 Owner');
 const context=migrationContext,request=migrationDeviceRequestId,sessionToken=token;
 const assertCurrent=()=>{if(migrationContext!==context||migrationDeviceRequestId!==request||token!==sessionToken||!$('key-consent').checked||context.expiresAt<=Date.now())throw Error('迁移会话已改变或同意已撤回');};
 runtime=await api('/status');assertCurrent();const liveBackup=runtime.ownerVault?.keyAcquisition;
 if(!liveBackup?.supported||liveBackup.sha256!==migrationContext.backupHash)throw Error(liveBackup?.detail||'Windows 授权备份已变更，请取消并重新授权');
 const device=await api('/owner-migration/'+migrationContext.id+'/device/'+encodeURIComponent(migrationDeviceRequestId));if(!device.approved)throw Error('配对手机尚未单独批准首次密钥迁移');
 const consent={migrationId:migrationContext.id,intentHash:await backupDigest(canonicalMigration(migrationContext)),consentToServerCustody:true,scope:'INITIALIZE_ONLY_NO_TRANSACTION'};
 assertCurrent();
 const result=await api('/owner-migration/'+migrationContext.id+'/commit',{method:'POST',body:{consent,deviceRequestId:migrationDeviceRequestId}});
 assertCurrent();
 if(phoneApproveWait){clearInterval(phoneApproveWait);phoneApproveWait=null;}
 endKeyImport();runtime=await api('/status');showVault();$('reviewed').checked=false;show(result);
 setHandoffTurn('现在轮到 Windows：用 V3 Keystore 密码解锁 KeyVault');
 $('dual-status').textContent='KeyVault 初始化完成（PASSWORD_V1）。现在轮到 Windows：显式输入 V3 密码解锁后再发送完整授权计划。';
}
action('migration-commit',async()=>{if(!continueCustody||!await continueCustody())throw Error('请先审阅并同意本次托管方案，等待手机单独批准');});
$('key-consent').addEventListener('change',()=>{if($('key-consent').checked&&continueCustody)void continueCustody().catch(e=>{$('status').textContent=e.message;});});
action('migration-cancel',async()=>{try{if(migrationContext)await api('/owner-migration/'+migrationContext.id,{method:'DELETE',body:{}});}finally{if(phoneApproveWait){clearInterval(phoneApproveWait);phoneApproveWait=null;}endKeyImport();showVault();$('migration-summary').textContent='已取消首次设置';setHandoffTurn('现在轮到 Windows：可重新一键发起 InitializeOnly');}});
const canonicalMigration=v=>v===null||typeof v!=='object'?JSON.stringify(v):Array.isArray(v)?'['+v.map(canonicalMigration).join(',')+']':'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonicalMigration(v[k])).join(',')+'}';
function observeUac(context){
 unified=context;sessionStorage.setItem('syncnode-r52-id',context.id);$('dual-status').textContent=context.status+' · '+context.planHash;
 if(stream)stream.abort();stream=new AbortController();
 void (async()=>{try{const r=await fetch('/api/unified/'+encodeURIComponent(context.id)+'/events',{headers:{authorization:'Bearer '+token},signal:stream.signal});if(!r.ok||!r.body)return;const reader=r.body.getReader(),decoder=new TextDecoder();let buffer='';while(true){const {value,done}=await reader.read();if(done)break;buffer+=decoder.decode(value,{stream:true});let end;while((end=buffer.indexOf('\n\n'))>=0){const part=buffer.slice(0,end);buffer=buffer.slice(end+2);if(part.startsWith('data: ')){const next=JSON.parse(part.slice(6));const changed=next.status!==unified.status||next.planHash!==unified.planHash;unified=next;if(changed)$('dual-status').textContent=next.status+' · '+next.planHash;}}}}catch{}})();
}

action('vault-unlock',async()=>{
 const password=$('vault-password').value;
 try{
  if(!password)throw Error('请输入 V3 Keystore 密码');
  const s=await api('/owner-vault/password/unlock',{method:'POST',body:{password}});
  token=s.token;provider={owner:s.owner||runtime.ownerVault.owner};$('owner').value=provider.owner;
  setUnlock(s);$('wallet').textContent='Owner Vault 已用 V3 密码解锁并验证会话';
  const account=await readAccount();
  if(token===s.token)persistWalletSession({token:s.token,owner:account.owner,expiresAt:s.expiresAt});
  const saved=sessionStorage.getItem('syncnode-r52-id');if(saved){try{observeUac(await api('/unified/'+encodeURIComponent(saved)));}catch{}}
 }finally{clearPasswordField();}
});
action('vault-lock',async()=>{
 try{await api('/owner-vault/password/unlock',{method:'DELETE',body:{unlockToken:unlockToken||''}});}catch{}
 unlockToken=null;unlockExpiresAt=null;renderUnlockStatus();
 if(token){try{await api('/session',{method:'DELETE',body:{}});}catch{}token=null;persistWalletSession(null);}
 $('wallet').textContent='已锁定 KeyVault 解锁会话';
});

let approvalRequestInFlight=null, sentApproval=null;
async function requestDeviceApproval(){
 if(!current||!$('reviewed').checked)throw Error('请先准备并审核完整计划');
 if(!token||$('r52').hidden)throw Error('请先连接 Owner 并启用统一授权');
 const deviceId=$('device-id').value.trim();
 if(!/^[0-9a-f]{64}$/i.test(deviceId))throw Error('请填写已绑定的设备 ID');
 const workflowId=id();
 if(workflowId!==encodeURIComponent(current.id))throw Error('请先读取并审核当前工作流');
 if(approvalRequestInFlight)return approvalRequestInFlight;
 if(sentApproval?.token===token&&sentApproval?.workflowId===workflowId&&sentApproval?.requestId===deviceRequestId)return;
 if(runtime?.ownerVault?.explicitMigration&&!runtime.ownerVault.configured)throw Error('请先完成单独的首次密钥迁移设置');
 if(runtime?.ownerVault?.keyImport&&runtime.ownerVault.configured===false&&current.plan?.keyCustody?.type!=='AUTHORIZED_V3_BACKUP')throw Error('完整计划尚未绑定官方 V3 Keystore，不能发送给配对手机');
 const requestToken=token, reviewedPlan=current;
 approvalRequestInFlight=(async()=>{
 const out=await api('/workflows/'+workflowId+'/unified/options',{method:'POST',body:{deviceId}});
 if(token!==requestToken||current!==reviewedPlan)return;
 if(!out.deviceRequestId||!out.context)throw Error('未收到设备批准请求编号');
 sentApproval={token:requestToken,workflowId,requestId:out.deviceRequestId};
 deviceRequestId=out.deviceRequestId;observeUac(out.context);
 if(out.context.keystore)$('key-custody').textContent=custodyLine(out.context.keystore);show(out.context);
 endKeyImport();
 $('dual-status').textContent=out.unlockRequired!==false?'请在配对手机批准完整计划，并确保本页有有效的 V3 密码解锁会话':'请在配对手机批准完整计划';
 })();
 try{await approvalRequestInFlight;}finally{approvalRequestInFlight=null;}
}
action('dual-request',requestDeviceApproval);
function requestAfterReview(){
 if(!$('reviewed').checked||!current||!token||$('r52').hidden)return;
 void requestDeviceApproval().catch(error=>{$('dual-status').textContent=error.message;});
}
$('reviewed').addEventListener('change',requestAfterReview);
$('device-id').addEventListener('change',requestAfterReview);
action('dual-confirm',async()=>{
 if(!unified||!deviceRequestId||!$('reviewed').checked)throw Error('请先审核计划并发送设备批准请求');
 if(!unlockToken||!unlockExpiresAt||unlockExpiresAt<=Date.now())throw Error('请先用 V3 Keystore 密码解锁（15 分钟会话）');
 const r=await api('/unified/'+unified.id+'/device/'+encodeURIComponent(deviceRequestId));if(!r.approved)throw Error('配对手机尚未批准');
 const c=await api('/unified/'+unified.id+'/authorize',{method:'POST',body:{unlockToken,deviceRequestId,planHash:unified.planHash,approvedActions:['SESSION_LOGIN','OWNER_APPROVAL','OWNER_TRANSACTION']}});
 observeUac(c);show(c);
});
action('dual-broadcast',async()=>{if(!unified||!live()||!$('reviewed').checked)throw Error('请审核计划并勾选本次真实提交');const result=await api('/unified/'+unified.id+'/broadcast',{method:'POST',body:{planHash:unified.planHash,transactionId:unified.signatureEvidence?.transactionId,approveBroadcast:true}});observeUac(result.context);take(result.workflow);});
action('key-vault-revoke',async()=>{
 if(!token)throw Error('请先验证会话');
 if(!unlockToken)throw Error('请先用 V3 Keystore 密码解锁');
 if(!window.confirm('撤销后服务器删除托管的私钥密文，自动执行停止；如需恢复必须重新迁移。确认撤销？'))return;
 const out=await api('/owner-key-vault/revoke',{method:'POST',body:{unlockToken,confirm:true}});
 unlockToken=null;unlockExpiresAt=null;runtime=await api('/status');showVault();show(out);
});
action('dual-revoke',async()=>{if(!unified)throw Error('尚无统一授权');const c=await api('/unified/'+unified.id+'/revoke',{method:'POST',body:{}});observeUac(c);show(c);});
action('dual-continue',async()=>{if(!unified||!live())throw Error('请读取已有授权并明确批准继续初始化');const out=await api('/unified/'+unified.id+'/continue',{method:'POST',body:{approveContinuation:true}});observeUac(out.context);take(out.workflow);});
const keysText=keys=>keys.map(k=>`${k.address}（权重 ${k.weight}）`).join('，');
const permissionText=p=>`#${p.id??'新'} ${p.type} "${p.name}" 阈值 ${p.threshold}：${keysText(p.keys)}${p.contractTypes?`\n    允许合约类型 ${p.contractTypes.length} 种：${p.contractTypes.map(t=>CONTRACT_NAMES[t]?`${t} ${CONTRACT_NAMES[t]}`:t).join(', ')}`:''}`;
function accountText(a){
 const plan=a.plannedPermission,signerMatches=plan.keys.length===1&&plan.keys[0].address===$('signer').value;
 return [`原钱包 A：${a.owner}（Nile ${a.chainId}）`,'Owner：'+permissionText(a.ownerPermission),...a.activePermissions.map(p=>'Active：'+permissionText(p)),...(a.witnessPermission?['Witness：'+permissionText(a.witnessPermission)]:[]),
  '',`签名器 S：${a.signer.address}`,`S 与本页配置一致：${signerMatches?'是':'否'}；S 已持有其他权限：${a.signer.hasOtherAuthority?'是':'否'}`,
  `计划（${plan.action}）：`+permissionText({...plan,id:plan.permissionId}),a.ready?'可以准备 Owner 批准计划（尚未批准）':'不能准备计划：'+a.reason].join('\n');
}
let walletEvidence=null;
async function readAccount(){
 if(!token)throw Error('请先连接并验证钱包');const a=await api('/account');
 if(provider?.owner&&a.owner!==provider.owner)throw Error('服务端读取的账户与当前会话 Owner 不一致');
 $('owner').value=a.owner||$('owner').value;
 restoreWorkflowId(a.owner);
 fillDelegatedRecipient(a.owner);
 $('account').textContent=accountText(a);walletEvidence={...walletEvidence,account:a,signerMatchesConfiguration:a.plannedPermission.keys[0]?.address===$('signer').value,checkedAt:new Date().toISOString()};show(walletEvidence);
 // currentWorkflow retires an expired idle plan. A stored id must not keep the page on POLICY_EXPIRED.
 const active=(await api('/workflows/current')).workflow;
 if(active)take(active);
 else{
  current=null;
  $('workflow').value='';
  try{sessionStorage.removeItem(workflowStorageKey(a.owner));}catch{}
  $('plan').textContent='尚无有效授权计划。过期计划已停用，可重新准备。';
 }
 $('status').textContent=active?'已读取 A 的链上权限，并恢复当前有效计划':'已读取 A 的链上权限。过期计划已停用，请重新准备完整初始化计划';
 return a;
}
async function finishOwnerSession(connected,{step,runtimeInspection,providerLabel='TronLink',connectionSource='TRONLINK_PROVIDER_CALLBACK'}={}){
  step('Nile 已确认，正在创建登录挑战');
  const c=await api('/session/challenge',{method:'POST',body:{owner:connected.owner}});
  step(`请在 ${providerLabel} 中签署以 “SyncNode V2.5 Wallet Session” 开头的登录消息`);
  let signature;
  try { signature=await connected.signMessage(c.message); }
  catch(error) {
   const message=error.code==='WALLETCONNECT_SIGN_REJECTED' || [4001,5000].includes(error.code) ? '钱包已拒绝登录签名'
    : error.code==='WALLETCONNECT_SIGN_TIMEOUT' || Date.now()>=c.expiresAt ? '登录签名等待超时'
    : '未收到有效登录签名：'+error.message;
   step(message);
   throw Error(message,{cause:error});
  }
  step('正在服务端核对登录签名与 Owner 权限');
  let s;
  try { s=await api('/session',{method:'POST',body:{id:c.id,signatures:[signature],...(connected.sessionEvidenceSupported?{pairId:connected.pairId}:{})}}); }
  catch(error) {
   const message=Date.now()>=c.expiresAt ? '登录挑战已过期' : '已收到签名，提交验证失败：'+error.message;
   step(message);
   throw Error(message,{cause:error});
  }
  if(provider!==connected){
   void fetch('/api/session',{method:'DELETE',headers:{authorization:'Bearer '+s.token}}).catch(()=>{});
   throw Error('钱包会话已失效，请重新连接');
  }
  token=s.token;$('owner').value=connected.owner;
  persistWalletSession({token:s.token,owner:connected.owner,expiresAt:s.expiresAt});
  fillDelegatedRecipient(connected.owner);
  $('wallet').textContent=`已验证会话（${providerLabel}），过期时间 ${new Date(s.expiresAt).toLocaleString()}`;
  walletEvidence={stage:'WALLET_ACCESS',providerDetected:true,provider:connectionSource,runtimeInspection,owner:connected.owner,nileGenesisVerified:true,chainId:3448148188,sessionVerified:true,sessionExpiresAt:s.expiresAt,ownerApproval:'not requested',broadcast:false};
  void fetch('/api/r548/in-dapp/wallet-connection',{
    method:'POST',
    headers:{'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})},
    body:JSON.stringify({address:connected.owner,chainId:connected.chainId||'0xcd8690dc',source:connectionSource}),
  }).catch(()=>{/* artifact best-effort */});
  void refreshWalletAssets().catch(()=>{});
  void refreshWalletHistory().catch(()=>{});
  await readAccount();
  runtime=await api('/status');showVault();
  const readiness=await api('/owner-migration/readiness').catch(()=>({state:'CUSTODY_UNAVAILABLE'}));
  if(readiness.state==='CUSTODY_UNAVAILABLE'){
   $('key-import').hidden=true;$('password-unlock-panel').hidden=true;$('key-vault-revoke').hidden=true;
   $('dual-status').textContent='托管就绪检查不可用，已停止自动衔接。请重载更新后的服务再继续。';
  }else if(readiness.state==='VAULT_OWNER_CONFLICT'){
   $('key-import').hidden=true;$('password-unlock-panel').hidden=true;$('key-vault-revoke').hidden=true;
   $('dual-status').textContent='本机 KeyVault 属于其他 Owner。已停止托管衔接，不解锁、不覆盖旧账户；新账户需要独立 KeyVault。';
  }else{
   if(readiness.state==='AWAIT_OFFICIAL_V3_HANDOFF')$('dual-status').textContent='等待本次 Owner 的官方 V3 加密交接；现有账户连接不代表密钥已托管。';
   if(readiness.state==='AWAIT_DEVICE_BINDING')$('dual-status').textContent='等待为本次 Owner 绑定批准设备；完成后才能继续托管。';
   startHandoffPolling();
  }
  await refreshR562Panel();
  await refreshDesktopPipeline();
  await refreshDelegatedStatus({fetchApi:api,$}).catch(()=>{});
}
async function refreshR562Panel(){
 try{
  const st=await fetch('/api/r562/status',{headers:token?{authorization:'Bearer '+token}:{}}).then(r=>r.json());
  $('r562-panel').textContent=JSON.stringify(st.panel||st,null,2);
  if(!token)$('r562-state').textContent='面板已刷新（未登录 · 连接≠授权）';
 }catch(e){$('r562-state').textContent='面板刷新失败：'+e.message;}
}
action('r562-refresh',refreshR562Panel);
action('r562-evaluate',async()=>{
 if(!token)throw Error('请先连接并验证钱包会话');
 const body={
  walletConnected:true,
  network:'Nile',
  chainId:'0xcd8690dc',
  planHash:current?.planHash||undefined,
  planValid:Boolean(current?.planHash),
  standingActive:current?.state==='STANDING_ACTIVE',
  deviceApprovalVerified:false,
 };
 const out=await api('/r562/robot/evaluate',{method:'POST',body});
 $('r562-state').textContent=`状态 ${out.state} · 下一步 ${out.nextAction} · PRODUCTION_E2E_SUCCESS=${out.PRODUCTION_E2E_SUCCESS}`;
 $('r562-panel').textContent=JSON.stringify({panel:out.panel,summary:out.summary,checks:out.checks},null,2);
 show(out);
});
void refreshR562Panel();
let desktopPipeline=null;
let wcAttachInFlight=false;
async function attachConnectedWalletConnect(pipeline){
 const wc=pipeline?.walletConnect;
 if(provider||wcAttachInFlight||walletAutoAttachPaused)return;
 if(wc?.status!=='connected'||!wc.pairId)return;
 wcAttachInFlight=true;
 setPresetWcPairId(wc.pairId);
 const reuse=Boolean(token||readPersistedWalletSession());
 $('desktop-pipeline-status').textContent=reuse
  ?`手机已连接 ${wc.address||''}，正在接入已有会话（不再请求登录签名）`
  :`手机已连接 ${wc.address||''}，正在接入桌面并请求登录签名…请在 TronLink 批准`;
 $('connect-wc')?.click();
 setTimeout(()=>{ if(!provider) wcAttachInFlight=false; }, 90_000);
}
async function refreshDesktopPipeline(){
 try{
  const wf=$('workflow')?.value?.trim();
  desktopPipeline=await fetchDesktopPipeline({fetchApi:api,workflowId:wf||undefined});
  renderDesktopPipeline(desktopPipeline,$);
  await attachConnectedWalletConnect(desktopPipeline);
 }catch(e){
  const el=$('desktop-pipeline-status');
  if(el)el.textContent='流水线读取失败：'+e.message;
 }
}
action('desktop-pipeline-refresh',refreshDesktopPipeline);
action('desktop-pipeline-run',async()=>{
 if(!desktopPipeline)await refreshDesktopPipeline();
 const wc=desktopPipeline?.walletConnect;
 if(wc?.status==='connected'&&wc.pairId)setPresetWcPairId(wc.pairId);
 const out=runCurrentDesktopStep(desktopPipeline);
 $('desktop-pipeline-status').textContent=out.started
  ?`已触发 ${out.button}`
  :`当前步骤无需按钮（${out.reason||desktopPipeline?.currentStep}）`;
});
void restoreThenRefresh();
async function restoreThenRefresh(){
 const saved=readPersistedWalletSession();
 if(saved){
  token=saved.token;
  if(saved.owner)$('owner').value=saved.owner;
  fillDelegatedRecipient(saved.owner);
  $('wallet').textContent=`已恢复会话，过期时间 ${new Date(saved.expiresAt).toLocaleString()}。请勿再点 WalletConnect 登录。`;
  try{
   const account=await readAccount();
   if(token===saved.token)persistWalletSession({...saved,owner:account.owner});
  }catch{if(token===saved.token){token=null;persistWalletSession(null);}}
 }
 await refreshDesktopPipeline();
 await refreshDelegatedStatus({fetchApi:api,$}).catch(()=>{});
}
setInterval(()=>{ if(!provider||provider.pairId) void refreshDesktopPipeline(); }, 2500);
action('delegated-refresh',()=>refreshDelegatedStatus({fetchApi:api,$}));
action('delegated-plan-create',async()=>{
 if($('delegated-recipient')&&!$('delegated-recipient').value.trim()){
  if($('recipient')?.value.trim())$('delegated-recipient').value=$('recipient').value.trim();
  else fillDelegatedRecipient($('owner').value.trim());
 }
 const plan=await createDelegatedPlan({fetchApi:api,$,owner:$('owner').value.trim(),spender:$('delegated-spender').value.trim()||$('signer').value.trim()});
 $('status').textContent='已创建 TRC20 授权计划，请核对后点「持有人确认计划」';
 await refreshDelegatedStatus({fetchApi:api,$});
 await refreshDesktopPipeline();
 show(plan);
});
action('delegated-plan-confirm',async()=>{
 const plan=await confirmDelegatedPlan({fetchApi:api,$});
 $('status').textContent='计划已确认。下一步点「请求 TronLink 签署 TRC20 approve」。';
 await refreshDelegatedStatus({fetchApi:api,$});
 await refreshDesktopPipeline();
 show(plan);
});
action('delegated-verify-approve',async()=>{
 const planId=sessionStorage.getItem('syncnode-delegated-plan-id');
 if(!token||!planId)throw Error('请先登录并确认授权计划');
 const txid=$('delegated-approve-txid').value.trim();
 if(!/^[a-f0-9]{64}$/i.test(txid))throw Error('请输入完整的 approve 交易 ID');
 const evidence=await api('/v25/delegated/plan/'+encodeURIComponent(planId)+'/approve-evidence',{method:'POST',body:{txid}});
 await refreshDelegatedStatus({fetchApi:api,$});
 $('status').textContent='已核验 Nile approve 回执与链上 allowance';
 show(evidence);
});
action('delegated-approve',async()=>{
 if(!provider?.signTransaction)throw Error('请先接入 WalletConnect 会话（不要重新出码）');
 const planId=sessionStorage.getItem('syncnode-delegated-plan-id');
 if(!planId)throw Error('请先创建并确认授权计划');
 const built=await api('/v25/delegated/plan/'+encodeURIComponent(planId)+'/approve-tx',{method:'POST',body:{feeLimitSun:Number($('fee')?.value||100000000)}});
 $('status').textContent='请在手机 TronLink 批准 USDT approve（不是登录消息）。不修改 Owner。';
 const signed=await provider.signTransaction(built.unsigned);
 show({...built,signed,broadcast:false,note:'广播默认关闭；签名≠链上授权完成'});
});
const connectionEntries=['connect','connect-wc','connect-wc-native','wallet-select-connect'];
const runWalletConnection=createWalletConnectionLock(busy=>{
 for(const id of connectionEntries)$(id).disabled=busy;
});
function walletConnectionAction(name, run){
 $(name).addEventListener('click',async()=>{
  try{await runWalletConnection(run);}
  catch(error){$('status').textContent=error.message;}
 });
}
walletConnectionAction('connect',async()=>{
 const step=text=>{$('wallet').textContent=text;$('status').textContent=text;};
 const previousProvider=provider;
 const previousToken=token;
 const previousWalletText=$('wallet').textContent;
 try{
  const discovered=await discoverTronWallets({window});
  const matches=discovered.filter(wallet=>wallet.source==='tip6963'&&wallet.info.rdns==='org.tronlink.www'&&wallet.info.name==='TronLink');
  if(matches.length>1)throw Error('发现多个 TronLink Provider，请关闭多余的扩展后重试');
  const connected=await connectTronLink(window,{onStep:step,announced:matches[0]?.provider});
  walletChanged();
  provider=connected;
  stopWalletEvents=connected.observeChanges(walletChanged);
  const candidate=matches[0]??discovered.find(wallet=>wallet.provider===window.tron||wallet.provider===window.tronLink);
  const runtimeInspection=connected.inspectWith(inspectWallet,{source:candidate?.source,info:candidate?.info});
  await finishOwnerSession(connected,{step,runtimeInspection,providerLabel:'TronLink',connectionSource:'TRONLINK_PROVIDER_CALLBACK'});
 }catch(e){
  if(previousToken&&token===previousToken&&provider===previousProvider){
   $('wallet').textContent=previousWalletText;
   throw Error('本机 TronLink 连接失败，当前登录仍有效。'+e.message);
  }
  $('wallet').textContent='本机 TronLink 连接失败：'+e.message;
  throw e;
 }
});
walletConnectionAction('connect-wc',async()=>{
 const step=text=>{$('wallet').textContent=text;$('status').textContent=text;};
 try{
  const saved=readPersistedWalletSession();
  const keepToken=token||saved?.token||'';
  const keepOwner=$('owner')?.value?.trim()||saved?.owner||'';
  const presetPairId=takePresetWcPairId();
  const connected=await connectWalletConnect(window,{onStep:step,pairId:presetPairId,getSessionToken:()=>token});
  if(!keepToken||connected.owner!==keepOwner)walletChanged();
  stopWalletEvents();
  provider=connected;
  $('wc-login').hidden=false;
  stopWalletEvents=connected.observeChanges(walletChanged);
  fillDelegatedRecipient(connected.owner);
  if(keepToken&&keepOwner&&connected.owner===keepOwner){
   token=keepToken;
   try {
    const account=await readAccount();
    if(saved?.token===keepToken)persistWalletSession({...saved,owner:account.owner});
    void refreshWalletAssets().catch(()=>{});
    void refreshWalletHistory().catch(()=>{});
    $('wc-login').hidden=true;
    step('已复用 Owner 会话，不再请求登录签名。勾选核对后点「创建授权计划」。');
    $('delegated-plan-editor')?.scrollIntoView?.({behavior:'smooth',block:'start'});
    return;
   } catch(error) {
    if(error.status!==401)throw error;
    provider=connected;
   }
  }
  current=null;walletEvidence=null;$('account').textContent='尚未读取权限';
  $('device-id').value='';$('reviewed').checked=false;
  token=null;
  persistWalletSession(null);
  $('owner').value=connected.owner;
  step('钱包已连接（Nile）。请单独请求登录签名以进入操作台。');
 }catch(e){
  wcAttachInFlight=false;
  const msg=String(e?.message||e);
  $('wallet').textContent=/getblockbynum|nile\.trongrid|nileex/i.test(msg)
   ?('Nile RPC 暂时失败，WalletConnect 会话仍有效。请稍后点「WalletConnect 扫码 / 接入已连接会话」完成登录签名：'+msg)
   :('WalletConnect 失败：'+msg);
  throw e;
 }
});
action('wc-login',async()=>{
 const connected=provider;
 if(!connected?.pairId && connected?.launchSource!=='appkit')throw Error('请先完成 WalletConnect 连接');
 const step=text=>{$('wallet').textContent=text;$('status').textContent=text;};
 await finishOwnerSession(connected,{
  step,providerLabel:connected.launchSource==='appkit'?'WalletConnect / AppKit':'手机钱包',connectionSource:'WALLETCONNECT_NILE',
  runtimeInspection:{source:'walletconnect',address:connected.owner,chainId:connected.chainId},
 });
 $('wc-login').hidden=true;
});
$('wallet-select-connect').addEventListener('click',()=>{
 $($('wallet-provider').value).click();
});
walletConnectionAction('connect-wc-native',async()=>{
 const launchStatus=$('wallet-launch-status');
 const connected=await connectNativeWalletConnect({onStatus:message=>{launchStatus.textContent=message;}});
 if(provider?.launchSource==='appkit' && provider.owner===connected.owner && token){
  launchStatus.textContent='钱包会话已复用，Owner 登录仍有效。';
  return;
 }
 walletChanged();
 provider=connected;
 stopWalletEvents=connected.observeChanges(walletChanged);
 $('owner').value=connected.owner;
 $('wc-login').hidden=false;
 $('wallet').textContent='钱包已连接（Nile）。请单独请求登录签名以进入操作台。';
});
$('connect-wc-native').disabled=false;
$('connect').disabled=false;
$('connect-wc').disabled=false;
(()=>{
 const consumed=consumeWorkflowAutorun({
  href:location.href,
  storage:sessionStorage,
  replaceUrl:(href)=>{try{history.replaceState(null,'',href);}catch{/* ignore */}},
 });
 if(!consumed?.mode)return;
 const mode=consumed.mode;
 // consumeWorkflowAutorun already setPresetWcPairId when wcPairId was present
 const tip=mode==='tronlink'
  ?'已自动发起 TronLink 连接；请在桌面扩展中批准连接与登录签名（autorun 不会代点扩展）'
  : (consumed.pairId
    ?'已接入编排预创建的 WalletConnect 配对；请用手机 PWA/TronLink 完成连接与签名（刷新不重跑；扩展/手机批准仍须人手或 R564）'
    :'已自动发起 WalletConnect 出码；请用手机 TronLink（Nile）扫码并批准连接，再手动请求登录签名');
 $('status').textContent=tip;
 $('wallet').textContent=tip;
 voidMicrotask(()=>{
  const btn=$(mode==='tronlink'?'connect':'connect-wc');
  if(btn&&!btn.disabled)btn.click();
 });
})();
async function refreshWalletAssets(){
 const sessionToken=token;
 if(!sessionToken)throw Error('请先完成钱包登录签名');
 const panel=$('wallet-assets');
 panel.textContent='正在查询 Nile 资产…';
 try{
  const assets=await api('/wallet/assets');
  if(token!==sessionToken)return;
  const units=value=>{const n=BigInt(value);return n/1000000n+'.'+String(n%1000000n).padStart(6,'0');};
  panel.textContent='TRX '+units(assets.trxSun)+' · USDT '+units(assets.usdtBaseUnits);
 }catch(error){
  if(token===sessionToken)panel.textContent='Nile 资产查询失败';
  throw error;
 }
}
async function refreshWalletHistory(){
 const sessionToken=token;
 if(!sessionToken)throw Error('请先登录钱包');
 const panel=$('wallet-history');
 panel.textContent='正在查询 Nile 交易…';
 try{
  const history=await api('/wallet/history');
  if(token!==sessionToken)return;
  const lines=(group,format)=>group.available
   ?(group.items.map(tx=>new Date(tx.time).toLocaleString()+' '+format(tx)+' '+tx.id).join('\n')||'暂无记录')
   :'暂时无法查询';
  panel.textContent='账户交易\n'+lines(history.account,tx=>tx.type+' '+tx.status)
   +'\n\nTRC20 交易\n'+lines(history.trc20,tx=>tx.from+' → '+tx.to+' '+tx.amount+' 最小单位 '+tx.token);
 }catch(error){
  if(token===sessionToken)panel.textContent='Nile 交易查询失败';
  throw error;
 }
}
action('wallet-history-refresh',refreshWalletHistory);
let walletTransferDraft=null;
action('wallet-transfer-prepare',async()=>{
 walletTransferDraft=null;
 $('wallet-transfer-submit').disabled=true;
 $('wallet-transfer-preview').textContent='';
 const connected=provider;
 const sessionToken=token;
 if(!connected?.signTransaction||!sessionToken)throw Error('请连接并登录支持交易签名的钱包');
 const terms={asset:$('wallet-transfer-asset').value,recipient:$('wallet-transfer-recipient').value.trim(),amount:$('wallet-transfer-amount').value.trim()};
 const draft=await api('/wallet/transfer/prepare',{method:'POST',body:terms});
 if(connected!==provider||sessionToken!==token)throw Error('钱包会话已变更');
 walletTransferDraft={...draft,connected,sessionToken};
 $('wallet-transfer-preview').textContent=JSON.stringify({...terms,txid:draft.unsigned.txID,feeLimitSun:draft.unsigned.raw_data.fee_limit},null,2);
 $('wallet-transfer-submit').disabled=false;
});
action('wallet-transfer-submit',async()=>{
 const draft=walletTransferDraft;
 walletTransferDraft=null;
 if(!draft||draft.connected!==provider||draft.sessionToken!==token)throw Error('请重新预览转账');
 const status=await api('/status');
 if(!status.broadcastEnabled)throw Error('服务端广播未启用');
 const signed=await draft.connected.signTransaction(draft.unsigned);
 if(draft.connected!==provider||draft.sessionToken!==token)throw Error('钱包会话已变更');
 const result=await api('/wallet/transfer/'+encodeURIComponent(draft.id)+'/broadcast',{method:'POST',body:{signed}});
 $('wallet-transfer-preview').textContent=JSON.stringify(result,null,2);
 $('status').textContent=result.broadcast.result===true?'节点已接受交易，等待链上确认':result.broadcast.result===false?'节点拒绝交易':'广播状态未知，请按交易 ID 查询';
});
action('wallet-session-close',async()=>{
 const connected=provider;
 walletAutoAttachPaused=true;
 try{sessionStorage.setItem(WALLET_LOGOUT_KEY,'1');}catch{}
 walletChanged();
 await connected?.disconnect?.();
 $('wallet').textContent='已退出桌面钱包';
});
action('wallet-assets-refresh',refreshWalletAssets);
action('wc-copy',async()=>{
 const uri=$('wc-uri').getAttribute('href');
 if($('wc-qr').hidden||!uri?.startsWith('wc:'))throw Error('请先生成 WalletConnect 二维码');
 await navigator.clipboard.writeText(uri);
 $('status').textContent='已复制 WalletConnect 连接链接';
});
action('read-account',readAccount);
action('prepare',async()=>{if(!token)throw Error('请先连接并验证钱包');const existing=(await api('/workflows/current')).workflow;if(existing){take(existing);return;}const recipient=$('recipient').value.trim(),feeLimitSun=Number($('fee').value);take(await api('/workflows',{method:'POST',body:{walletAddress:$('owner').value,signerAddress:$('signer').value,policy:{token:'41eca9bc828a3005b9a3b909f2cc5c2a54794de05f',recipients:[recipient],maxPerTransaction:$('per-tx').value.trim(),maxTotal:$('total').value.trim(),maxExecutions:Number($('count').value),maxFeeLimitSun:feeLimitSun,expiresAt:Date.now()+3600000},proof:{recipient,amount:$('proof-amount').value.trim(),feeLimitSun,requestId:crypto.randomUUID()}}}));});
action('read',async()=>take(await api('/workflows/'+id())));
action('activate',async()=>{
 if(!current||current.id!==$('workflow').value.trim())throw Error('请先读取此工作流的完整计划');
 if(!$('reviewed').checked)throw Error('请先审核并勾选完整计划');
 const execute=live(),body={dryRun:!execute};
 if(!current.initializationApproved&&current.state!=='STANDING_ACTIVE'){
  if(!provider)throw Error('请先连接 TronLink');
  body.approval={planHash:current.planHash,signatures:[await provider.signMessage(current.approvalMessage)]};
  if(execute&&current.plan.prepared.action==='ADD')body.signedOwnerTransaction=await provider.signTransaction(current.plan.prepared.permissionTransaction);
 }
 take(await api('/workflows/'+id()+'/activate',{method:'POST',body}));
});
function requestTransfer(route,terms,requestId,dryRun,policyHash){
 return api(route+'/execute',{method:'POST',body:{dryRun,...(policyHash?{policyHash}:{}),transfer:{...terms,requestId}}});
}
async function executeTransfer(terms,doSubmit,policyHash=unified?.policyHash,requestId=crypto.randomUUID()){
 if(transferInFlight)throw Error('已有转账正在处理');
 if(!current?.plan||current.id!==$('workflow').value.trim())throw Error('请先读取此工作流的完整计划');
 transferInFlight=true;
 try{
 if(pendingTransfer?.liveAttempted&&!doSubmit)throw Error('真实提交结果未决；切换 dry-run 不能清除该意图，请先核对');
 if(pendingTransfer&&(pendingTransfer.workflow!==current.id||JSON.stringify(pendingTransfer.terms)!==JSON.stringify(terms)))throw Error('有未决转账；请先核对，不能更换参数或请求 ID');
 if(!pendingTransfer)pendingTransfer={workflow:current.id,terms,requestId,liveAttempted:false};
 if(doSubmit)pendingTransfer.liveAttempted=true;sessionStorage.setItem('syncnode-v25-intent',JSON.stringify(pendingTransfer));
 const result=await requestTransfer('/workflows/'+id(),terms,pendingTransfer.requestId,!doSubmit,policyHash);
 if(['COMPLETED','REJECTED'].includes(result.status)||(result.status==='DRY_RUN'&&!pendingTransfer.liveAttempted))clearIntent();show(result);
 return result;
 }finally{transferInFlight=false;}
}
action('execute',()=>executeTransfer({
 recipient:$('recipient').value.trim(),amount:$('amount').value.trim(),feeLimitSun:Number($('fee').value),
},live()));

function walletSendDraft(){
 return {
  token,
  workflowId:$('workflow').value.trim(),
  terms:{
   recipient:$('wallet-send-recipient').value.trim(),
   amount:$('wallet-send-amount').value.trim(),
   feeLimitSun:Number($('fee').value),
  },
  doSubmit:runtime?.broadcastEnabled===true&&$('wallet-send-live').checked,
 };
}
function resetWalletSend(){
 clearTimeout(walletSendTimer);
 walletSendRevision++;
 walletSendReview=null;
 $('wallet-send-confirmation').hidden=true;
}
function walletSendIsCurrent(revision,draft){
 return revision===walletSendRevision&&$('wallet-menu').open&&$('wallet-send').open
  &&JSON.stringify(draft)===JSON.stringify(walletSendDraft());
}
function scheduleWalletSendReview(delay=450){
 resetWalletSend();
 if(!$('wallet-menu').open||!$('wallet-send').open)return;
 const status=$('wallet-send-result');
 status.textContent='';
 let draft=walletSendDraft();
 const {token:requestToken,terms,doSubmit}=draft;
 if(!terms.recipient||!terms.amount)return;
 if(!/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(terms.recipient)&&!/^41[0-9a-f]{40}$/i.test(terms.recipient)){
  status.textContent='请输入有效的 TRON 收款地址';
  return;
 }
 if(!/^[1-9][0-9]*$/.test(terms.amount)){
  status.textContent='请输入大于 0 的整数金额（USDT 最小单位）';
  return;
 }
 if(!requestToken)return;
 if(transferInFlight){
  status.textContent='转账正在处理，请等待结果';
  return;
 }
 const revision=walletSendRevision;
 walletSendTimer=setTimeout(async()=>{
  if(!walletSendIsCurrent(revision,draft))return;
  status.textContent='正在自动核对授权与转账参数…';
  try{
   if(pendingTransfer&&JSON.stringify(pendingTransfer.terms)!==JSON.stringify(terms)){
    throw Error('已有未决转账，请先核对该笔转账');
   }
   if(pendingTransfer?.liveAttempted&&!doSubmit)throw Error('真实提交结果未决，请先核对该笔转账');
   const row=pendingTransfer
    ?await api('/workflows/'+encodeURIComponent(pendingTransfer.workflow))
    :(await api('/workflows/current')).workflow;
   if(!walletSendIsCurrent(revision,draft))return;
   if(!row){
    status.textContent='服务端没有此账户的授权计划，请先创建并激活计划';
    return;
   }
   if(current?.id!==row.id||draft.workflowId!==row.id)take(row,{refreshWalletSend:false});
   else current=row;
   draft=walletSendDraft();
   if(row.localBlockedReason==='POLICY_EXPIRED'){
    status.textContent='已找到此账户的授权计划，但授权已过期。请重新授权后再核对转账';
    return;
   }
   if(!row.proofTxId||!row.signerActivation?.signerVerified||row.revokedAt){
    status.textContent='已找到此账户的授权计划，但签名器尚未激活或授权已停用';
    return;
   }
   const workflowId=row.id;
   const route='/workflows/'+encodeURIComponent(workflowId);
   const r52=await api('/r52/status');
   if(!walletSendIsCurrent(revision,draft))return;
   const policyHash=r52.enabled?(await api('/unified/'+encodeURIComponent(workflowId))).policyHash:undefined;
   if(!walletSendIsCurrent(revision,draft))return;
   const requestId=pendingTransfer?.requestId??crypto.randomUUID();
   const result=await requestTransfer(route,terms,requestId,true,policyHash);
   if(!walletSendIsCurrent(revision,draft))return;
   if(result.status!=='DRY_RUN'||result.broadcast!==false)throw Error('服务端未返回核对结果');
   walletSendReview={draft,policyHash,requestId,revision};
   status.textContent='校验通过';
   $('wallet-send-summary').textContent=`${doSubmit?'真实发送':'仅校验'} · Nile USDT ${terms.amount} 最小单位 · 收款 ${terms.recipient} · 费用上限 ${terms.feeLimitSun} sun`;
   $('wallet-send-confirm').hidden=!doSubmit;
   $('wallet-send-confirmation').hidden=false;
  }catch(error){
   if(walletSendIsCurrent(revision,draft))status.textContent='核对未通过：'+error.message;
  }
 },delay);
}
$('wallet-menu').addEventListener('toggle',()=>scheduleWalletSendReview());
$('wallet-send').addEventListener('toggle',()=>{
 if($('wallet-send').open){
  $('wallet-send-live-option').hidden=runtime?.broadcastEnabled!==true;
  if(!$('wallet-send-recipient').value)$('wallet-send-recipient').value=$('recipient').value;
 }
 scheduleWalletSendReview();
});
for(const field of ['wallet-send-recipient','wallet-send-amount','wallet-send-live','workflow','fee']){
 $(field).addEventListener('input',()=>scheduleWalletSendReview());
}
$('wallet-send-form').addEventListener('submit',event=>{
 event.preventDefault();
 scheduleWalletSendReview(0);
});
$('wallet-send-confirm').addEventListener('click',async()=>{
 const review=walletSendReview;
 if(!review?.draft.doSubmit||!walletSendIsCurrent(review.revision,review.draft))return;
 const status=$('wallet-send-result');
 const button=$('wallet-send-confirm');
 button.disabled=true;
 try{
  const result=await executeTransfer(review.draft.terms,true,review.policyHash,review.requestId);
  if(walletSendReview!==review)return;
  const labels={COMPLETED:'链上已确认',REJECTED:'交易失败'};
  const txid=result.operation?.txID;
  status.textContent=(labels[result.status]||'等待链上确认')+(txid?' · '+txid:'');
  if(labels[result.status]){
   $('wallet-send-amount').value='';
   resetWalletSend();
  }
 }catch(error){
  if(walletSendReview===review)status.textContent=error.message;
 }finally{button.disabled=false;}
});
action('reconcile',async()=>{const state=await api('/workflows/'+id());for(const op of state.operations.filter(o=>!['COMPLETED','REJECTED'].includes(o.state)))await api('/workflows/'+id()+'/reconcile',{method:'POST',body:{operationId:op.id}});const latest=await api('/workflows/'+id());if(pendingTransfer&&pendingTransfer.workflow===latest.id&&latest.operations.some(op=>op.id===latest.id+':execute:'+pendingTransfer.requestId&&['COMPLETED','REJECTED'].includes(op.state)))clearIntent();take(latest);});
action('retire',async()=>{const row=await api('/workflows/'+id()+'/retire',{method:'POST',body:{}});if(pendingTransfer?.workflow===row.id)clearIntent();take(row);});
function walletChanged(serverRevoked=false){$('wallet-history').textContent='登录后显示 Nile 交易';$('wallet-assets').textContent='登录后显示 Nile 资产';$('wc-login').hidden=true;if(!token&&!current&&!provider)return;if(handoffTimer){clearInterval(handoffTimer);handoffTimer=null;}if(phoneApproveWait){clearInterval(phoneApproveWait);phoneApproveWait=null;}stopWalletEvents();stopWalletEvents=()=>{};const old=token;token=null;provider=null;current=null;walletEvidence=null;unified=null;deviceRequestId=null;persistWalletSession(null);endKeyImport();stream?.abort();$('reviewed').checked=false;$('owner').value='';$('account').textContent='尚未读取权限';$('wallet').textContent='钱包账户、网络或锁定状态改变，请重新验证会话';if(old&&serverRevoked!==true)fetch('/api/session',{method:'DELETE',headers:{authorization:'Bearer '+old}}).catch(()=>{});}
window.addEventListener('message',event=>{if(event.source===window&&['accountsChanged','setAccount','setNode','disconnect','lockWallet'].includes(event.data?.message?.action))walletChanged();});
window.addEventListener('pagehide',()=>stopWalletEvents());
action('download',async()=>{const blob=new Blob([JSON.stringify(last,null,2)],{type:'application/json'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='syncnode-v25-report.json';a.click();URL.revokeObjectURL(a.href);});
renderUnlockStatus();
