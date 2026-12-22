export function connectLocalWalletAgent({agentOrigin='http://localhost:18790',timeoutMs=90000}={}){
 const u=new URL(agentOrigin);if(u.origin!==agentOrigin||u.protocol!=='http:'||u.hostname!=='localhost')return Promise.reject(Error('代理地址必须是本机 localhost'));
 if(location.protocol!=='https:'&&!['localhost','127.0.0.1'].includes(location.hostname))return Promise.reject(Error('请在 HTTPS 网站使用本机代理'));
 const nonce=Array.from(crypto.getRandomValues(new Uint8Array(24)),x=>x.toString(16).padStart(2,'0')).join('');
 const popup=window.open(agentOrigin+'/connect#'+new URLSearchParams({origin:location.origin,nonce}),'syncnode-agent-'+nonce,'width=680,height=820');
 if(!popup)return Promise.reject(Error('请允许连接窗口弹出；从按钮点击事件调用 connectLocalWalletAgent'));
 return new Promise((resolve,reject)=>{
  let connected=false,closed=false,counter=0;const pending=new Map();
  const cleanup=()=>{if(closed)return;closed=true;clearTimeout(deadline);clearInterval(watch);window.removeEventListener('message',receive);for(const p of pending.values()){clearTimeout(p.timer);p.reject(Error('本机代理连接已关闭'));}pending.clear();};
  function receive(event){if(event.origin!==agentOrigin||event.source!==popup||event.data?.nonce!==nonce)return;const m=event.data;
   if(m.type==='syncnode-agent-ready'){popup.postMessage({type:'syncnode-agent-hello',nonce},agentOrigin);return;}
   if(m.type==='syncnode-agent-approved'&&!connected){connected=true;clearTimeout(deadline);resolve({permissions:m.permissions,expiresAt:m.expiresAt,
    request(method,params={}){if(closed)return Promise.reject(Error('本机代理连接已关闭'));if(!['status','requestSetup','signTransfer','autoSignTransfer','lock','disconnect'].includes(method))return Promise.reject(Error('未授权的方法'));const id=String(++counter);popup.focus();return new Promise((done,fail)=>{const timer=setTimeout(()=>{pending.delete(id);fail(Error('本机确认超时；不会自动重试'));},120000);pending.set(id,{resolve:done,reject:fail,timer});popup.postMessage({type:'syncnode-agent-rpc',nonce,id,method,params},agentOrigin);});},
    close(){cleanup();popup.close();},
   });return;}
   if(m.type==='syncnode-agent-result'){const p=pending.get(m.id);if(!p)return;pending.delete(m.id);clearTimeout(p.timer);m.error?p.reject(Object.assign(Error(m.error.message),{code:m.error.code})):p.resolve(m.result);}
  }
  window.addEventListener('message',receive);
  const deadline=setTimeout(()=>{cleanup();reject(Error('未连接到本机代理：请先安装并启动代理，或完成本机授权'));},timeoutMs);
  const watch=setInterval(()=>{if(popup.closed){cleanup();if(!connected)reject(Error('本机连接窗口已关闭'));}},500);
 });
}
