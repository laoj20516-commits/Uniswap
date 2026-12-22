/**
 * In-process R5.37 migration task registry for V2.5.
 * Wireless: PWA on iPhone + Mac Appium host (NAV_ONLY) + Hybrid Clipboard / PWA paste on Windows V2.5.
 *
 * Production default remains PWA paste until XPC E2E + password-deposit E2E pass.
 * password-deposit is wired but not the production default path.
 */
import {createMigrationOrchestrator,validateAndMarkReceived} from './migration-orchestrator.mjs';
import {publicTaskView,assertNotExpired,applyEvent} from './handoff-state.mjs';
import {runAppiumNavLine,APPIUM_NAV_LINE} from './appium-nav-line.mjs';
import {createMacHostRegistry} from './mac-host-registry.mjs';
import {createWirelessDeviceTrust} from './wireless-device-trust.mjs';
import {authorizeClipboardOnce} from './clipboard-consent-gate.mjs';
import {buildPwaHandoffNotice} from './pwa-handoff-notifier.mjs';
import {createR537V3Stash} from './r537-v3-stash.mjs';
import {lockMigrationPlan} from '../r538/migration-plan-lock.mjs';
import {IMPORT_MODE} from '../r538/migration-state-machine.mjs';

export function createR537MigrationService(deps={}){
 const tasks=new Map();
 const orch=createMigrationOrchestrator(deps);
 const macHosts=deps.macHosts||createMacHostRegistry(deps.macHostOpts||{});
 const wdt=deps.wdt||createWirelessDeviceTrust(deps.wdtOpts||{});
 const backupDeposit=deps.backupDeposit||null;
 const v3Stash=deps.v3Stash||createR537V3Stash(deps.stashOpts||{});
 /** @type {{driver:object,selectors?:object,selectorsPath?:string}|null} */
 let appium=null;
 /** @type {Map<string, Promise<object>>} */
 const appiumNavInFlight=new Map();
 /** Successful password-deposit / classic deposit taskIds (replay guard). */
 const depositedTasks=new Set();

 function get(taskId){
  const t=tasks.get(taskId);
  if(!t)throw Object.assign(Error('Unknown migration task'),{code:'TASK_NOT_FOUND'});
  return t;
 }

 async function runAppiumNav(taskId,opts={}){
  const task=get(taskId);
  const driver=opts.driver||appium?.driver;
  const selectors=opts.selectors??appium?.selectors??null;
  const selectorsPath=opts.selectorsPath??appium?.selectorsPath??null;
  if(!driver){
   throw Object.assign(Error('Appium driver not attached — use attachAppium or pass driver'),{code:'APPIUM_UNCONFIGURED'});
  }
  if(task.wdaBundleId==null&&(selectors?.wdaBundleId||opts.wdaBundleId)){
   task.wdaBundleId=selectors?.wdaBundleId||opts.wdaBundleId;
  }
  return runAppiumNavLine({task,driver,selectors,selectorsPath});
 }

 /** Fire-and-forget nav when in-process driver attached (usually Mac host process, not Windows). */
 function kickAppiumNavIfAttached(taskId){
  if(!appium?.driver){
   const hosts=macHosts.list();
   if(hosts.length)return {kicked:false,reason:'AWAITING_MAC_HOST_POLL',macHosts:hosts.length};
   return {kicked:false,reason:'APPIUM_UNCONFIGURED'};
  }
  if(appiumNavInFlight.has(taskId))return {kicked:false,reason:'IN_FLIGHT'};
  const p=runAppiumNav(taskId).finally(()=>appiumNavInFlight.delete(taskId));
  appiumNavInFlight.set(taskId,p);
  p.catch(()=>{ /* status visible via GET migration / events */ });
  return {kicked:true,line:APPIUM_NAV_LINE};
 }

 function stashAfterIngest(task,out,keystoreUtf8,source){
  return v3Stash.put(task.taskId,{
   keystoreUtf8,
   digestSha256:out.digestSha256,
   taskNonce:task.nonce,
   planHash:task.planHash||null,
   source,
  });
 }

 return {
  create(seed={}){
   const importMode=seed.importMode===IMPORT_MODE.V3_KEYSTORE
    ?IMPORT_MODE.V3_KEYSTORE
    :IMPORT_MODE.PRIVATE_KEY;
   const ownerForLock=seed.ownerHex41||seed.ownerBase58||null;
   let planLock=null;
   if(ownerForLock){
    planLock=lockMigrationPlan({
     ownerAddress:ownerForLock,
     importMode,
     taskId:seed.taskId,
     nonce:seed.nonce,
     ttlMs:seed.ttlMs,
     expiresAt:seed.expiresAt,
     allowedOperations:seed.allowedOperations,
     targetWalletLabel:seed.targetWalletLabel,
     scopeNote:seed.scopeNote,
    });
   }
   const task=orch.createTask({
    ...seed,
    ...(planLock?{
     taskId:planLock.taskId,
     planHash:planLock.planHash,
     nonce:planLock.nonce,
     expiresAt:planLock.expiresAt,
     importMode:planLock.importMode,
     allowedOperations:planLock.allowedOperations,
    }:{importMode}),
   });
   tasks.set(task.taskId,task);
   if(seed.deviceId)orch.authorizeDevice(task,{deviceId:seed.deviceId});
   if(seed.ownerBase58||seed.ownerHex41)orch.verifyOwner(task,{ownerBase58:seed.ownerBase58,ownerHex41:seed.ownerHex41});
   const view=publicTaskView(task);
   const kick=kickAppiumNavIfAttached(task.taskId);
   return {...view,planLock:planLock||null,appiumKick:kick};
  },
  get:(taskId)=>publicTaskView(get(taskId)),
  authorizeDevice:(taskId,body)=>orch.authorizeDevice(get(taskId),body),
  verifyOwner:(taskId,body)=>orch.verifyOwner(get(taskId),body),
  markExportPageReady:(taskId,opts)=>orch.markExportPageReady(get(taskId),opts||{}),
  confirmOwnerExport:(taskId)=>orch.confirmOwnerExport(get(taskId)),
  confirmCopy:(taskId)=>orch.confirmCopy(get(taskId)),
  authorizeClipboardOnce(taskId,body={}){
   const task=get(taskId);
   const out=authorizeClipboardOnce(task,body);
   // Echo server task binding — clients must not trust locally invented nonce/taskId
   return {
    ...out,
    taskId:task.taskId,
    nonce:task.nonce||null,
    planHash:task.planHash||null,
    status:task.status,
    expiresAt:task.expiresAt||null,
   };
  },
  pwaHandoffNotice(taskId,extra={}){
   const task=get(taskId);
   const stash=v3Stash.peek(taskId);
   return buildPwaHandoffNotice(task,{
    ...extra,
    transport:extra.transport||(stash?'REMOTE_XPC_OR_INGEST':null),
    digestSha256:stash?.digestSha256||extra.digestSha256,
    passwordRequired:Boolean(stash)||extra.passwordRequired,
    xpcV3Ready:Boolean(stash)&&(task.status==='V3_VALIDATED'||task.status==='V3_RECEIVED'),
    passwordDepositReady:Boolean(stash)&&task.status==='V3_VALIDATED'&&!depositedTasks.has(taskId),
   });
  },
  async runNavigation(taskId,opts){return orch.runNavigation(get(taskId),opts);},

  attachAppium({driver,selectors=null,selectorsPath=null}={}){
   if(!driver)throw Object.assign(Error('driver required'),{code:'APPIUM_UNCONFIGURED'});
   appium={driver,selectors,selectorsPath};
   return {attached:true,line:APPIUM_NAV_LINE};
  },
  detachAppium(){appium=null;return {attached:false};},
  appiumAttached:()=>Boolean(appium?.driver),
  kickAppiumNavIfAttached,

  async runAppiumNav(taskId,opts={}){
   return runAppiumNav(taskId,opts);
  },

  async receiveV3(taskId,opts){return orch.receiveV3(get(taskId),opts);},
  ingestPwaV3(taskId,keystoreUtf8){
   const task=get(taskId);
   if(task.status==='OWNER_VERIFIED'||task.status==='TRONLINK_LAUNCHED'){
    throw Object.assign(
     Error('EXPORT_PAGE_READY required — wait for Appium nav (or host export-page-ready) before paste'),
     {code:'AWAITING_APPIUM_NAV',status:task.status},
    );
   }
   if(depositedTasks.has(taskId)){
    throw Object.assign(Error('Already deposited'),{code:'DEPOSIT_REPLAY'});
   }
   if(task.status==='EXPORT_PAGE_READY')orch.confirmOwnerExport(task);
   const out=validateAndMarkReceived(task,keystoreUtf8);
   stashAfterIngest(task,out,keystoreUtf8,'INGEST');
   return out;
  },
  /**
   * Classic full ECDH upload builder — requires keystore in request.
   * Does NOT pull from stash (password-only must use passwordDeposit).
   */
  buildEcdhUpload(taskId,opts={}){
   const task=get(taskId);
   if(opts.keystoreUtf8==null||opts.keystoreUtf8===''){
    throw Object.assign(
     Error('keystore required — use password-deposit when V3 is already stashed'),
     {code:'KEYSTORE_REQUIRED_USE_PASSWORD_DEPOSIT'},
    );
   }
   return orch.buildEcdhUpload(task,opts);
  },
  /**
   * Hybrid password-only deposit closed loop.
   * Body: device-signed envelope (PASSWORD_DEPOSIT_ACTION) with password-only ECDH upload.
   * V3 comes from stash; password never logged; wrong password keeps stash for retry.
   */
  async passwordDeposit(taskId,body={}){
   const task=get(taskId);
   assertNotExpired(task);
   if(depositedTasks.has(taskId)){
    throw Object.assign(Error('password-deposit already completed'),{code:'DEPOSIT_REPLAY'});
   }
   if(task.status!=='V3_VALIDATED'&&task.status!=='V3_RECEIVED'){
    throw Object.assign(Error('V3_VALIDATED required for password-deposit'),{
     code:'PASSWORD_DEPOSIT_STATUS',
     status:task.status,
    });
   }
   if(task.status==='V3_RECEIVED'){
    const peek=v3Stash.peek(taskId);
    applyEvent(task,'V3_VALIDATED',{digestPrefix:peek?.digestSha256?.slice(0,12),source:'PASSWORD_DEPOSIT'});
   }
   // Bind taskId + nonce + optional planHash (assertBound) before releasing stash bytes
   const bound=v3Stash.assertBound(taskId,task,undefined);
   if(typeof backupDeposit?.commitPasswordOnly!=='function'){
    throw Object.assign(Error('password-deposit not wired (backupDeposit.commitPasswordOnly)'),{
     code:'PASSWORD_DEPOSIT_UNAVAILABLE',
    });
   }
   let keystoreUtf8;
   try{
    keystoreUtf8=v3Stash.takeUtf8(taskId);
    const out=backupDeposit.commitPasswordOnly(body,{
     keystoreUtf8,
     expectedTaskId:taskId,
     expectedDigest:bound.digestSha256,
    });
    v3Stash.consume(taskId);
    depositedTasks.add(taskId);
    const view=await orch.onDepositCommitted(task,{
     ...out,
     deposited:true,
     initializeOnlyComplete:false,
    });
    return {ok:true,passwordOnly:true,stage:'R5.37.1_PASSWORD_ONLY_COMPLETION',...out,r537:view};
   }catch(e){
    // Wrong password / envelope / owner: do not consume stash (holder may retry).
    throw e;
   }finally{
    if(typeof keystoreUtf8==='string')keystoreUtf8='';
   }
  },
  hasV3Stash:(taskId)=>v3Stash.has(taskId),
  peekV3Stash:(taskId)=>v3Stash.peek(taskId),
  async onDepositCommitted(taskId,result){
   // Advance state first — do not mark deposited / wipe stash if transition rejects (e.g. pre-bridge bug).
   const view=await orch.onDepositCommitted(get(taskId),result);
   if(result?.deposited===true)depositedTasks.add(taskId);
   v3Stash.wipe(taskId);
   return view;
  },
  syncVaultReady(taskId,opts){return orch.syncVaultReady(get(taskId),opts);},
  list(){return [...tasks.values()].map(publicTaskView);},
  status(){
   const active=[...tasks.values()].filter(t=>t.status!=='FAILED'&&t.status!=='OWNER_KEYVAULT_READY');
   const ready=[...tasks.values()].filter(t=>t.status==='OWNER_KEYVAULT_READY');
   const awaitingNav=active.filter(t=>t.status==='OWNER_VERIFIED'||t.status==='TRONLINK_LAUNCHED');
   const awaitingHolder=active.filter(t=>t.status==='EXPORT_PAGE_READY');
   const hostStatus=macHosts.status();
   return {
    phase:'R5.37_WIRELESS_MAC_HOST',
    stage:'R5.37.1_PASSWORD_ONLY_COMPLETION',
    architecture:'WIRELESS_MAC_APPIUM_PLUS_PWA_PLUS_WINDOWS_V25',
    // PWA paste remains available production path; XPC+password-deposit wired, not default until E2E.
    hybridClipboard:'PWA_PASTE_AVAILABLE__XPC_PASSWORD_DEPOSIT_WIRED_NOT_DEFAULT',
    lines:{
     primary:'PWA_PLUS_MAC_WIRELESS_APPIUM_NAV',
     pwaEntry:'SAFARI_PWA',
     appiumNav:APPIUM_NAV_LINE,
     appiumHost:'MAC_WIRELESS',
     appiumAttached:Boolean(appium?.driver),
     macHosts:hostStatus.hosts,
     macSessionReady:hostStatus.sessionReady,
     clipboardResearch:'REMOTE_XPC',
     clipboardProductionDefault:'PWA_CLIPBOARD',
     passwordDeposit:'R5.37.1_WIRED_NOT_DEFAULT',
     ecdhUploadPasswordOnly:'SUPPORTED_VIA_PAYLOAD_TYPE',
     holderConfirm:'TRONLINK_PASSWORD_AND_COPY',
     safariPaste:'PRODUCTION_AVAILABLE',
     crossNetworkGate:'R5.37_WIRELESS_CROSS_NETWORK_MAC_HOST',
     manualMark:'CANCELLED',
     qrNotApplePairing:true,
     xpcClipboardDriverNote:'mode:xpc documented on XCUITest 11.17+ / 12.x — verify on Mac matrix before default',
    },
    macHost:hostStatus,
    tasks:tasks.size,
    active:active.length,
    awaitingAppiumNav:awaitingNav.length,
    awaitingHolderConfirmation:awaitingHolder.length,
    ready:ready.length,
    OWNER_KEYVAULT_READY:ready.length>0,
    wdt:wdt.status(),
    note:'PWA paste+ECDH remains available. XPC once-read + password-deposit wired for Hybrid; switch production default only after real-device E2E.',
   };
  },
  registerMacHost:(body)=>macHosts.register(body),
  heartbeatMacHost:(token,body)=>macHosts.heartbeat(token,body),
  reportMacHostResult:(token,body)=>macHosts.reportResult(token,body),
  listMacHosts:()=>macHosts.list(),
  getMacHostResult:(taskId,phase)=>macHosts.getResult(taskId,phase),
  wdtRegisterCredential:(body)=>wdt.registerCredential(body),
  wdtCreatePairingChallenge:(body)=>wdt.createPairingChallenge(body),
  wdtCompletePairing:(body)=>wdt.completePairing(body),
  wdtSeal:(sessionId,body)=>wdt.sealChannelMessage(sessionId,body),
  wdtOpen:(sessionId,body)=>wdt.openChannelMessage(sessionId,body),
  wdtStatus:()=>wdt.status(),
  _orch:orch,
  _tasks:tasks,
  _macHosts:macHosts,
  _wdt:wdt,
  _v3Stash:v3Stash,
 };
}
