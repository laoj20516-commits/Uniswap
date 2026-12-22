/**
 * R5.36 Live Dependencies injection into existing V2.5 boot.
 * Wires automation/r535 production adapters to the same objects v25-main already creates.
 * PRODUCTION_E2E_SUCCESS stays false unless a validated evidence marker exists outside the repo
 * (written by scripts/r536-e2e-evidence.mjs after explicit #6 release). Never opens a separate demo process.
 */
import fs from 'node:fs';
import path from 'node:path';
import {createProductionAdapters} from '../automation/r535/src/production-adapters.mjs';
import {createWalletCliAdapter,hasLocalWalletCliBin,requireWalletCliQueryAddress} from '../automation/r535/src/wallet-cli-adapter.mjs';
import {createTronlinkCliAdapter,hasLocalTronlinkCliBin} from '../automation/r535/src/tronlink-cli-adapter.mjs';
import {
 buildExtensionSignPlan,
 assertTransferMatchesPlan,
} from '../automation/r535/src/tronlink-cli-extension-plan.mjs';
import {receiveAndInitialize,executeApprovedUsdt,signOwnerPermissionAfterUnlock,auditEvidence} from '../automation/r535/src/workflow.mjs';
import {buildV3HandoffEvidence,V3_HANDOFF_STEPS} from '../automation/r535/src/v3-handoff-evidence.mjs';
import {isValidProductionE2eMarker} from '../automation/r535/src/e2e-evidence.mjs';
import {createR537MigrationService} from '../automation/r537/r537-migration-service.mjs';
import {createProductionWdt} from '../automation/r537/wdt-webauthn-adapter.mjs';

function envFlag(name){
 const v=process.env[name];
 if(v==='0'||v==='false')return false;
 if(v==='1'||v==='true')return true;
 return null;
}

/** On when explicit true/object, or local package bin exists; off when false / env=0. */
function wantOptionalCli(param,envName,hasLocal){
 if(param===false)return false;
 if(param&&typeof param==='object')return true;
 if(param===true)return true;
 const flag=envFlag(envName);
 if(flag===false)return false;
 if(flag===true)return true;
 return hasLocal()===true;
}

function readProductionE2eSuccess(){
 const dir=process.env.R536_EVIDENCE_DIR||path.join(process.env.USERPROFILE||process.env.HOME||'','SyncNodeEvidence','R536');
 const file=process.env.R536_E2E_EVIDENCE_FILE||path.join(dir,'PRODUCTION_E2E_SUCCESS.json');
 try{
  if(!file||!path.isAbsolute(file)||!fs.existsSync(file))return {ok:false,file};
  const doc=JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));
  return {ok:isValidProductionE2eMarker(doc),file,doc};
 }catch{return {ok:false,file};}
}

/**
 * @param {object} deps live objects from v25-main
 * @param {boolean} [deps.broadcastEnabled]
 * @param {boolean|object} [deps.walletCli] false=off; true|undefined honor V25_WALLET_CLI; object=injected adapter
 * @param {boolean|object} [deps.tronlinkCli] false=off; true|undefined honor V25_TRONLINK_CLI; object=injected adapter
 */
