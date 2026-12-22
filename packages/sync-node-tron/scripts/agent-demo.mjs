import {connectLocalWalletAgent}from './local-wallet-agent-sdk.mjs';let wallet;
const out=v=>document.getElementById('result').textContent=typeof v==='string'?v:JSON.stringify(v,null,2);
const action=fn=>async()=>{try{out(await fn());}catch(e){out(e.message);}};
async function ensureWallet(){
 // Unlock / lock clears website grants; always open a fresh popup connection for signing.
 if(wallet){try{wallet.close();}catch{/* already closed */}wallet=null;}
 wallet=await connectLocalWalletAgent();
 const s=await wallet.request('status');
 if(s.locked)throw Error('钱包仍锁定。请先在代理窗口解锁 A，再点本按钮。');
 return s;
}
document.getElementById('connect').onclick=action(async()=>{const s=await ensureWallet();return {connected:true,owner:s.owner,permissions:wallet.permissions};});
for(const method of ['status','lock'])document.getElementById(method).onclick=action(()=>wallet?wallet.request(method):'请先连接');
document.getElementById('setup').onclick=action(()=>wallet?wallet.request('requestSetup'):'请先连接');
document.getElementById('disconnect').onclick=action(async()=>{if(wallet){try{await wallet.request('disconnect');}catch{/* grant may already be cleared */}wallet.close();wallet=null;}return '已断开';});
let lastSigned=null;const downloadButton=document.getElementById('download-signed');
document.getElementById('sign').onclick=action(async()=>{await ensureWallet();lastSigned=null;downloadButton.hidden=true;const r=await wallet.request('signTransfer',{transaction:JSON.parse(document.getElementById('transaction').value)});if(r?.signedTransaction&&r.txID){lastSigned=r;downloadButton.hidden=false;}return r;});
document.getElementById('trial-sign').onclick=action(async()=>{
 lastSigned=null;downloadButton.hidden=true;
 out('正在重新连接代理…');await ensureWallet();
 out('正在链上核对授权并生成交易（约 20 秒）…');
 const built=await fetch('/trial-prepare',{method:'POST'});
 if(!built.ok)return '生成交易未通过核对：\n'+await built.text();
 const prepared=await fetch('/trial-unsigned.json',{cache:'no-store'});
 if(!prepared.ok)return '本机尚未准备试转交易';
 const {transaction,txID,expiresAt}=await prepared.json();
 document.getElementById('transaction').value=JSON.stringify(transaction);
 out(`交易已生成 ${txID}\n请切到代理窗口，核对收款人/金额/手续费后点「同意签名这一笔」\n有效至 ${expiresAt}`);
 const r=await wallet.request('signTransfer',{transaction});
 if(!r?.signedTransaction||!r.txID)return r;
 lastSigned=r;downloadButton.hidden=false;
 const saved=await fetch('/trial-signed',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({kind:'syncnode-agent-transfer-signed',signedTransaction:r.signedTransaction,txID:r.txID,network:r.network,source:'LOCAL_WALLET_AGENT',broadcast:false})});
 return saved.ok?`已签名并交回本机提交脚本复核：${r.txID}`:{...r,note:'交回本机失败，请点“下载签名结果”'};
});
downloadButton.onclick=()=>{if(!lastSigned)return;const body={kind:'syncnode-agent-transfer-signed',signedTransaction:lastSigned.signedTransaction,txID:lastSigned.txID,network:lastSigned.network,source:'LOCAL_WALLET_AGENT',broadcast:false};const url=URL.createObjectURL(new Blob([JSON.stringify(body,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download=`agent-transfer-signed-${lastSigned.txID}.json`;a.click();URL.revokeObjectURL(url);};
document.getElementById('auto-sign').onclick=action(()=>{if(!wallet)return '请先连接';return wallet.request('autoSignTransfer',{owner:document.getElementById('auto-owner').value.trim(),transaction:JSON.parse(document.getElementById('transaction').value)});});
