// View selection only. This module never requests authentication, signs, or submits transactions.
export function createWalletModeSwitch({officialPanel,localPanel,frame,officialButton,localButton,label,canSwitch=()=>true,onBlocked=()=>{}}){
 let selected='official',localBusy=false;
 function refreshControls(){const blocked=!canSwitch()||localBusy;officialButton.disabled=blocked;localButton.disabled=blocked;}
 function show(mode){
  if(!['official','local'].includes(mode))throw Error('Unknown wallet mode');
  if(mode===selected)return true;
  if(!canSwitch()||localBusy){onBlocked();return false;}
  if(mode==='local'&&!frame.getAttribute('src'))frame.setAttribute('src','/local-wallet?embedded=wallet-mode');
  selected=mode;officialPanel.hidden=mode!=='official';localPanel.hidden=mode!=='local';
  officialButton.setAttribute('aria-pressed',String(mode==='official'));localButton.setAttribute('aria-pressed',String(mode==='local'));
  label.textContent=mode==='local'?'当前：B 模式 · 解密原密文后由本地签名器操作原地址，不再弹 TronLink。':'当前：A 模式 · 由官方 TronLink 确认并签名。';
  refreshControls();return true;
 }
 officialButton.onclick=()=>show('official');localButton.onclick=()=>show('local');refreshControls();
 return {show,refreshControls,setLocalBusy(value){localBusy=value===true;refreshControls();},get selected(){return selected;}};
}

export function localWalletBusyMessage(event,origin,frameWindow){
 if(event.origin!==origin||event.source!==frameWindow||event.data?.type!=='syncnode-local-wallet-ui'||typeof event.data.busy!=='boolean')return null;
 return event.data.busy;
}
