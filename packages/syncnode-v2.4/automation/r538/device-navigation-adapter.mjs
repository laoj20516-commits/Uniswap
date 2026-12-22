/**
 * R5.38 device navigation adapter — Windows schedules TronLink page navigation.
 * Delegates to injected nav runner (typically R5.37 export-navigation / Appium).
 * Does not claim real-device pass without evidence.
 */
import {runNavOnlyExportNavigation} from '../r537/export-navigation.mjs';
import {normalizeOwner} from './migration-plan-lock.mjs';
const reject=(code,message)=>Object.assign(Error(message),{code});

/**
 * @param {object} [deps]
 * @param {function} [deps.runNavigation] async ({driver,selectors,expectedOwner}) => result
 * @param {function} [deps.createDriver] optional session factory
 */
export function createDeviceNavigationAdapter(deps={}){
 const {runNavigation=runNavOnlyExportNavigation,createDriver=null}=deps;

 /**
  * @param {object} ctx migration context (plan-locked)
  * @param {object} opts
  */
 async function navigateToExport(ctx,opts={}){
  if(typeof runNavigation!=='function'){
   throw reject(
    'NAV_ADAPTER_UNWIRED',
    'Inject R5.37 runNavOnlyExportNavigation (or equivalent) before device navigation',
   );
  }
  if(!ctx.ownerAddress)throw reject('PLAN_OWNER','Locked owner required');
  if(opts.expectedOwnerBase58&&normalizeOwner(opts.expectedOwnerBase58)!==normalizeOwner(ctx.ownerAddress)){
   throw reject('PLAN_OWNER_MISMATCH','Navigation owner differs from approved plan');
  }
  if(!opts.selectors)throw reject('SELECTORS_REQUIRED','TronLink selectors required');
  let driver=opts.driver;
  let owned=false;
  if(!driver&&typeof createDriver==='function'){
   driver=await createDriver(opts.sessionOpts||{});
   owned=true;
  }
  if(!driver)throw reject('DRIVER_REQUIRED','Appium/W3C driver required');
  if(!opts.selectors)throw reject('SELECTORS_REQUIRED','TronLink selectors required');

  try{
  const out=await runNavigation({
   driver,
   selectors:opts.selectors,
   expectedOwnerBase58:opts.expectedOwnerBase58||ctx.ownerAddress,
   task:{
    taskId:ctx.taskId,
    ownerBase58:opts.expectedOwnerBase58||ctx.ownerAddress,
    planHash:ctx.planHash,
    nonce:ctx.nonce,
   },
  });
  if(out?.ok===false||out?.NAV_ONLY_COMPLETE!==true){
   throw reject('NAVIGATION_INCOMPLETE','Navigation did not reach the official export gate');
  }
  if(out.steps?.some(step=>step.ok===false)){
   throw reject('NAVIGATION_INCOMPLETE','A navigation step failed');
  }
  return {
   ok:true,
   pages:out?.pages??out?.steps??null,
   NAV_ONLY_COMPLETE:true,
   HOLDER_EXPORT_CONFIRMED:false,
   OWNER_KEYVAULT_READY:false,
   source:out?.source||'DEVICE_NAVIGATION_ADAPTER',
  };
  }finally{
   if(owned)await driver.deleteSession?.();
  }
 }

 return {
  navigateToExport,
  wired:typeof runNavigation==='function',
 };
}
