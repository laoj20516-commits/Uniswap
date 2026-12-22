// Uses the existing injected provider; no key export, recovery phrase or wallet-internal API.
// TIP-1193 `window.tron` opens TronLink's unlock/connect window; legacy `tronLink.request` returns '' while locked.
async function requestAccess(scope, announced){
 const provider=announced??scope.tron;
 if(provider?.request){
  let accounts;
  try{accounts=await provider.request({method:'eth_requestAccounts'});}
  catch(error){if(Number(error?.code)===4001)throw Error('TronLink 连接请求被拒绝（4001）');throw Error('TronLink 连接失败：'+String(error?.message||error).slice(0,160));}
  if(!Array.isArray(accounts)||typeof accounts[0]!=='string')throw Error('TronLink 未返回账户');
  return {account:accounts[0],provider,wallet:()=>announced?provider.tronWeb:provider.tronWeb||scope.tronWeb||scope.tronLink?.tronWeb};
 }
 const answer=await scope.tronLink.request({method:'tron_requestAccounts'});
 if(answer===''||answer==null)throw Error('TronLink 已锁定或尚未创建/导入钱包（旧版接口返回空值，不会弹窗）。请点击浏览器工具栏的 TronLink 图标解锁原钱包 A，再点连接');
 if(Number(answer.code)===4000)throw Error('TronLink 中已有一个待处理的连接请求。请打开 TronLink 处理后再点连接');
 if(Number(answer.code)===4001)throw Error('TronLink 连接请求被拒绝（4001）');
 if(Number(answer.code)!==200)throw Error(`TronLink 连接未批准（返回 ${JSON.stringify(answer).slice(0,120)}）`);
 return {account:null,provider:scope.tronLink,wallet:()=>scope.tronWeb||scope.tronLink.tronWeb};
}
export async function connectTronLink(scope=window,{onStep=()=>{},announced=null}={}){
 if(!announced?.request&&!scope.tron?.request&&!scope.tronLink?.request)throw Error('请在支持 TronLink 注入的浏览器中打开此页面');
 onStep('已检测到 TronLink，正在请求连接（TronLink 会弹出解锁或连接窗口）');
 const access=await requestAccess(scope,announced);const current=access.wallet;
 const wallet=current();if(!wallet?.trx)throw Error('TronLink 未注入可用钱包');const owner=wallet.defaultAddress?.base58;
 if(!owner)throw Error('TronLink 未返回当前账户');
 if(access.account!==null&&access.account!==owner)throw Error('TronLink 授权的账户与当前钱包账户不一致，请重新连接');
 onStep(`已取得账户 ${owner}，正在核对 Nile 创世块`);
 const genesis=await wallet.trx.getBlock(0);
 if(genesis?.blockID?.toLowerCase()!=='0000000000000000d698d4192c56cb6be724a558448e2684802de4d6cd8690dc')throw Error('请先在 TronLink 选择 Nile 测试网');
 let invalidated=false;
 const unchanged=()=>{if(invalidated||current()!==wallet||wallet.defaultAddress?.base58!==owner)throw Error('钱包账户已切换，请重新连接');};
 return {owner,inspectWith(inspect,metadata){unchanged();return inspect({...metadata,provider:access.provider,tronWeb:wallet});},observeChanges(handler){
  const source=access.provider;
  const events=['accountsChanged','chainChanged','disconnect'];
  if(typeof source?.on!=='function'||typeof source.removeListener!=='function')return ()=>{};
  const invalidate=()=>{invalidated=true;handler();};
  for(const event of events)source.on(event,invalidate);
  return ()=>{for(const event of events)source.removeListener(event,invalidate);};
 },async signMessage(message){unchanged();const result=await wallet.trx.signMessageV2(message);unchanged();return result;},async signTransaction(tx){unchanged();const result=await wallet.trx.sign(structuredClone(tx));unchanged();return result;}};
}
