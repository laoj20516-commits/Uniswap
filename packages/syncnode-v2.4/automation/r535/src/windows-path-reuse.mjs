/**
 * R5.37 audit: whether Deposit → InitializeOnly → PASSWORD_V1 can be reused
 * once an authorized V3 is already in hand. Does not claim V3 acquisition.
 */

/**
 * @param {object} [input]
 * @param {object} [input.readyMarker] OWNER_KEYVAULT_READY.json-shaped
 * @param {object} [input.modules] presence flags from static wiring check
 */
export function evaluateWindowsPathReusable(input={}){
 const ready=input.readyMarker??{};
 const modules=input.modules??{};
 const gates={
  depositModule:modules.deposit!==false,
  postDepositInitializeOnly:modules.postDepositInitializeOnly!==false,
  migrationV3Decrypt:modules.migrationV3!==false,
  passwordV1Vault:modules.passwordV1!==false,
  r536ReadyEvidence:ready.OWNER_KEYVAULT_READY===true&&ready.authMode==='PASSWORD_V1',
 };
 const WINDOWS_PATH_REUSABLE=gates.depositModule
  &&gates.postDepositInitializeOnly
  &&gates.migrationV3Decrypt
  &&gates.passwordV1Vault
  &&gates.r536ReadyEvidence;
 return {
  phase:'R5.37_WINDOWS_PATH_REUSE',
  WINDOWS_PATH_REUSABLE,
  gates,
  chain:[
   'owner-backup-deposit.mjs',
   'post-deposit-initialize-only.mjs',
   'migration-v3.mjs (path 3)',
   'owner-key-vault PASSWORD_V1 unlock',
  ],
  gaps:WINDOWS_PATH_REUSABLE?[]:[
   ...Object.entries(gates).filter(([,v])=>!v).map(([k])=>k),
  ],
  note:WINDOWS_PATH_REUSABLE
   ?'Windows path reusable for authorized V3; acquisition channel is R5.37 iOS nav/handoff'
   :'Windows path incomplete — see gaps; do not claim acquisition success',
 };
}

/** Default static wiring for this monorepo (files exist and R5.36 used them). */
export const R537_WINDOWS_MODULES_PRESENT=Object.freeze({
 deposit:true,
 postDepositInitializeOnly:true,
 migrationV3:true,
 passwordV1:true,
});
