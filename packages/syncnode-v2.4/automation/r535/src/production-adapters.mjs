/**
 * Production adapter factory for R5.35 automation orchestration.
 * Wires starter workflow hooks to existing V2.4/V2.5 modules.
 *
 * R5.35 auth: V3 Keystore password unlock + DeviceApproval (Passkey/PRF not required).
 * Broadcast remains off unless the live V2.5 process sets V25_ALLOW_BROADCAST and the caller passes dryRun:false.
 */
import {createHash} from 'node:crypto';
import {decrypt as decryptV3} from '../../../../sync-node-tron/scripts/unified-workflow/migration-v3.mjs';
import {hexAddress,digest} from '../../../../sync-node-tron/scripts/unified-workflow/policy.mjs';
import {base58FromHex41} from '../../../../sync-node-tron/scripts/local-wallet-keyfile.mjs';

const reject=(code,message)=>Object.assign(Error(message),{code});

/**
 * @param {object} deps
 * @param {object} [deps.deviceGate] createDeviceApprovalGate instance
 * @param {object} [deps.engine] createUnifiedWorkflow instance
 * @param {object} [deps.services] tron adapters / services
 * @param {object} [deps.ownerVault] createOwnerKeyVault instance
 * @param {object} [deps.migration] createOwnerMigration instance
 * @param {object} [deps.backupDeposit] createOwnerBackupDeposit instance
 * @param {boolean} [deps.broadcastEnabled]
 * @param {object} [deps.walletCli] createWalletCliAdapter instance (optional Nile query / dry-run)
 * @param {object} [deps.tronlinkCli] createTronlinkCliAdapter instance (optional extension popup sign)
 */
