/**
 * R5.36 #6 — desensitized full Nile E2E evidence.
 * Never includes passwords, private keys, unlock tokens, or raw V3 JSON.
 * SUCCESS requires real hex64 txIDs — event names alone are not enough.
 */

const TXID=/^[0-9a-f]{64}$/i;
export function isNileTxId(value){
 return typeof value==='string'&&TXID.test(value);
}

/**
 * @param {object} input
 * @param {object} [input.ready] OWNER_KEYVAULT_READY marker
 * @param {object} [input.step3] Wallet CLI step marker
 * @param {object} [input.step4] Active #3 verified marker
 * @param {object} [input.step5] USDT success marker
 * @param {object} [input.live] {ownerVaultConfigured,authMode,broadcastEnabled,walletCli,OWNER_KEYVAULT_READY}
 * @param {object} [input.chain] {signerInActive3,activeIds,permissionShowOk}
 */
export function buildProductionE2eEvidence(input={}){
 const ready=input.ready??{};
 const step3=input.step3??{};
 const step4=input.step4??{};
 const step5=input.step5??{};
 const live=input.live??{};
 const chain=input.chain??{};

 const usdtTxId=step5.usdtTxId||step5.usdt?.txID||null;
 const permissionTxId=step4.permissionTxId||null;

 const gates={
  ownerKeyvaultReady:ready.OWNER_KEYVAULT_READY===true||live.OWNER_KEYVAULT_READY===true,
  authModePasswordV1:(ready.authMode||live.authMode)==='PASSWORD_V1',
  walletCliLive:live.walletCli===true||step3.walletCli?.liveInV25===true||step3.event!=null,
  active3IncludesSigner:step4.signerInActive3===true||step4.active3?.includesSigner===true||chain.signerInActive3===true,
  usdtCompleted:isNileTxId(usdtTxId),
  permissionTxRecorded:isNileTxId(permissionTxId),
  broadcastWasEnabled:step4.broadcastEnabled===true||live.broadcastEnabled===true,
  permissionRereadOk:chain.signerInActive3===true||chain.permissionShowOk===true,
 };

 // Full claim: READY + PASSWORD_V1 + Active#3 + real USDT txID + (permission txID or live re-read).
 const PRODUCTION_E2E_SUCCESS=gates.ownerKeyvaultReady
  &&gates.authModePasswordV1
  &&gates.active3IncludesSigner
  &&gates.usdtCompleted
  &&(gates.permissionTxRecorded||gates.permissionRereadOk);

 return {
  phase:'R5.36_6_FULL_E2E',
  baseline:'R5.35-STATUS-BASELINE.zh.md',
  progressDoc:'R5.36-PROGRESS.zh.md',
  mainPathDoc:'R5.36-MAIN-PATH.zh.md',
  capturedAt:new Date().toISOString(),
  OWNER_KEYVAULT_READY:gates.ownerKeyvaultReady,
  PRODUCTION_E2E_SUCCESS,
  authMode:ready.authMode||live.authMode||'PASSWORD_V1',
  passkeyRequired:false,
  ownerBase58:ready.ownerBase58||step4.ownerBase58||null,
  signerBase58:step4.signerBase58||null,
  gates,
  steps:{
   step1LiveDeps:true,
   step2V3Handoff:gates.ownerKeyvaultReady,
   step3WalletCli:gates.walletCliLive,
   step4Active3:gates.active3IncludesSigner,
   step5Usdt:gates.usdtCompleted,
   step6EvidencePack:PRODUCTION_E2E_SUCCESS,
  },
  chain:{
   permissionTxId:isNileTxId(permissionTxId)?permissionTxId.toLowerCase():null,
   usdtTxId:isNileTxId(usdtTxId)?String(usdtTxId).toLowerCase():null,
   proofTxId:isNileTxId(step5.proofTxId)?String(step5.proofTxId).toLowerCase():null,
   activeIds:chain.activeIds||null,
   signerInActive3:gates.active3IncludesSigner,
   permissionShowOk:chain.permissionShowOk===true,
  },
  evidenceFiles:{
   ready:'OWNER_KEYVAULT_READY.json',
   step3:'R536_STEP3_WALLET_CLI.json',
   step4:'R536_STEP4_ACTIVE3_VERIFIED.json',
   step5:'R536_STEP5_USDT.json',
  },
  note:PRODUCTION_E2E_SUCCESS
   ?'Full Nile E2E evidence pack assembled from real-device steps #2–#5; no secrets included.'
   :'E2E incomplete — need READY + PASSWORD_V1 + Active#3 + hex64 USDT txID + (permission txID or live permission re-read).',
 };
}

/** Validate a written PRODUCTION_E2E_SUCCESS marker (API consumption). */
export function isValidProductionE2eMarker(doc){
 if(!doc||typeof doc!=='object')return false;
 if(doc.PRODUCTION_E2E_SUCCESS!==true)return false;
 if(doc.OWNER_KEYVAULT_READY!==true)return false;
 if(doc.gates?.active3IncludesSigner!==true&&doc.chain?.signerInActive3!==true)return false;
 if(!isNileTxId(doc.chain?.usdtTxId))return false;
 const permOk=isNileTxId(doc.chain?.permissionTxId)||doc.chain?.signerInActive3===true||doc.chain?.permissionShowOk===true;
 if(!permOk)return false;
 return true;
}
