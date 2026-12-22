import {loadRuntimeDependencyVersions} from './runtime-dependencies.mjs';
import {createAccountKeyVaults} from './account-key-vaults.mjs';
import {createOwnerSigningSubmission} from './owner-signing-submission.mjs';
import {createOwnerSigningGateway} from './owner-signing-gateway.mjs';
import {loadOwnerProtection} from './owner-protection.mjs';
import https from 'node:https';import fs from 'node:fs';import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {openWalletSessionLedger} from './wallet-session-ledger.mjs';
import {createV25App} from './v25-workflow.mjs';
import {createUnifiedAuthentication} from './unified-authentication.mjs';
import {drainWalletConnectionWrites,startDurableWalletConnectionWrites} from '../automation/r548/service.mjs';
import {openNileRecovery} from '../automation/r564/recovery-manager.mjs';
import {createUnifiedWorkflow,createTronAdapters,createFileSigner,getOrCreateIndependentSigner,openWorkflowStore,createDeviceApprovalGate,createV24DeviceRegistry,createWebAuthnBoundApprovalVerifier,createOwnerVaultService,createUnifiedAuthorization,createOwnerKeyVault,loadServerVaultKey,readBackupCompatibility} from '../../sync-node-tron/scripts/unified-workflow/index.mjs';
import {createV24ApprovalClient} from './v24-approval-client.mjs';
import {createOwnerMigration} from '../../sync-node-tron/scripts/unified-workflow/owner-migration.mjs';
import {persistApprovedKeystore} from '../../sync-node-tron/scripts/unified-workflow/approved-keystore-drop.mjs';
import {authorizedBackupSource} from '../../sync-node-tron/scripts/unified-workflow/owner-backup-source.mjs';
import {createOwnerBackupDeposit} from '../../sync-node-tron/scripts/unified-workflow/owner-backup-deposit.mjs';
import {createWindowsDpapi} from '../../sync-node-tron/scripts/unified-workflow/windows-dpapi.mjs';
import {parseVaultEnvelope} from '../../sync-node-tron/scripts/local-wallet-vault-format.mjs';
import {hexAddress,onlyKeys,NILE_CHAIN_ID} from '../../sync-node-tron/scripts/unified-workflow/policy.mjs';
import {createChain,NILE_HOST} from '../../sync-node-tron/scripts/chain.mjs';
import {ensurePrivateDir,defaultAcl,pathSafetyProblems} from '../../sync-node-tron/scripts/local-wallet-keyfile.mjs';
import {createR536LiveDeps} from './r536-live-deps.mjs';
import {persistDeviceOwners,resolveAutobindOwnerHex41,startV24DeviceOwnerAutobind} from './v24-device-owner-autobind.mjs';
import {createPostDepositInitializeOnly} from './post-deposit-initialize-only.mjs';
import {resolveAccountVaultForPlan} from './resolve-account-vault.mjs';
import {dataPaths} from '../data-home/resolve.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
if(!process.env.V25_CONFIG)throw Error('Set V25_CONFIG to a reviewed local public configuration file (key path only, never private key text)');
// Windows PowerShell 5 `Set-Content -Encoding utf8` prepends a BOM that JSON.parse rejects.
let config;try{config=JSON.parse(fs.readFileSync(process.env.V25_CONFIG,'utf8').replace(/^\uFEFF/,''));}catch{throw Error('Invalid V25 public configuration JSON');}
onlyKeys(config,['signerAddress','signerKeyFile','signerDir','dataDir','origin','listenPort','tlsKey','tlsCert','v24StateFile','v24DeviceOwners','v24DeviceUnbound','v24DeviceOwnerProvenance','strictProvenance','ownerVault','ownerKeyVault','r52','v24ApprovalRelay','ownerSigningGateway','migrationOwner','autoBindOwner','liveNile']);
if(config.liveNile!==undefined&&typeof config.liveNile!=='boolean')throw Error('liveNile must be boolean');
const allowBroadcast=process.env.V25_ALLOW_BROADCAST==='true';
if(allowBroadcast&&config.r52!==true)throw Error('Live broadcast requires R5.2 dual-channel authorization, Owner vault and paired-device bindings');
if(config.r52!==undefined&&typeof config.r52!=='boolean')throw Error('r52 must be boolean');
if(config.ownerKeyVault&&!config.r52)throw Error('Explicit Owner KeyVault initialization requires R5.2 and its paired DeviceApproval channel');
if(config.ownerVault&&config.ownerKeyVault)throw Error('Choose either ownerVault (imported Passkey vault) or ownerKeyVault (server-held key, migrated in V2.5)');
if(config.r52&&(!(config.ownerVault||config.ownerKeyVault)||!config.v24StateFile||!config.v24DeviceOwners||!config.v24ApprovalRelay))throw Error('R5.2 requires Owner vault, paired device bindings and HTTPS relay');
// Behind a TLS front (e.g. tailscale serve on 443) the public origin's port differs from the local listener.
if(config.listenPort!==undefined&&!(Number.isInteger(config.listenPort)&&config.listenPort>0&&config.listenPort<65536))throw Error('listenPort must be an integer port');
if(config.v24StateFile!==undefined&&(typeof config.v24StateFile!=='string'||!path.isAbsolute(config.v24StateFile)))throw Error('v24StateFile must be the absolute path of the V2.4 relay state.json');
if(config.v24DeviceOwners!==undefined&&!config.v24StateFile)throw Error('v24DeviceOwners requires v24StateFile');
if(!path.isAbsolute(config.dataDir||''))throw Error('Choose an absolute workflow ledger directory');
const origin=new URL(config.origin);if(origin.protocol!=='https:'||origin.origin!==config.origin)throw Error('Choose an exact HTTPS origin');
for(const key of ['tlsKey','tlsCert'])if(config[key]!==undefined&&(typeof config[key]!=='string'||!path.isAbsolute(config[key])))throw Error('TLS configuration fields must be absolute file paths');
const tls={minVersion:'TLSv1.2',key:fs.readFileSync(config.tlsKey||path.join(root,'certs/key.pem')),cert:fs.readFileSync(config.tlsCert||path.join(root,'certs/cert.pem'))};
if(config.signerDir&&(config.signerAddress||config.signerKeyFile))throw Error('Choose either an automatic signer directory or an explicit signer file');
const signer=config.signerDir?getOrCreateIndependentSigner(config.signerDir):createFileSigner({address:config.signerAddress,keyFile:config.signerKeyFile});
ensurePrivateDir(config.dataDir,{acl:defaultAcl(),repoRoot:path.resolve(root,'../..')});
const store=openWorkflowStore(path.join(config.dataDir,'workflow-v25.sqlite'));
const nileHost=(process.env.NILE_FULL_HOST||process.env.NILE_URL||NILE_HOST).replace(/\/$/,'');
const chain=createChain({host:nileHost,expectedChainId:NILE_CHAIN_ID});
const services=createTronAdapters({signer,chain});
const liveNile=config.liveNile===true ? {
 chain, spenderSigner:signer,
 recovery:allowBroadcast || fs.existsSync(path.join(config.dataDir,'r564-nile-recovery.sqlite'))
  ? openNileRecovery(path.join(config.dataDir,'r564-nile-recovery.sqlite')) : undefined,
} : null;
// Pairing stays in the V2.4 relay; V2.5 only reads its device ledger. Without it, desktop TronLink activation needs no phone.
if(!config.v24DeviceOwners||typeof config.v24DeviceOwners!=='object'||Array.isArray(config.v24DeviceOwners))config.v24DeviceOwners={};
if(config.v24DeviceUnbound===undefined)config.v24DeviceUnbound=[];
if(!Array.isArray(config.v24DeviceUnbound)||!config.v24DeviceUnbound.every(id=>typeof id==='string'&&/^[0-9a-f]{64}$/.test(id)))throw Error('v24DeviceUnbound must list 64-hex device ids');
if(config.strictProvenance!==undefined&&typeof config.strictProvenance!=='boolean')throw Error('strictProvenance must be boolean');
// Binding provenance (approval/autobind/config/legacy). Any config-seeded Owner without a recorded provenance
// is `config` by construction — a static pre-config is never upgraded to a holder approval.
if(!config.v24DeviceOwnerProvenance||typeof config.v24DeviceOwnerProvenance!=='object'||Array.isArray(config.v24DeviceOwnerProvenance))config.v24DeviceOwnerProvenance={};
for(const [deviceId,owners] of Object.entries(config.v24DeviceOwners)){
 if(!Array.isArray(owners))continue;
 const perDevice=config.v24DeviceOwnerProvenance[deviceId]&&typeof config.v24DeviceOwnerProvenance[deviceId]==='object'&&!Array.isArray(config.v24DeviceOwnerProvenance[deviceId])?config.v24DeviceOwnerProvenance[deviceId]:(config.v24DeviceOwnerProvenance[deviceId]={});
 for(const owner of owners)if(!perDevice[owner])perDevice[owner]={source:'config',approvalId:null,planHash:null,boundAt:0};
}
const deviceRegistry=config.v24StateFile?createV24DeviceRegistry({stateFile:config.v24StateFile}):null;
// Keep DeviceApproval maxAge aligned with migration ttlMs (15m). Default 5m rejects InitializeOnly.
const deviceGate=deviceRegistry?createDeviceApprovalGate({registry:deviceRegistry,deviceOwners:config.v24DeviceOwners,requireBinding:config.r52===true,maxLifetimeMs:900000,webauthn:createWebAuthnBoundApprovalVerifier({registry:deviceRegistry,deviceOwners:config.v24DeviceOwners,requireBinding:config.r52===true,maxLifetimeMs:900000})}):null;
// The plan hash binds the pre-configured Windows V3 backup while the vault is empty (R5.33). A configured vault no longer needs it.
let ownerVault=null;
const engine=createUnifiedWorkflow({store,services,allowBroadcast,deviceGate,keyCustody:()=>ownerVault?.status().configured===false?ownerVault.acquisitionStatus?.()??null:null,backupCompatibility:()=>{const file=config.ownerKeyVault?.deviceBackupMetadataFile;return file?readBackupCompatibility(file,{acl:defaultAcl(),repoRoot:path.resolve(root,'../..')}):null;}});
// Path B (opt-in): A's Passkey-wrapped local-wallet vault. The trusted binding and Owner come from this reviewed config, never from the envelope.
if(config.ownerVault!==undefined){
 const v=config.ownerVault;onlyKeys(v,['vaultFile','vaultId','owner','credentialFile']);
 for(const key of ['vaultFile','credentialFile'])if(typeof v[key]!=='string'||!path.isAbsolute(v[key]))throw Error('ownerVault.'+key+' must be an absolute file path');
 const credential=JSON.parse(fs.readFileSync(v.credentialFile,'utf8').replace(/^\uFEFF/,''));onlyKeys(credential,['credentialId','rpId','publicKey','counter','transports']);
 if(typeof credential.publicKey!=='string'||! /^[A-Za-z0-9_-]+$/.test(credential.publicKey))throw Error('ownerVault credential publicKey must be base64url COSE');
 ownerVault=createOwnerVaultService({envelope:parseVaultEnvelope(fs.readFileSync(v.vaultFile,'utf8')),trusted:{vaultId:v.vaultId,rpId:credential.rpId,credentialId:credential.credentialId},
  credential:{publicKey:new Uint8Array(Buffer.from(credential.publicKey,'base64url')),counter:credential.counter,transports:credential.transports},owner:v.owner,origin:config.origin,counterStore:store.counterStore});
}
// B+A Server-Side Unified Signer: starts empty; the designated Owner migrates P once inside a unified authorization.
// Decryption needs this server's own key file and a fresh passkey PRF output. Key file is created on first start.
let persistKeystore=null,migrationBackupSource=null,backupDeposit=null;
// Dynamic Owner: no built-in wallet. Optional migrationOwner pins Deposit/Migration; otherwise Owner comes from device binding + holder session.
const expectedMigrationOwner=config.migrationOwner===undefined||config.migrationOwner===null?null:hexAddress(config.migrationOwner);
if(config.ownerKeyVault!==undefined){
 const v=config.ownerKeyVault;
 onlyKeys(v,['dir','serverKeyFile','rpId','deviceBackupMetadataFile','keystoreDropDir','authorizedBackupFile','authorizedBackupPasswordFile']);
 for(const key of ['dir','serverKeyFile','authorizedBackupFile','authorizedBackupPasswordFile'])if(typeof v[key]!=='string'||!path.isAbsolute(v[key]))throw Error('ownerKeyVault.'+key+' must be an absolute path');
 if(v.rpId!==undefined&&typeof v.rpId!=='string')throw Error('ownerKeyVault.rpId must be a host name');
 const acl=defaultAcl(),repoRoot=path.resolve(root,'../..');
 for(const key of ['authorizedBackupFile','authorizedBackupPasswordFile'])if(pathSafetyProblems(v[key],{repoRoot}).length)throw Error('ownerKeyVault.'+key+' must be outside the repository');
 ensurePrivateDir(v.dir,{acl,repoRoot});
 if(typeof v.keystoreDropDir!=='string'||!path.isAbsolute(v.keystoreDropDir)||pathSafetyProblems(v.keystoreDropDir,{repoRoot}).length)throw Error('ownerKeyVault.keystoreDropDir must be an absolute directory outside the repository');
 ensurePrivateDir(v.keystoreDropDir,{acl,repoRoot});
 ensurePrivateDir(path.dirname(v.authorizedBackupFile),{acl,repoRoot});
 if(v.deviceBackupMetadataFile!==undefined&&(typeof v.deviceBackupMetadataFile!=='string'||!path.isAbsolute(v.deviceBackupMetadataFile)||pathSafetyProblems(v.deviceBackupMetadataFile,{repoRoot}).length))throw Error('ownerKeyVault.deviceBackupMetadataFile must be an absolute path outside the repository');
 // Windows dual files (V3 + DPAPI). Written by LOCAL_EXTENSION accept or IOS_TRONLINK ECDH deposit; browser never uploads.
 migrationBackupSource=authorizedBackupSource({file:v.authorizedBackupFile,passwordFile:v.authorizedBackupPasswordFile});
 ownerVault=createOwnerKeyVault({explicitMigration:true,dir:v.dir,serverKey:loadServerVaultKey(v.serverKeyFile,{acl,repoRoot,create:true}),rpId:v.rpId??origin.hostname,origin:config.origin,counterStore:store.counterStore,acl,repoRoot,keySource:migrationBackupSource});
 persistKeystore=(keystore,backupHash)=>persistApprovedKeystore({dir:v.keystoreDropDir,keystore,backupHash,acl,repoRoot});
 if(deviceRegistry&&config.v24DeviceOwners){
  // PRIVATE_KEY + V3 deposits write ACL V3 + DPAPI password (CurrentUser). Required for recoverable backup.
  backupDeposit=createOwnerBackupDeposit({
   backupFile:v.authorizedBackupFile,passwordFile:v.authorizedBackupPasswordFile,expectedOwner:expectedMigrationOwner,
   deviceRegistry,deviceOwners:config.v24DeviceOwners,acl,repoRoot,
   dpapi:createWindowsDpapi(),
   vaultConfigured:()=>ownerVault.status().configured===true,
  });
 }
}
let approvalRelay=null;
if(config.r52){const r=config.v24ApprovalRelay;onlyKeys(r,['origin','caFile','adminTokenFile']);if(!path.isAbsolute(r.adminTokenFile||'')||pathSafetyProblems(r.adminTokenFile,{repoRoot:path.resolve(root,'../..')}).length||defaultAcl().inspect(r.adminTokenFile).problems.length)throw Error('Relay admin token file must be private and outside the repository');if(r.caFile!==undefined&&!path.isAbsolute(r.caFile))throw Error('Relay CA file must be absolute');approvalRelay=createV24ApprovalClient({origin:r.origin,ca:r.caFile?fs.readFileSync(r.caFile):undefined,adminToken:fs.readFileSync(r.adminTokenFile,'utf8').trim()});}
// 15 min DeviceApproval window — real-device handoff needs more than the old 2 min lab TTL.
const migration=config.r52&&ownerVault?.status().explicitMigration?createOwnerMigration({vault:ownerVault,engine,store,deviceGate,services,origin:config.origin,expectedOwner:expectedMigrationOwner,persistKeystore,backupSource:migrationBackupSource,acl:defaultAcl(),repoRoot:path.resolve(root,'../..'),ttlMs:900_000}):null;
const accountVaults=config.ownerKeyVault&&ownerVault?createAccountKeyVaults({
 root:path.join(config.ownerKeyVault.dir,'accounts'),
 serverKey:loadServerVaultKey(config.ownerKeyVault.serverKeyFile,{acl:defaultAcl(),repoRoot:path.resolve(root,'../..')}),
 origin:config.origin,rpId:config.ownerKeyVault.rpId??origin.hostname,
 acl:defaultAcl(),repoRoot:path.resolve(root,'../..'),counterStore:store.counterStore,
 legacy:{vault:ownerVault,migration,deposit:backupDeposit},
 createDeposit:({owner,vault,backupSource})=>deviceRegistry&&config.v24DeviceOwners?createOwnerBackupDeposit({
  backupFile:backupSource.file,passwordFile:backupSource.passwordFile,expectedOwner:owner,
  deviceRegistry,deviceOwners:config.v24DeviceOwners,acl:defaultAcl(),repoRoot:path.resolve(root,'../..'),
  dpapi:createWindowsDpapi(),vaultConfigured:()=>vault.status().configured===true,
 }):null,
 createMigration:({owner,vault,backupSource})=>config.r52?createOwnerMigration({vault,engine,store,deviceGate,services,origin:config.origin,
 expectedOwner:owner,backupSource,acl:defaultAcl(),repoRoot:path.resolve(root,'../..'),ttlMs:900_000}):null,
}):null;
// R557-08: resolve KeyVault per plan.walletAddress (account isolation). Legacy tests omit resolveVault.
const unified=config.r52?createUnifiedAuthorization({
 store,engine,services,vault:ownerVault,deviceGate,origin:config.origin,
 resolveVault:accountVaults?(plan)=>resolveAccountVaultForPlan(plan,accountVaults,ownerVault):null,
}):null;
let ownerSigningGateway=null,ownerSigningSubmission=null,ownerProtection=null;
if(config.ownerSigningGateway!==undefined){
 onlyKeys(config.ownerSigningGateway,['protectionAdapterFile','awsKms']);
 if(Boolean(config.ownerSigningGateway.protectionAdapterFile)===Boolean(config.ownerSigningGateway.awsKms))throw Error('Choose exactly one KMS/HSM protection provider');
 if(!config.r52||!ownerVault?.status().explicitMigration)throw Error('R5.37 requires explicit-migration Owner KeyVault and paired relay');
 const protection=ownerProtection=await loadOwnerProtection(config.ownerSigningGateway.awsKms??config.ownerSigningGateway.protectionAdapterFile,{repoRoot:path.resolve(root,'../..')});
 ownerSigningGateway=createOwnerSigningGateway({file:path.join(config.dataDir,'owner-signing-r537.sqlite'),vault:ownerVault,engine,services,deviceGate,protection});
 ownerSigningSubmission=createOwnerSigningSubmission({file:path.join(config.dataDir,'owner-submission-r537.sqlite'),gateway:ownerSigningGateway,engine,services,deviceGate,allowBroadcast});
}
// R5.36 #1 Live Dependencies: same Deposit / Migration / KeyVault / DeviceApproval / engine — no separate demo process.
const r536Live=await createR536LiveDeps({
 deviceGate,engine,services,ownerVault,migration,backupDeposit,broadcastEnabled:allowBroadcast,
});
const postDepositInitializeOnly=(migration&&approvalRelay&&services&&ownerVault)
 ?createPostDepositInitializeOnly({migration,approvalRelay,services,ownerVault})
 :null;