export async function createR536LiveDeps({
 deviceGate=null,
 engine=null,
 services=null,
 ownerVault=null,
 migration=null,
 backupDeposit=null,
 broadcastEnabled=false,
 walletCli=undefined,
 tronlinkCli=undefined,
}={}){
 let cli=null;
 let walletCliProbe={enabled:false,installed:false};
 let tlCli=null;
 let tronlinkCliProbe={enabled:false,installed:false};

 const wantCli=wantOptionalCli(walletCli,'V25_WALLET_CLI',hasLocalWalletCliBin);
 if(walletCli&&typeof walletCli==='object'){
  cli=walletCli;
  walletCliProbe={enabled:true,installed:true,via:'INJECTED'};
 }else if(wantCli){
  try{
   cli=createWalletCliAdapter({network:process.env.V25_WALLET_CLI_NETWORK||'nile'});
   const probe=await cli.probe();
   walletCliProbe={enabled:true,installed:true,version:probe.version??null,network:probe.network??'nile',bin:probe.bin??null,via:'PACKAGE_LOCAL_OR_PATH'};
  }catch(e){
   cli=null;
   walletCliProbe={enabled:true,installed:false,error:e.code||String(e.message||e).slice(0,160)};
  }
 }

 const wantTl=wantOptionalCli(tronlinkCli,'V25_TRONLINK_CLI',hasLocalTronlinkCliBin);
 if(tronlinkCli&&typeof tronlinkCli==='object'){
  tlCli=tronlinkCli;
  tronlinkCliProbe={enabled:true,installed:true,via:'INJECTED',role:'EXTENSION_SIGN_OPTIONAL'};
 }else if(wantTl){
  try{
   tlCli=createTronlinkCliAdapter({network:process.env.V25_TRONLINK_CLI_NETWORK||'nile'});
   const probe=await tlCli.probe();
   tronlinkCliProbe={enabled:true,installed:true,version:probe.version??null,network:probe.network??'nile',bin:probe.bin??null,role:'EXTENSION_SIGN_OPTIONAL',replacesKeyVault:false,via:'PACKAGE_LOCAL_OR_PATH'};
  }catch(e){
   tlCli=null;
   tronlinkCliProbe={enabled:true,installed:false,error:e.code||String(e.message||e).slice(0,160)};
  }
 }

 const adapters=createProductionAdapters({
  deviceGate,engine,services,ownerVault,migration,backupDeposit,walletCli:cli,tronlinkCli:tlCli,broadcastEnabled,
 });

 const liveDeps={
  deviceGate:Boolean(deviceGate),
  engine:Boolean(engine),
  services:Boolean(services),
  ownerVault:Boolean(ownerVault),
  migration:Boolean(migration),
  backupDeposit:Boolean(backupDeposit),
  walletCli:Boolean(cli),
  tronlinkCli:Boolean(tlCli),
  broadcastEnabled:broadcastEnabled===true,
 };

 let r537Migration=null;

 function status(){
  const vault=typeof ownerVault?.status==='function'?ownerVault.status():null;
  const e2e=readProductionE2eSuccess();
  const ready=vault?.configured===true&&vault?.authMode==='PASSWORD_V1';
  const r537=r537Migration?.status?.()??{phase:'R5.37_NOT_ATTACHED',OWNER_KEYVAULT_READY:false};
  return {
   phase:e2e.ok?'R5.36_E2E_COMPLETE':'R5.36_LIVE_DEPS',
   progressDoc:'R5.36-PROGRESS.zh.md',
   r537ProgressDoc:'R5.37-V3-ACQUISITION.zh.md',
   step1LiveDeps:'COMPLETE',
   step2V3Handoff:ready?'COMPLETE':'IN_PROGRESS',
   step3WalletCli:liveDeps.walletCli?'COMPLETE':'PENDING',
   step3bTronlinkCli:liveDeps.tronlinkCli?'COMPLETE':'PENDING',
   step6E2eEvidence:e2e.ok?'COMPLETE':'PENDING',
   baseline:'R5.35-STATUS-BASELINE.zh.md',
   mainPathDoc:'R5.36-MAIN-PATH.zh.md',
   mainPath:{
    keyVaultUnlock:'POST /api/owner-vault/password/unlock → unlockToken',
    ownerSignPort:'signOwnerPermissionWithUnlock / authorizeWithUnlock (PASSWORD_V1)',
    independentSignerS:'executeApprovedUsdt → engine.execute (SignPort)',
    e2eEvidence:'npm run automation:r536:e2e-check | automation:r536:e2e-evidence',
   },
   productionInterfaceIntegration:true,
   productionReady:adapters.meta.productionReady===true,
   authMode:adapters.meta.authMode,
   passkeyRequired:false,
   liveDeps:{...liveDeps,walletCliProbe,tronlinkCliProbe,r537:Boolean(r537Migration)},
   ownerVaultConfigured:vault?.configured===true,
   ownerVaultAuthMode:vault?.authMode??null,
   // True only when validated desensitized marker exists (R5.36 #6 explicit release).
   PRODUCTION_E2E_SUCCESS:e2e.ok===true,
   e2eEvidenceFile:e2e.ok?e2e.file:null,
   r537,
   note:e2e.ok
    ?'PRODUCTION_E2E_SUCCESS from validated SyncNodeEvidence/R536 marker (real Nile #2–#5); R5.37 channel tracked under r537'
    :'Local tests do not equal production acceptance; Nile E2E incomplete until #6 evidence marker',
  };
 }

 /** Pending DeviceApproval plans for extension sign: deviceRequestId → {plan, planHash, transfer, expiresAt}. */
 const pendingExtensionSigns=new Map();

 /**
  * Start phone DeviceApproval for an extension transfer (options step).
  * @param {object} opts
  * @param {string} opts.owner session Owner (hex41/base58)
  * @param {object} opts.approvalRelay createV24ApprovalClient
  * @param {string} opts.deviceId
  */
 async function beginExtensionSignApproval({
  owner,
  approvalRelay,
  deviceId,
  type,
  toAddress,
  amount,
  contract=null,
  now=Date.now(),
 }={}){
  if(!tlCli)throw Object.assign(Error('Install @tronlink/tronlink-cli in syncnode-v2.4'),{code:'TRONLINK_CLI_OFF'});
  if(!approvalRelay||typeof approvalRelay.request!=='function'){
   throw Object.assign(Error('DeviceApproval relay required for extension sign'),{code:'DEVICE_APPROVAL_RELAY_REQUIRED'});
  }
  if(typeof deviceId!=='string'||!/^[0-9a-f]{64}$/.test(deviceId)){
   throw Object.assign(Error('deviceId must be 64-char hex'),{code:'DEVICE_ID_REQUIRED'});
  }
  const built=buildExtensionSignPlan({owner,type,toAddress,amount,contract,now});
  const r=await approvalRelay.request({
   deviceId,
   plan:built.plan,
   planHash:built.planHash,
   nonce:built.nonce,
   expiresAt:built.expiresAt,
  });
  pendingExtensionSigns.set(r.id,{
   plan:built.plan,
   planHash:built.planHash,
   transfer:built.transfer,
   expiresAt:built.expiresAt,
   deviceId,
  });
  return {
   deviceRequestId:r.id,
   plan:built.plan,
   planHash:built.planHash,
   nonce:built.nonce,
   expiresAt:built.expiresAt,
   transfer:built.transfer,
   confirmExtensionSignRequired:true,
   deviceApprovalRequired:true,
  };
 }

 /**
  * Parallel extension-sign channel. Never replaces KeyVault/SignPort.
  * Always requires confirmExtensionSign:true + DeviceApproval (plan + approval).
  */
 async function extensionSignTransfer(body={}){
  if(!tlCli)throw Object.assign(Error('Install @tronlink/tronlink-cli in syncnode-v2.4 (or set V25_TRONLINK_CLI=true)'),{code:'TRONLINK_CLI_OFF'});
  if(body.confirmExtensionSign!==true)throw Object.assign(Error('confirmExtensionSign:true required'),{code:'CONFIRM_REQUIRED'});
  if(body.replacesKeyVault===true||body.replacesSignPort===true){
   throw Object.assign(Error('Extension channel must not claim to replace KeyVault/SignPort'),{code:'BOUNDARY'});
  }

  let plan=body.plan||null;
  const deviceApproval=body.deviceApproval||null;
  if(body.deviceRequestId&&body._pending){
   plan=body._pending.plan;
  }
  if(!deviceApproval||!plan){
   throw Object.assign(Error('DeviceApproval + plan required (use sign/options → phone approve → sign with deviceRequestId)'),{code:'DEVICE_APPROVAL_REQUIRED'});
  }
  if(!deviceGate){
   throw Object.assign(Error('deviceGate required for extension sign DeviceApproval verify'),{code:'DEVICE_GATE_REQUIRED'});
  }
  await adapters.verifyDeviceApproval({deviceApproval,plan});
  const transfer=assertTransferMatchesPlan(plan,{
   type:body.type,
   toAddress:body.toAddress,
   amount:body.amount,
   contract:body.contract??null,
  });

  const localBroadcast=body.localBroadcast===true;
  if(localBroadcast&&broadcastEnabled!==true){
   throw Object.assign(Error('localBroadcast requires V25_ALLOW_BROADCAST on the live process'),{code:'BROADCAST_DISABLED'});
  }
  if(body.deviceRequestId)pendingExtensionSigns.delete(body.deviceRequestId);
  return tlCli.transferSign({
   type:transfer.type,
   toAddress:transfer.toAddress,
   amount:transfer.amount,
   contract:transfer.contract??null,
   localBroadcast,
   feeLimit:body.feeLimit??null,
  });
 }

 /** Peek pending plan (does not consume). Consumed in extensionSignTransfer after gates pass. */
 function takePendingExtensionSign(deviceRequestId){
  const row=pendingExtensionSigns.get(deviceRequestId)||null;
  if(!row)return null;
  if(row.expiresAt<=Date.now()){
   pendingExtensionSigns.delete(deviceRequestId);
   return null;
  }
  return row;
 }

 /** Query/dry-run via Wallet CLI — never signs unless caller later adds gated wait mode. */
 async function walletCliPermissionShow(body={}){
  if(!cli)throw Object.assign(Error('Install @tron-walletcli/wallet-cli in syncnode-v2.4 (or set V25_WALLET_CLI=true)'),{code:'WALLET_CLI_OFF'});
  const address=requireWalletCliQueryAddress(body.address??body.account);
  return cli.permissionShow(address);
 }

 async function walletCliAccountInfo(body={}){
  if(!cli)throw Object.assign(Error('Install @tron-walletcli/wallet-cli in syncnode-v2.4 (or set V25_WALLET_CLI=true)'),{code:'WALLET_CLI_OFF'});
  const address=requireWalletCliQueryAddress(body.address??body.account);
  return cli.accountInfo(address);
 }

 async function tronlinkCliBalance(body={}){
  if(!tlCli)throw Object.assign(Error('Install @tronlink/tronlink-cli in syncnode-v2.4'),{code:'TRONLINK_CLI_OFF'});
  if(!body.address)throw Object.assign(Error('address required'),{code:'ADDRESS_REQUIRED'});
  return tlCli.balance(body.address);
 }

 return {
  adapters,
  walletCli:cli,
  tronlinkCli:tlCli,
  beginExtensionSignApproval,
  takePendingExtensionSign,
  extensionSignTransfer,
  walletCliPermissionShow,
  walletCliAccountInfo,
  tronlinkCliBalance,
  workflow:{
   receiveAndInitialize,
   /** PASSWORD_V1 unlockToken → Owner SignPort (permission / plan). */
   signOwnerPermissionAfterUnlock:(opts)=>signOwnerPermissionAfterUnlock({...opts,adapters}),
   /** DeviceApproval → Independent Signer S via engine (not KeyVault P). */
   executeApprovedUsdt,
   auditEvidence,
  },
  signOwnerPermissionWithUnlock:(body)=>adapters.signOwnerPermissionWithUnlock(body),
  status,
  /** Attach after postDepositInitializeOnly exists (v25-main). */
  attachR537({postDepositInitializeOnly=null,backupDeposit:dep=null,origin=null,rpId=null}={}){
   // Production WDT uses createWebAuthnDevices (@simplewebauthn/server); soft-fail keeps V2.5 up if origin unset.
   let wdt=undefined;
   let wdtMeta=null;
   if(origin){
    try{
     const prod=createProductionWdt({origin,rpId:rpId||undefined});
     wdt=prod.wdt;
     wdtMeta={productionVerifier:true,origin:prod.origin,rpId:prod.rpId};
    }catch(e){
     wdtMeta={productionVerifier:false,error:String(e.message||e).slice(0,160)};
    }
   }
   r537Migration=createR537MigrationService({
    ownerVault,
    postDepositInitializeOnly,
    backupDeposit:dep||backupDeposit,
    ...(wdt?{wdt}:{}),
    wdtOpts:wdt?undefined:{origin:origin||null,rpId:rpId||null},
   });
   if(wdtMeta)r537Migration._wdtMeta=wdtMeta;
   return r537Migration;
  },
  getR537:()=>r537Migration,
  /** R5.36 #2 evidence snapshot from live vault (no secrets). */
  v3HandoffEvidence({migrationEvidence=null,depositMeta=null}={}){
   return buildV3HandoffEvidence({
    ownerVaultStatus:typeof ownerVault?.status==='function'?ownerVault.status():null,
    r536Status:status(),
    migrationEvidence,
    depositMeta,
   });
  },
  v3HandoffSteps:V3_HANDOFF_STEPS,
 };
}
