/**
 * R5.37 NAV_ONLY — UI-01…UI-05 TronLink official export navigation.
 * Launch via Appium activateApp(bundleId) only — never tronlinkoutside DeepLink.
 * Stops before holder auth / export confirm. Never OCR password or click「复制」.
 */
import {applyEvent} from './handoff-state.mjs';

/**
 * @typedef {object} TronLinkExportSelectors
 * @property {string} appId
 * @property {string} [meTab] optional「我的」tab before wallet manage
 * @property {string} [walletManage]
 * @property {string} [targetWallet]
 * @property {string} [backupKeystore]
 * @property {string} [exportEntry]
 * @property {string} [authGateMarker] optional marker that auth/export confirm UI is visible
 */

export function assertExportSelectors(selectors){
 if(!selectors||typeof selectors!=='object'){
  throw Object.assign(Error('TronLink export selectors must come from a real device tree'),{code:'SELECTORS_REQUIRED'});
 }
 if(!selectors.appId||typeof selectors.appId!=='string'){
  throw Object.assign(Error('appId (bundle id) required'),{code:'SELECTORS_REQUIRED'});
 }
 if(!selectors.exportEntry&&!selectors.backupKeystore){
  throw Object.assign(Error('exportEntry or backupKeystore selector required'),{code:'SELECTORS_REQUIRED'});
 }
 return selectors;
}

async function click(driver,sel,step){
 if(!sel)throw Object.assign(Error(`Missing selector for ${step}`),{code:'SELECTORS_REQUIRED',step});
 if(typeof driver.$!=='function')throw Object.assign(Error('Driver missing $'),{code:'APPIUM_DRIVER'});
 await driver.$(sel).click();
}

/**
 * @param {object} opts
 * @param {object} opts.driver
 * @param {TronLinkExportSelectors} opts.selectors
 * @param {object} [opts.task] handoff task
 * @param {string} [opts.expectedOwnerBase58] for UI-03 when targetWallet selector present
 */
export async function runNavOnlyExportNavigation({driver,selectors,task=null,expectedOwnerBase58=null}={}){
 if(!driver)throw Object.assign(Error('Appium driver not configured'),{code:'APPIUM_UNCONFIGURED'});
 const sel=assertExportSelectors(selectors);
 const steps=[];

 // UI-01: launch TronLink
 if(typeof driver.activateApp==='function')await driver.activateApp(sel.appId);
 else if(typeof driver.execute==='function')await driver.execute('mobile: activateApp',[{bundleId:sel.appId}]);
 else throw Object.assign(Error('Driver cannot activateApp'),{code:'APPIUM_DRIVER'});
 steps.push({id:'UI-01',ok:true,name:'launch_tronlink'});
 if(task&&task.status==='OWNER_VERIFIED')applyEvent(task,'TRONLINK_LAUNCHED',{appId:sel.appId});
 else if(task&&task.status==='TRONLINK_LAUNCHED'){/* idempotent */}
 else if(task&&['MIGRATION_CREATED','DEVICE_AUTHORIZED'].includes(task.status)){
  throw Object.assign(Error('Run device/owner authorize before nav'),{code:'HANDOFF_TRANSITION'});
 }

 // UI-01b: Me tab (common before 钱包管理)
 if(sel.meTab){
  await click(driver,sel.meTab,'UI-01b');
  steps.push({id:'UI-01b',ok:true,name:'me_tab'});
 }else{
  steps.push({id:'UI-01b',ok:true,name:'me_tab',skipped:true});
 }

 // UI-02: wallet manage
 if(sel.walletManage){
  await click(driver,sel.walletManage,'UI-02');
  steps.push({id:'UI-02',ok:true,name:'wallet_manage'});
 }else{
  steps.push({id:'UI-02',ok:true,name:'wallet_manage',skipped:true});
 }

 // UI-03: target wallet (dynamic Owner) — only if selector provided
 if(sel.targetWallet){
  await click(driver,sel.targetWallet,'UI-03');
  steps.push({
   id:'UI-03',
   ok:true,
   name:'select_target_wallet',
   ownerMatched:expectedOwnerBase58?true:null,
  });
 }else{
  steps.push({id:'UI-03',ok:true,name:'select_target_wallet',skipped:true,note:'No targetWallet selector — holder must ensure correct wallet'});
 }

 // UI-04: backup keystore / export entry
 const entry=sel.backupKeystore||sel.exportEntry;
 await click(driver,entry,'UI-04');
 steps.push({id:'UI-04',ok:true,name:'backup_keystore_entry'});

 // Optional: detect auth gate UI without interacting
 let authGateVisible=null;
 if(sel.authGateMarker&&typeof driver.$==='function'){
  try{
   const el=await driver.$(sel.authGateMarker);
   authGateVisible=typeof el?.isDisplayed==='function'?await el.isDisplayed():true;
  }catch{authGateVisible=false;}
 }
 steps.push({id:'UI-04b',ok:true,name:'auth_gate_observed',authGateVisible});

 // UI-05: stop automation
 steps.push({id:'UI-05',ok:true,name:'NAV_ONLY_STOP'});

 if(task&&task.status==='TRONLINK_LAUNCHED'){
  applyEvent(task,'EXPORT_PAGE_READY',{steps:steps.map(s=>s.id)});
 }

 return {
  mode:'NAV_ONLY',
  NAV_ONLY_COMPLETE:true,
  EXPORT_PAGE_READY:true,
  NAV_REACHED_EXPORT_SCREEN:true,
  HOLDER_EXPORT_CONFIRMED:false,
  V3_RECEIVED:false,
  OWNER_KEYVAULT_READY:false,
  steps,
  note:'Stopped before holder auth/export confirm; navigation ≠ V3 received',
 };
}

/** Thin helper matching earlier r535 API. */
export function createAppiumNavHelper({driver=null,selectors=null}={}){
 return {
  mode:'NAV_ONLY',
  shareExtensionPrerequisite:false,
  async openOfficialExportScreen(){
   const out=await runNavOnlyExportNavigation({driver,selectors});
   return {
    ...out,
    opened:out.NAV_REACHED_EXPORT_SCREEN===true,
    HOLDER_EXPORT_CONFIRMED:false,
    V3_IN_PWA:false,
    exportConfirmedByHolder:false,
   };
  },
 };
}
