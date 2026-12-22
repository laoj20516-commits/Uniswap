/**
 * R5.37 — desensitized Keystore data-flow map (research + product consumption).
 * Does not claim automated V3 acquisition. Path 1/2 (internal keyring) are never merged into path 3.
 */

export const V3_ACQUISITION_PATHS=Object.freeze({
 internalKeyring:'PATH_1_OR_2_TRONLINK_PRIVATE_STORAGE',
 officialExportV3:'PATH_3_OFFICIAL_KEYSTORE_V3',
 syncNodeConsumer:'MIGRATION_V3_INSPECT_DECRYPT',
});

/** Static map: stages SyncNode may research vs consume. */
export function buildOfficialExportV3FlowMap(){
 return {
  phase:'R5.37_KEYSTORE_FLOW',
  capturedAt:new Date().toISOString(),
  separation:{
   doNotMergeInternalKeyringWithOfficialV3:true,
   passwordDoesNotGrantCrossAppStorageAccess:true,
   shareExtensionNotAPrerequisite:true,
  },
  stages:[
   {id:'create_encrypt_store',consumes:false,note:'TronLink internal keyring (paths 1/2); research only'},
   {id:'official_export_gate',consumes:false,note:'Holder password/passkey check inside TronLink UI before GET_KEY_STORE'},
   {id:'official_export_v3_json',consumes:true,path:V3_ACQUISITION_PATHS.officialExportV3,note:'Ethereum-style keystore v3 from official backup UI'},
   {id:'pwa_handoff',consumes:true,note:'Clipboard or paste into Safari PWA — not Share Extension gate'},
   {id:'ecdh_deposit',consumes:true,note:'Existing owner-backup-deposit'},
   {id:'windows_inspect_decrypt',consumes:true,path:V3_ACQUISITION_PATHS.syncNodeConsumer,module:'migration-v3.mjs'},
  ],
  inspectAcceptance:{
   module:'packages/sync-node-tron/scripts/unified-workflow/migration-v3.mjs',
   version:3,
   cipher:'aes-128-ctr',
   kdf:['scrypt','pbkdf2'],
   observedTronLinkScryptN:65536,
   maxBytes:65536,
   plaintextFieldsForbidden:['privateKey','privateKeyHex','mnemonic','mnemonicPhrase','password','seed'],
   addressAuthority:'derived_from_decrypted_P',
  },
  claims:{
   staticCoreAnalysisEqualsAutomatedAcquisition:false,
   navigationEqualsExportSuccess:false,
  },
 };
}

/** Channel readiness requires all acquisition fields; Windows reuse is orthogonal. */
export function evaluateV3AcquisitionChannel(fields={}){
 const nav=fields.NAV_REACHED_EXPORT_SCREEN===true;
 const holder=fields.HOLDER_EXPORT_CONFIRMED===true;
 const v3=fields.V3_IN_PWA===true;
 const windows=fields.WINDOWS_PATH_REUSABLE===true;
 return {
  V3_ACQUISITION_CHANNEL_READY:nav&&holder&&v3,
  NAV_REACHED_EXPORT_SCREEN:nav,
  HOLDER_EXPORT_CONFIRMED:holder,
  V3_IN_PWA:v3,
  WINDOWS_PATH_REUSABLE:windows,
  note:nav&&holder&&v3
   ?'Official export handoff channel ready (Windows path evaluated separately)'
   :'Channel incomplete — require nav + holder confirm + V3 in PWA; do not use Windows reuse alone',
 };
}