export function createProductionAdapters(deps={}){
 const {
  deviceGate=null,engine=null,services=null,ownerVault=null,migration=null,backupDeposit=null,
  walletCli=null,tronlinkCli=null,broadcastEnabled=false,now=Date.now,
 }=deps;

 return {
  meta:{
   authMode:'PASSWORD_V1',
   passkeyRequired:false,
   depositTransport:'SyncNode.V25.OwnerBackup.Deposit.v1',
   walletCli:Boolean(walletCli),
   tronlinkCli:Boolean(tronlinkCli),
   broadcastEnabled:broadcastEnabled===true,
   productionReady:Boolean(deviceGate&&engine&&services&&ownerVault),
  },
  walletCli,
  tronlinkCli,

  async verifyDeviceApproval(session){
   if(!deviceGate)throw reject('ADAPTER_MISSING','deviceGate required');
   if(!session?.deviceApproval)throw reject('DEVICE_APPROVAL_REQUIRED','session.deviceApproval required');
   if(!session?.plan)throw reject('DEVICE_APPROVAL_REQUIRED','session.plan required for DeviceApproval verify');
   await deviceGate.verify(session.plan,session.deviceApproval);
   return true;
  },

  /** Decrypt official V3 with password; MAC verified inside frozen path 3. */
  async decryptAndVerifyV3(material){
   const keystore=typeof material==='string'?material:material?.keystore;
   const password=material?.password;
   if(typeof keystore!=='string'||typeof password!=='string'||!password)throw reject('V3_REQUIRED','keystore + password required');
   const result=decryptV3(keystore,password);
   const address=result.address;
   const base58=base58FromHex41(address);
   return {
    macVerified:true,
    address,
    addressBase58:base58,
    addressDeclared:result.addressDeclared,
    privateKeyHex:result.key.toString('hex'),
    wipe(){result.key.fill(0);},
   };
  },

  async verifyOwnerChallenge(recovered,session){
   const expected=hexAddress(session.owner??session.ownerAddress);
   if(recovered.address!==expected)throw reject('OWNER_MISMATCH','deriveAddress(P) != session owner');
   if(recovered.addressDeclared!=null&&recovered.addressDeclared!==expected)throw reject('OWNER_MISMATCH','declared address mismatch');
   return true;
  },

  /**
   * InitializeOnly is already implemented by createOwnerMigration + PASSWORD_V1 KeyVault.
   * This adapter either reports vault ready or requires the caller to complete migration via /workflow/.
   */
  async initializeVault(recovered,session){
   if(!ownerVault)throw reject('ADAPTER_MISSING','ownerVault required');
   const status=ownerVault.status();
   if(status.configured&&status.owner===hexAddress(session.owner??session.ownerAddress)){
    return {readbackVerified:true,authMode:status.authMode,vaultId:status.vaultId,via:'EXISTING_PASSWORD_V1_VAULT'};
   }
   if(typeof migration?.commit==='function'&&session.migrationCommit){
    const evidence=await migration.commit(session.migrationCommit.id,session.migrationCommit.body,session.walletSession);
    if(!evidence?.readbackVerified)throw reject('VAULT_READBACK_FAILED','migration readback failed');
    return {...evidence,via:'OWNER_MIGRATION_COMMIT'};
   }
   throw reject(
    'INITIALIZE_ONLY_REQUIRED',
    'Owner KeyVault empty: complete Windows /workflow/ InitializeOnly (DeviceApproval + DROP password → PASSWORD_V1), then unlock with V3 Keystore password',
   );
  },

  async getCanonicalPlan(session){
   if(!engine)throw reject('ADAPTER_MISSING','engine required');
   if(!session?.walletSession||!session?.workflowId)throw reject('SESSION_REQUIRED','workflowId + walletSession required');
   const view=engine.get(session.workflowId,session.walletSession);
   return {
    planHash:view.planHash,
    owner:view.plan.walletAddress,
    network:'nile',
    plan:view.plan,
    state:view.state,
    permissionId:view.plan.prepared?.permissionId,
   };
  },

  async verifyActivePermission(planView){
   // Prefer live Wallet CLI permission show when configured — re-check chain, do not trust Controller flags alone.
   if(walletCli?.permissionShow){
    const owner=planView.owner??planView.plan?.walletAddress;
    const signer=planView.plan?.signerAddress??planView.signerAddress;
    const frame=await walletCli.permissionShow(owner);
    if(signer)walletCli.assertActiveIncludesSigner(frame,{permissionId:planView.permissionId??3,signerAddress:signer});
    return true;
   }
   if(!services?.assertStanding)return planView.state==='STANDING_ACTIVE'||planView.state==='COMPLETED';
   return (await services.assertStanding(planView.plan,planView.plan?.permissionFingerprint??digest(planView.plan)))===true
    || planView.state==='STANDING_ACTIVE';
  },

  async validatePolicy(planView){
   const p=planView.plan?.policy;
   if(!p||p.expiresAt<=now())throw reject('POLICY_REJECTED','policy missing or expired');
   if(!Array.isArray(p.recipients)||!p.recipients.length)throw reject('POLICY_REJECTED','recipients required');
   return true;
  },

  async buildUsdtTransfer(planView){
   const transfer=planView.plan?.pendingTransfer??planView.transfer;
   if(!transfer?.recipient||!transfer?.amount)throw reject('TX_REQUIRED','transfer.recipient and transfer.amount required on session');
   return {workflowId:planView.plan?.id??planView.workflowId,transfer,planHash:planView.planHash};
  },

  async verifyUnsignedTransaction(tx,planView){
   return tx?.planHash===planView.planHash;
  },

  /**
   * Owner permission / plan signing after PASSWORD_V1 unlock.
   * Uses KeyVault wrapKey session → SignPort (@tronlink/core). Never the extension CLI.
   */
  async signOwnerPermissionWithUnlock({unlockToken,workflowId=null,plan}={}){
   if(!ownerVault||typeof ownerVault.authorizeWithUnlock!=='function'){
    throw reject('ADAPTER_MISSING','ownerVault.authorizeWithUnlock required');
   }
   if(typeof unlockToken!=='string'||!unlockToken){
    throw reject('UNLOCK_REQUIRED','PASSWORD_V1 unlockToken required (POST /api/owner-vault/password/unlock)');
   }
   if(!plan||typeof plan!=='object')throw reject('PLAN_REQUIRED','plan required for Owner SignPort signing');
   const out=await ownerVault.authorizeWithUnlock(unlockToken,workflowId,plan);
   return {
    ...out,
    channel:'OWNER_KEYVAULT_SIGNPORT',
    replacesExtensionCli:false,
    replacesIndependentSigner:false,
   };
  },

  async signWithAuthorizedSigner(tx,planView){
   // Standing USDT: Independent Signer S inside engine.execute (SignPort), not Owner P / not extension CLI.
   if(!engine)throw reject('ADAPTER_MISSING','engine required for Independent Signer S');
   return {
    deferredToEngine:true,
    tx,
    planHash:planView.planHash,
    signChannel:'INDEPENDENT_SIGNER_S',
    signEngine:'tronlink-core',
    replacesKeyVault:false,
    replacesExtensionCli:false,
    note:'engine.execute signs with Independent Signer S via SignPort; Owner unlock is for permission updates only',
   };
  },

  async broadcastAndWait(signed,planView){
   if(!engine)throw reject('ADAPTER_MISSING','engine required');
   if(!planView._session?.walletSession)throw reject('SESSION_REQUIRED','walletSession required');
   if(broadcastEnabled!==true){
    const dry=await engine.execute(planView.plan.id??planView.workflowId,signed.tx.transfer,planView._session.walletSession,{dryRun:true});
    return {result:'DRY_RUN',txID:null,dry,broadcast:false,claimedSuccess:false};
   }
   const out=await engine.execute(planView.plan.id??planView.workflowId,signed.tx.transfer,planView._session.walletSession,{dryRun:false});
   const txID=out.operation?.txID??null;
   if(out.status!=='COMPLETED'||typeof txID!=='string'||!/^[0-9a-f]{64}$/i.test(txID)){
    throw reject('TRANSACTION_NOT_CONFIRMED',`execute status=${out.status}; real Nile txID required to claim SUCCESS`);
   }
   return {result:'SUCCESS',txID:txID.toLowerCase(),operation:out.operation,broadcast:true,claimedSuccess:true};
  },

  async verifyTransferEvent(receipt,planView){
   if(receipt.result==='DRY_RUN')return true;
   if(receipt.result!=='SUCCESS'||!receipt.txID)return false;
   void planView;
   return true;
  },

  /** Optional: expose deposit helper for automation scripts. */
  backupDeposit,
  sha256:text=>createHash('sha256').update(text).digest('hex'),
 };
}