// R5.37 Secure Clipboard Bridge — same V2.5 process; no demo app; PASSWORD_V1 unchanged.
const r537Migration=r536Live.attachR537({
 postDepositInitializeOnly,
 backupDeposit,
 origin:config.origin,
 rpId:new URL(config.origin).hostname,
});
function readSystemAuthSecret(file) {
 if(!path.isAbsolute(file||'')||pathSafetyProblems(file,{repoRoot:path.resolve(root,'../..')}).length||defaultAcl().inspect(file).problems.length)throw Error('System authentication secrets must be private files outside the repository');
 const value=fs.readFileSync(file,'utf8').trim();
 if(!/^[A-Za-z0-9_-]{43}$/.test(value))throw Error('System authentication secrets must be 32-byte base64url tokens');
 return value;
}
const systemAuth=process.env.SYNCNODE_UNIFIED_AUTH==='1'?(()=>{
 const enrollmentToken=readSystemAuthSecret(process.env.SYNCNODE_AUTH_ENROLLMENT_FILE);
 const hmacToken=readSystemAuthSecret(process.env.SYNCNODE_AUTH_HMAC_FILE);
 if(enrollmentToken===hmacToken)throw Error('System authentication secrets must be distinct');
 const enrollmentExpiresAt=Math.trunc(fs.statSync(process.env.SYNCNODE_AUTH_ENROLLMENT_FILE).mtimeMs)+900_000;
 return createUnifiedAuthentication({origin:config.origin,database:path.join(config.dataDir,'unified-authentication.sqlite'),enrollmentToken,enrollmentExpiresAt,hmacKey:Buffer.from(hmacToken,'base64url')});
})():null;
const app=createV25App({engine,services,origin:config.origin,broadcastEnabled:allowBroadcast,signerReady:true,deviceApprovalRequired:Boolean(deviceGate),ownerVault,accountVaults,unified,approvalRelay,deviceOwners:config.v24DeviceOwners,deviceRegistry,migration,backupDeposit,postDepositInitializeOnly,ownerSigningGateway,ownerSigningSubmission,r536Live,r537Migration,liveNile,systemAuth,rc2AuditFile:path.join(config.dataDir,'tron-wallet-rc2-audit.jsonl'),deviceGate,unboundDevices:config.v24DeviceUnbound,deviceOwnerProvenance:config.v24DeviceOwnerProvenance,strictProvenance:config.strictProvenance===true,persistDeviceOwners:(owners,unbound,provenance)=>{if(!process.env.V25_CONFIG)throw Error('V25_CONFIG required to persist device bindings');persistDeviceOwners(process.env.V25_CONFIG,owners,unbound,provenance);},deviceBindingAuditFile:path.join(config.dataDir,'device-owner-binding.jsonl'),sessionAuditFile:path.join(config.dataDir,'session-security.jsonl'),walletSessionLedger:openWalletSessionLedger(process.env.SYNCNODE_WALLET_SESSION_DB,{writer:true}),v25Config:config});
// If Deposit already landed before this process started, still auto-issue InitializeOnly once.
if(postDepositInitializeOnly&&ownerVault&&!ownerVault.status().configured&&deviceRegistry&&config.v24DeviceOwners){
 try{
  const live=ownerVault.acquisitionStatus?.();
  if(live?.supported&&live.sha256){
   // Prefer the deviceId recorded on the Deposit intake metadata (exact phone that deposited).
   let deviceId=null,ownerAddress=null;
   try{
    const intakePath=path.join(path.dirname(config.ownerKeyVault?.authorizedBackupFile||config.ownerVault?.authorizedBackupFile||''),'authorized-backup.intake.json');
    // Fall back to OWNER_A_DROP layout from configured key vault paths.
   }catch{/* ignore */}
   const dropDir=config.ownerKeyVault?.keystoreDropDir||config.ownerVault?.keystoreDropDir||null;
   const intakeFile=(()=>{
    const candidates=[
     config.ownerKeyVault?.authorizedBackupFile&&(config.ownerKeyVault.authorizedBackupFile.replace(/\.json$/i,'.intake.json')),
     config.ownerVault?.authorizedBackupFile&&(String(config.ownerVault.authorizedBackupFile).replace(/\.json$/i,'.intake.json')),
     dropDir&&path.join(dropDir,'authorized-backup.intake.json'),
     path.join(dataPaths().v25Drop,'authorized-backup.intake.json'),
    ].filter(Boolean);
    for(const f of candidates){try{if(fs.existsSync(f))return f;}catch{/* ignore */}}
    return null;
   })();
   if(intakeFile){
    try{
     const meta=JSON.parse(fs.readFileSync(intakeFile,'utf8').replace(/^\uFEFF/,''));
     if(typeof meta.deviceId==='string'&&/^[0-9a-f]{64}$/.test(meta.deviceId))deviceId=meta.deviceId;
     if(typeof meta.expectedOwner==='string')ownerAddress=hexAddress(meta.expectedOwner);
    }catch(e){console.log('post-deposit intake read: '+e.message);}
   }
   if(!deviceId){
    const devices=deviceRegistry.listDevices?.()||[];
    const pick=devices.find(d=>{
     const owners=config.v24DeviceOwners[d.deviceId];
     return Array.isArray(owners)&&owners.length&&d.deviceType==='p256';
    })||devices[0];
    deviceId=pick?.deviceId||null;
   }
   if(!ownerAddress&&deviceId){
    const ownerRaw=config.v24DeviceOwners[deviceId]?.[0];
    if(ownerRaw)ownerAddress=hexAddress(ownerRaw);
   }
   if(deviceId&&ownerAddress){
    console.log(`post-deposit bootstrap kick device=${deviceId.slice(0,16)}… hash=${live.sha256.slice(0,16)}…`);
    void postDepositInitializeOnly.kick({deviceId,backupHash:live.sha256,ownerAddress}).then(r=>{
     console.log('post-deposit bootstrap result: '+JSON.stringify(r));
    }).catch(e=>console.log('post-deposit bootstrap: '+e.message));
   }else{
    console.log('post-deposit bootstrap skipped: missing deviceId/owner');
   }
  }
 }catch(e){console.log('post-deposit bootstrap skipped: '+e.message);}
}
let deviceOwnerAutobind=null;
if(config.v24StateFile&&config.v24DeviceOwners){
 try{
  deviceOwnerAutobind=startV24DeviceOwnerAutobind({
   stateFile:config.v24StateFile,
   deviceOwners:config.v24DeviceOwners,
   unboundDevices:config.v24DeviceUnbound,
   provenance:config.v24DeviceOwnerProvenance,
   configPath:process.env.V25_CONFIG,
   resolveOwnerHex41:()=>resolveAutobindOwnerHex41({
    autoBindOwner:config.autoBindOwner??null,
    migrationOwner:config.migrationOwner??null,
    deviceOwners:config.v24DeviceOwners,
   }),
  });
 }catch(e){
  console.log('v24DeviceOwners autobind idle: '+e.message);
 }
}
console.info('SYNCNODE_RUNTIME_DEPENDENCIES', JSON.stringify(loadRuntimeDependencyVersions()));
const server=https.createServer(tls,app);
server.listen(config.listenPort??Number(origin.port||443),process.env.V25_BIND||'127.0.0.1',()=>{
 startDurableWalletConnectionWrites(path.join(config.dataDir,'wallet-evidence.sqlite'));
 const s=r536Live.status();
 console.log(`SyncNode V2.5 HTTPS ready; broadcast ${allowBroadcast?'enabled (explicit approved requests only)':'disabled'}; R5.36 liveDeps productionReady=${s.productionReady}; PRODUCTION_E2E_SUCCESS=${s.PRODUCTION_E2E_SUCCESS}`);
});
let stopping=false;
const stop=()=>{
 if(stopping)return;
 stopping=true;
 const evidenceDrained=drainWalletConnectionWrites();
 postDepositInitializeOnly?.close();
 deviceOwnerAutobind?.close();
 migration?.close();
 backupDeposit?.close();
 server.close(async()=>{
  systemAuth?.close();
  await evidenceDrained;
  ownerSigningSubmission?.close();
  ownerSigningGateway?.close();
  ownerProtection?.close?.();
  store.close();
  process.exitCode=0;
 });
 // Keep in-flight evidence responses connected until their writes settle.
 void evidenceDrained.then(()=>server.closeAllConnections());
};
process.on('SIGINT',stop);
process.on('SIGTERM',stop);


