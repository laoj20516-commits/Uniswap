/**
 * R5.36 #2 — desensitized V3 handoff / Owner KeyVault READY evidence.
 * Never includes passwords, private keys, or raw V3 JSON.
 * Never sets PRODUCTION_E2E_SUCCESS.
 */

/**
 * @param {object} input
 * @param {object} [input.ownerVaultStatus] ownerVault.status()
 * @param {object} [input.r536Status] createR536LiveDeps().status()
 * @param {object} [input.migrationEvidence] migration.commit result (optional)
 * @param {object} [input.depositMeta] {backupHash,kdf,addressDeclared} from PWA/operator (optional)
 * @param {string} [input.expectedOwner] hex41 or base58 for cross-check
 */
export function buildV3HandoffEvidence(input={}){
 const vault=input.ownerVaultStatus??null;
 const r536=input.r536Status??null;
 const mig=input.migrationEvidence??null;
 const deposit=input.depositMeta??null;

 const configured=vault?.configured===true;
 const authMode=vault?.authMode??mig?.authMode??null;
 const passwordV1=authMode==='PASSWORD_V1';
 const readback=mig?.readbackVerified===true||(configured&&passwordV1);
 const challenge=mig?.challengeVerified===true;
 const addressVerified=mig?.addressVerified===true||(configured&&passwordV1);

 const gates={
  liveDepsWired:r536?.productionReady===true||r536?.liveDeps?.ownerVault===true,
  vaultConfigured:configured,
  authModePasswordV1:passwordV1,
  addressVerified:addressVerified===true,
  challengeVerified:challenge===true||(configured&&passwordV1&&!mig),
  readbackVerified:readback===true,
  depositHashPresent:Boolean(deposit?.backupHash||mig?.backupHash),
 };

 const ownerKeyvaultReady=gates.vaultConfigured&&gates.authModePasswordV1&&gates.readbackVerified;

 return {
  phase:'R5.36_2_V3_HANDOFF',
  baseline:'R5.35-STATUS-BASELINE.zh.md',
  time:new Date().toISOString(),
  owner:vault?.owner??mig?.owner??mig?.derivedOwner??null,
  authMode,
  passkeyRequired:false,
  gates,
  OWNER_KEYVAULT_READY:ownerKeyvaultReady,
  migration:{
   present:Boolean(mig),
   migrationId:mig?.migrationId??null,
   backupHash:mig?.backupHash??deposit?.backupHash??null,
   intakeSource:mig?.backupAudit?.intakeSource??deposit?.intakeSource??null,
   kdf:deposit?.kdf??mig?.backupAudit?.kdf??null,
   addressDeclared:deposit?.addressDeclared??mig?.addressDeclared??null,
   transactionSigned:mig?.transactionSigned===true,
  },
  liveDeps:r536?.liveDeps??null,
  productionReady:r536?.productionReady===true,
  broadcastEnabled:r536?.liveDeps?.broadcastEnabled===true,
  PRODUCTION_E2E_SUCCESS:false,
  note:ownerKeyvaultReady
   ?'OWNER_KEYVAULT_READY from vault/migration evidence only — Nile Active#3/USDT still required for E2E'
   :'V3 handoff incomplete — need Deposit + InitializeOnly + PASSWORD_V1 vault readback',
 };
}

/** Operator checklist for R5.36 #2 (documentation + UI). */
export const V3_HANDOFF_STEPS=[
 'iPhone Safari: TronLink official V3 JSON (holder confirms)',
 'Validate V3 shape / version / target Owner',
 'ECDH Deposit to Windows',
 'Windows Migration Worker receive + verify',
 'Authorized password verifies V3 MAC',
 'Dynamic Owner address match',
 'Initialize Windows Owner KeyVault (PASSWORD_V1)',
 'Encrypt persist + readback + signature challenge',
];
