import {readWalletCapabilityReport} from '../../sync-node-nile-orchestrator/src/wallet/capability-report.mjs';
import express from 'express';
import {custodyReadiness} from './custody-readiness.mjs';
import {mountAccountKeyVaultRoutes} from './account-key-vault-routes.mjs';
import {mountDeviceBindingRoutes} from './device-binding-routes.mjs';
import {probeOwnerKeyVaultIntegrity} from './vault-integrity.mjs';
import {buildDeviceTrustSnapshot,evaluateBoundDeviceGate,deviceTrustGateFailureBody} from './device-trust-snapshot.mjs';
import helmet from 'helmet';
import {randomBytes,createHash,randomUUID} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import {hexAddress,onlyKeys,walletSessionMessage} from '../../sync-node-tron/scripts/unified-workflow/policy.mjs';
import {base58FromHex41} from '../../sync-node-tron/scripts/local-wallet-keyfile.mjs';
import {contractTypesOfBitmap} from '../../sync-node-tron/scripts/native-permission-core.mjs';
import {mountShortcutsApi} from '../automation/r546/shortcuts-http.mjs';
import {mountIctrlAnnounceApi} from '../automation/r545/ictrl-announce-http.mjs';
import {mountR548Api} from '../automation/r548/http.mjs';
import {createNileR548Hooks} from '../automation/r548/nile.mjs';
import {createV25R548PrepareFromChain,resolveV25SignerBase58} from '../automation/r548/v25-prepare.mjs';
import {createR565VerifySignedOwner,r565BridgeStatus} from '../automation/r565/v25-bridge.mjs';
import {readNilePermissionSnapshot} from '../automation/r565/nile-preflight.mjs';
import {assertSignerActivationProof} from '../automation/r565/signer-activation.mjs';
import {isWalletConnectUri,resolveWalletConnectPublicConfig} from '../automation/r566/walletconnect-session.mjs';
import {createWalletConnectPairService} from '../automation/r566/walletconnect-server-pair.mjs';
import {buildPhoneWcHref,buildWatchHref} from '../automation/r566/wc-session-urls.mjs';
import {mountR562Api} from '../automation/r562/http.mjs';
import {mountR563Api} from '../automation/r563/http.mjs';
import {createV25NileLiveFactory} from '../automation/r564/live-chain-adapter.mjs';
import {mountR564LiveApi} from '../automation/r564/http-live.mjs';
import {mountDesktopPipelineApi} from '../automation/v25-desktop/http.mjs';
import {mountDelegatedExecutionApi} from '../automation/r567-delegated/http.mjs';
import {walletSdkCatalog} from './wallet-sdk-catalog.mjs';
import {createUnifiedAuthHub} from '../automation/r567-delegated/unified-session.mjs';
import QRCode from 'qrcode';
import {mountTronWalletRc2} from './tron-wallet-rc2.mjs';
import {mountPwaStatic} from './pwa-static.mjs';
import {mountLabApi} from './lab/http.mjs';
const hash=s=>createHash('sha256').update(s).digest('hex');
const displayKey=k=>({address:base58FromHex41(k.hex41),weight:k.weight});
const displayPermission=p=>p?{id:p.id,type:p.type,name:p.name,threshold:p.threshold,keys:p.keys.map(displayKey),...(p.operations?{contractTypes:contractTypesOfBitmap(p.operations)}:{})}:null;

// Separate wallet-authenticated controller; never extends the Android DEVICE_INFO task whitelist.
export function createV25App({engine,services,origin='https://localhost:8785',broadcastEnabled=false,signerReady=false,deviceApprovalRequired=false,ownerVault=null,accountVaults=null,unified=null,approvalRelay=null,deviceOwners=null,deviceRegistry=null,migration=null,backupDeposit=null,postDepositInitializeOnly=null,ownerSigningGateway=null,ownerSigningSubmission=null,r536Live=null,r537Migration=null,liveNile=null,walletConnectPairs=null,walletSessionLedger=null,rc2AuditFile=null,systemAuth=null,deviceGate=null,persistDeviceOwners=null,unboundDevices=[],deviceOwnerProvenance=null,strictProvenance=false,deviceBindingAuditFile=null,sessionAuditFile=null,v25Config=null,now=Date.now}){
 const parsed=new URL(origin);if(parsed.protocol!=='https:'||parsed.origin!==origin)throw Error('An exact HTTPS origin is required');
 const app=express(),challenges=new Map(),sessions=new Map(),rates=new Map();app.disable('x-powered-by');
 // Security events only: owner, session id, reason and error codes. Tokens, passwords and signatures never reach this file.
 const sessionAudit=entry=>{if(sessionAuditFile)fs.appendFileSync(sessionAuditFile,JSON.stringify({ts:new Date(now()).toISOString(),...entry})+'\n',{encoding:'utf8',mode:0o600});};
 const auditOwner=owner=>{try{return base58FromHex41(hexAddress(owner));}catch{return null;}};
 const auditCode=error=>typeof error?.code==='string'&&/^[A-Z0-9_]{1,64}$/.test(error.code)?error.code:'UNLOCK_FAILED';
 const lockOwnerUnlocks=owner=>{ownerVault?.lockPasswordOwner?.(owner);accountVaults?.peek?.(owner)?.vault.lockPasswordOwner?.(owner);};
 const endSession=(key,session,reason)=>{
  if(sessions.get(key)!==session)return false;
  session.revokedAt??=now();sessions.delete(key);
  if(reason!=='expired')walletSessionLedger?.revoke(session.id,session.revokedAt);
  sessionAudit({event:'session_closed',reason,owner:auditOwner(session.owner),sessionId:session.id});
  return true;
 };
 const liveSession=authorization=>{
  const token=typeof authorization==='string'?authorization.match(/^Bearer ([A-Za-z0-9_-]{43})$/)?.[1]:null;
  const session=token?sessions.get(hash(token)):null;
  if(!session||session.expiresAt<=now()||session.revokedAt||(session.rc2Pair&&!session.rc2Pair()))return null;
  return session;
 };
 // TronLink's injected tronWeb hits Nile RPC; WalletConnect needs the public relay (custom QR skips AppKit modal).
 // COOP same-origin can break WC popups/storage handoff — allow-popups for desktop QR flow.
 app.use(helmet({
  crossOriginOpenerPolicy:{policy:'same-origin-allow-popups'},
  contentSecurityPolicy:{directives:{
  connectSrc:["'self'",'https://*.trongrid.io','https://*.nileex.io','https://*.walletconnect.com','https://*.walletconnect.org','wss://*.walletconnect.com','wss://*.walletconnect.org','wss://relay.walletconnect.com','wss://relay.walletconnect.org','https://rpc.walletconnect.com','https://rpc.walletconnect.org','https://explorer-api.walletconnect.com','https://pulse.walletconnect.org','https://api.web3modal.org','https://*.reown.com','wss://*.reown.com','https://*.cloudflareinsights.com'],
  frameSrc:["'self'",'https://*.walletconnect.com','https://*.walletconnect.org','https://secure.walletconnect.org','https://verify.walletconnect.org','https://verify.walletconnect.com','https://*.reown.com','https://*.walletconnect.network'],
  childSrc:["'self'",'blob:','https://*.walletconnect.com','https://*.walletconnect.org','https://*.reown.com'],
  styleSrc:["'self'","'unsafe-inline'",'https://*.walletconnect.com','https://*.walletconnect.org','https://*.reown.com'],
  fontSrc:["'self'",'data:','https:'],
  imgSrc:["'self'",'data:','blob:','https:'],
  workerSrc:["'self'",'blob:'],
  scriptSrc:["'self'",'blob:',"'wasm-unsafe-eval'"],
 }}}));
 systemAuth?.mount(app);
 app.use('/api/owner-backup',express.json({limit:'256kb'}));app.use('/api/owner-migration',express.json({limit:'256kb'}));app.use('/api/r537',express.json({limit:'256kb'}));app.use('/api/r548',express.json({limit:'256kb'}));app.use(express.json({limit:'32kb'}));
 // Funnel :8443 routes /api → V2.5 — R5.46/R5.47 Shortcuts must live here for Safari PWA.
 const shortcutsPinned=(()=>{
  try{if(migration?.targetOwner)return base58FromHex41(migration.targetOwner);}catch{/* ignore */}
  try{
   const vaultOwner=ownerVault?.status?.()?.owner;
   if(typeof vaultOwner==='string'&&vaultOwner.startsWith('T'))return vaultOwner;
  }catch{/* ignore */}
  return process.env.DEVICE_APPROVAL_OWNER||process.env.R545_OWNER_BASE58||null;
 })();
 // R5.46 core stays non-UI. Opt-in R5.45 nav: SYNCNODE_R546_R545_HANDOFF=1 (+ optional AUTO).
 mountShortcutsApi(app,{
  storePath:process.env.R546_SHORTCUTS_STORE||path.join(process.env.LOCALAPPDATA||process.env.HOME||os.homedir(),'SyncNode','v25','r546-shortcuts-tasks.json'),
  token:process.env.SYNCNODE_SHORTCUTS_TOKEN||'',
  pinnedOwnerBase58:shortcutsPinned,
 });
 // Phone PWA announces LAN/Tailscale IP for OpenMinis :8200 auto-discovery (Windows watch).
 mountIctrlAnnounceApi(app,{
  storePath:process.env.SYNCNODE_ICTRL_ANNOUNCE_STORE||path.join(process.env.LOCALAPPDATA||process.env.HOME||os.homedir(),'SyncNode','ictrl','announcements.json'),
 });
 // R5.48 — on-chain Active #3 via V2.5 Nile adapters (SYNCNODE_R548_NILE=1 + live Signer S)
 {
  const signerBase58=resolveV25SignerBase58(services);
  const prepareFromChain=createV25R548PrepareFromChain({services,signerBase58});
  const nileEnabled=process.env.SYNCNODE_R548_NILE!=='0';
  const nile=createNileR548Hooks({enabled:nileEnabled||Boolean(prepareFromChain)});
  const readChainStatus=async(owner)=>{
   const a=await services.readAccount(owner);
   return {
    owner:base58FromHex41(a.owner),
    signer:base58FromHex41(a.signer),
    action:a.action,
    permissionId:a.permissionId,
    ready:a.ready===true,
    reason:a.reason||null,
    active3:a.action==='REUSE',
    signerHasOtherAuthority:Boolean(a.signerHasOtherAuthority),
   };
  };
  const verifySignedOwner=typeof services.validateOwnerTransaction==='function'
    ?createR565VerifySignedOwner({services})
    :null;
  mountR548Api(app,{
   requireOwnerVerification:true,
   verifySignedOwner,
   autoBindOwner:true,
   // R5.66 review: do not arm Signer S on Active #3 presence alone.
   requireActivationProof:process.env.SYNCNODE_R548_REQUIRE_ACTIVATION_PROOF!=='0',
   storePath:process.env.SYNCNODE_R548_STORE||path.join(process.env.LOCALAPPDATA||process.env.HOME||os.homedir(),'SyncNode','v25','r548-authorize-tasks.json'),
   origin,
   pinnedOwnerBase58:shortcutsPinned,
   signerAddress:signerBase58,
   broadcastEnabled:process.env.SYNCNODE_R548_BROADCAST==='1',
   prepareFromChain,
   readChainStatus,
   fetchAccount:nile.fetchAccount,
   buildUnsignedTx:prepareFromChain?null:nile.buildUnsignedTx,
   // R5.66: R548 bind stays ownershipVerified:false until this proves a live V2.5 session.
   verifySessionToken:(token)=>{
    const session=liveSession('Bearer '+token);
    return session?{owner:session.owner,expiresAt:session.expiresAt}:null;
   },
  });
 }
 app.use('/api',(req,res,next)=>{
  res.set('cache-control','no-store');
  // Device-signed deposit / R5.37 migration have no browser Origin (Funnel→V2.5 or Appium host).
  // Wallet session routes still require the exact HTTPS origin.
  // R5.46/R5.47 Shortcuts: Safari PWA same-origin Origin matches; also allow missing Origin for Funnel edge.
  // R5.48 TronLink callback may omit Origin.
  const deviceSignedBackup=req.path.startsWith('/owner-backup/')||req.path.startsWith('/r537/');
  const r537Automation=req.path.startsWith('/r537/')&&req.get('x-r537-automation')==='1';
  const shortcutsPublic=req.path.startsWith('/shortcuts/');
  const ictrlAnnouncePublic=req.path.startsWith('/ictrl/');
  const r548Public=req.path.startsWith('/r548/');
  // Lab Mock Wallet APIs are isolated from Owner session; allow missing Origin (Safari/phone).
  const labPublic=req.path.startsWith('/lab/');
  // Node fetch cannot set Origin; print-url / autorun uses this header (Tailscale lab).
  // Phone PWA ensure-active mirrors onboarding autoFetchPairingQr (same-origin or Funnel).
  const wcOrchestrate=req.get('x-syncnode-wc-orchestrate')==='1'&&req.method==='POST'&&(
    req.path==='/walletconnect/pair'||req.path==='/walletconnect/phone-handoff'
  );
  const wcEnsurePublic=req.method==='POST'&&req.path==='/walletconnect/ensure-active';
  const unifiedWcReport=req.method==='POST'&&req.path==='/v25/unified-session/walletconnect';
  const originHdr=req.get('origin');
  if(req.method!=='GET'&&!deviceSignedBackup&&!r537Automation&&!shortcutsPublic&&!ictrlAnnouncePublic&&!r548Public&&!labPublic&&!wcOrchestrate&&!wcEnsurePublic&&!unifiedWcReport&&originHdr!==origin)return res.status(403).json({error:'Origin not allowed'});
  for(const [id,c]of challenges)if(c.expiresAt<=now())challenges.delete(id);
  for(const [id,s]of sessions)if(s.expiresAt<=now()&&endSession(id,s,'expired')&&![...sessions.values()].some(o=>o.owner===s.owner))lockOwnerUnlocks(s.owner);
  for(const [id,r]of rates)if(r.until<=now())rates.delete(id);
  const key=req.ip;const rate=rates.get(key)||{count:0,until:now()+60000};rate.count++;rates.set(key,rate);
  if(rate.count>120)return res.status(429).json({error:'Request rate exceeded'});
  next();
 });
 const auth=async(req,res,next)=>{
  const token=req.get('authorization')?.match(/^Bearer ([A-Za-z0-9_-]{43})$/)?.[1];const key=token?hash(token):null;const session=key?sessions.get(key):null;
  if(!session||session.expiresAt<=now()||session.revokedAt)return res.status(401).json({error:'Wallet session required'});
  if(session.rc2Pair&&!session.rc2Pair()){endSession(key,session,'rc2_pair_ended');return res.status(401).json({error:'Owner authority changed; authenticate again'});}
  const fingerprint=await services.ownerFingerprint(session.owner);
  // Logout or revocation may land while the chain read is pending; the request must not outlive it.
  if(sessions.get(key)!==session||session.revokedAt||session.expiresAt<=now())return res.status(401).json({error:'Wallet session required'});
  if(fingerprint!==session.ownerFingerprint){endSession(key,session,'authority_changed');lockOwnerUnlocks(session.owner);return res.status(401).json({error:'Owner authority changed; authenticate again'});}
  req.walletSession=session;next();
 };
 // R5.66 Nile readonly + activation proof (Owner session required).
 const walletTransfers=new Map();
 app.post('/api/wallet/transfer/prepare',auth,async(req,res)=>{
  onlyKeys(req.body,['recipient','asset','amount']);
  if(typeof services.prepareWalletTransfer!=='function')return res.status(501).json({error:'Wallet transfer unavailable'});
  for(const [id,row] of walletTransfers)if(row.unsigned.raw_data.expiration<=now())walletTransfers.delete(id);
  if(walletTransfers.size>=512)return res.status(429).json({error:'Too many pending transfers'});
  const unsigned=await services.prepareWalletTransfer({...req.body,owner:req.walletSession.owner});
  const id=randomUUID();
  walletTransfers.set(id,{unsigned,sessionId:req.walletSession.id});
  res.set('Cache-Control','no-store').json({id,unsigned});
 });
 app.post('/api/wallet/transfer/:id/broadcast',auth,async(req,res)=>{
  onlyKeys(req.body,['signed']);
  if(!broadcastEnabled)return res.status(403).json({error:'Broadcast disabled'});
  const row=walletTransfers.get(req.params.id);
  if(!row||row.sessionId!==req.walletSession.id)return res.status(404).json({error:'Transfer draft unavailable'});
  if(row.pending)return res.status(409).json({error:'Transfer already in progress'});
  if(row.result)return res.json(row.result);
  row.pending=true;
  try{
   const signed=await services.validateWalletTransfer(req.walletSession.owner,row.unsigned,req.body.signed);
   row.result={txid:signed.txID,broadcast:await services.broadcast(signed)};
   res.json(row.result);
  }finally{row.pending=false;}
 });
 app.get('/api/wallet/history',auth,async(req,res)=>{
  res.set('Cache-Control','no-store');
  if(typeof services.readWalletHistory!=='function')return res.status(501).json({error:'Wallet history reader unavailable'});
  res.json(await services.readWalletHistory(req.walletSession.owner));
 });
 app.get('/api/wallet/assets',auth,async(req,res)=>{
  res.set('Cache-Control','no-store');
  if(typeof services.readWalletAssets!=='function')return res.status(501).json({error:'Wallet asset reader unavailable'});
  const assets=await services.readWalletAssets(req.walletSession.owner,'41eca9bc828a3005b9a3b909f2cc5c2a54794de05f');
  res.json(assets);
 });
 app.get('/api/r565/nile-account',auth,async(req,res,next)=>{
  try{
   const address=req.query.address||base58FromHex41(req.walletSession.owner);
   if(hexAddress(address)!==hexAddress(req.walletSession.owner))return res.status(403).json({error:'Address is not the session Owner'});
   res.json(await readNilePermissionSnapshot(address));
  }catch(e){next(e);}
 });
 app.post('/api/r565/activation-proof',auth,(req,res,next)=>{
  try{
   onlyKeys(req.body,['proof','expected']);
   const expected={...(req.body.expected||{}),account:req.body.expected?.account||base58FromHex41(req.walletSession.owner)};
   if(hexAddress(expected.account)!==hexAddress(req.walletSession.owner))throw Error('Activation account must match session Owner');
   res.json(assertSignerActivationProof(req.body.proof,expected));
  }catch(e){next(e);}
 });
 const vaultStatus=()=>{const s=ownerVault.status();return {configured:s.configured!==false,...(migration?{explicitMigration:true,ownerMode:migration.targetOwner?'PINNED_MIGRATION_OWNER':'DYNAMIC_FROM_BINDING_AND_SESSION',migrationOwner:migration.targetOwner?base58FromHex41(migration.targetOwner):null,keystoreAdmission:'AUTHORIZED_LOCAL_V3',keystoreDrop:migration.keystoreDrop===true}:{}),owner:s.owner?base58FromHex41(s.owner):null,rpId:s.rpId,authMode:s.authMode??null,passkeyRequired:false,rewrapRequired:s.rewrapRequired===true,ownerUnlock:s.ownerUnlock??null,keyImport:typeof ownerVault.unlockPassword==='function'||typeof ownerVault.importRegister==='function',...(ownerVault.acquisitionStatus&&!s.configured?{keyAcquisition:ownerVault.acquisitionStatus()}:{})};};
 mountR562Api(app,{
  origin,
  auth,
  onlyKeys,
  broadcastEnabled:broadcastEnabled===true,
  deviceApprovalRequired:deviceApprovalRequired===true,
  ownerVault,
  services,
  resolveSession:liveSession,
  getRuntimeStatus:()=>{
   const signerAddress=services.signerAddress();
   return {
    signerAddress,
    signerDisplayAddress:signerAddress?base58FromHex41(signerAddress):null,
    signerReady:signerReady===true,
    broadcastEnabled:broadcastEnabled===true,
   };
  },
 });
 const createNileApi=createV25NileLiveFactory({liveNile,services,getWcPairs:()=>wcPairs});
 mountR564LiveApi(app,{
  auth,onlyKeys,broadcastEnabled,
  createLiveChainApi:createNileApi,
  getSignerAddress:()=>liveNile?.spenderSigner?.address ? base58FromHex41(hexAddress(liveNile.spenderSigner.address)) : null,
  recovery:liveNile?.recovery,
  evidenceDir:liveNile?.evidenceDir,
  legacyRun:Boolean(createNileApi),
 });
 const r563DataDir=process.env.SYNCNODE_R563_DATA
  || path.join(os.tmpdir(),'syncnode-r563-'+String(process.pid));
 try{
  mountR563Api(app,{
   dataDir:r563DataDir,
   onlyKeys,
   broadcastEnabled:broadcastEnabled===true,
   getSignerAddress:()=>{
    const s=typeof services.signerAddress==='function'?services.signerAddress():null;
    if(!s)return null;
    try{return String(s).startsWith('T')?s:base58FromHex41(s);}catch{return null;}
   },
  });
 }catch(e){
  app.get('/api/r563/status',(_req,res)=>res.status(503).json({
   ok:false,
   error:'R563_STORE_UNAVAILABLE',
   detail:e.message,
   PRODUCTION_E2E_SUCCESS:false,
  }));
 }
 const r536Status=()=>r536Live?.status?.()??{phase:'R5.36_NOT_WIRED',productionInterfaceIntegration:false,productionReady:false,PRODUCTION_E2E_SUCCESS:false,note:'Pass r536Live from v25-main Live Dependencies injection'};
 app.get('/api/status',(_req,res)=>{const signerAddress=services.signerAddress();const unlockMode=ownerVault?.status?.()?.authMode==='PASSWORD_V1'?'PASSWORD_SESSION':ownerVault?'PASSKEY_PER_UNLOCK':'UNCONFIGURED';const walletConnect=resolveWalletConnectPublicConfig({origin});res.json({version:'2.5',network:'nile',chainId:3448148188,evidenceMode:services.evidenceMode,broadcastEnabled:broadcastEnabled===true,signerAddress,signerDisplayAddress:signerAddress?base58FromHex41(signerAddress):null,signerReady:signerReady===true,deviceApprovalRequired:deviceApprovalRequired===true,ownerMode:'DYNAMIC',passkeyRequired:false,walletConnect:{enabled:walletConnect.enabled,network:walletConnect.network,chainId:walletConnect.chainId,provider:walletConnect.provider},ownerUnlock:ownerVault?.status?.()?.ownerUnlock??{mode:'PASSWORD_SESSION',ttlMs:900000,unlocked:false,expiresAt:null},ownerVault:ownerVault?vaultStatus():null,deviceRelay:'separate V2.4 service',ownerSigning:ownerSigningGateway?.status()??{continuous:false,mode:unlockMode,productionKmsHsmConfigured:false},r536:r536Status(),r537:r537Migration?.status?.()??null,r565:r565BridgeStatus(),autoInitializeOnly:typeof postDepositInitializeOnly?.getActive==='function'?postDepositInitializeOnly.getActive():null});});
 app.get('/api/wallet/capabilities',async(_req,res,next)=>{try{res.json(await readWalletCapabilityReport());}catch(error){next(error);}});
 app.get('/api/r536/status',(_req,res)=>res.json(r536Status()));
 app.get('/api/r536/v3-handoff',(_req,res)=>{
  if(!r536Live?.v3HandoffEvidence)return res.status(404).json({error:'R5.36 live deps not wired',PRODUCTION_E2E_SUCCESS:false});
  res.json({...r536Live.v3HandoffEvidence(),steps:r536Live.v3HandoffSteps??[]});
 });
 // Dual CLI full landing (package-local bins auto-enable). Neither replaces KeyVault/SignPort.
 app.get('/api/r536/wallet-cli',(_req,res)=>{
  const st=r536Status();
  const probe=st.liveDeps?.walletCliProbe??{enabled:false,installed:false};
  res.json({
   enabled:probe.enabled===true,
   installed:probe.installed===true,
   role:'QUERY_AND_OPTIONAL_EXEC',
   replacesKeyVault:false,
   package:'@tron-walletcli/wallet-cli',
   probe,
   permissionShow:'POST /api/r536/wallet-cli/permission-show',
   accountInfo:'POST /api/r536/wallet-cli/account-info',
  });
 });
 const walletCliQueryStatus=code=>['ADDRESS_REQUIRED','INVALID_ADDRESS'].includes(code)?400:
  ['WALLET_CLI_OFF','WALLET_CLI_MISSING'].includes(code)?503:code==='WALLET_CLI_TIMEOUT'?504:502;
 app.post('/api/r536/wallet-cli/permission-show',async(req,res)=>{
  if(!r536Live?.walletCliPermissionShow)return res.status(404).json({error:'R5.36 live deps not wired',code:'R536_NOT_WIRED'});
  try{res.json({ok:true,channel:'WALLET_CLI',result:await r536Live.walletCliPermissionShow(req.body||{})});}
  catch(e){res.status(walletCliQueryStatus(e.code)).json({error:e.message,code:e.code||'WALLET_CLI_FAILED'});}
 });
 app.post('/api/r536/wallet-cli/account-info',async(req,res)=>{
  if(!r536Live?.walletCliAccountInfo)return res.status(404).json({error:'R5.36 live deps not wired',code:'R536_NOT_WIRED'});
  try{res.json({ok:true,channel:'WALLET_CLI',result:await r536Live.walletCliAccountInfo(req.body||{})});}
  catch(e){res.status(walletCliQueryStatus(e.code)).json({error:e.message,code:e.code||'WALLET_CLI_FAILED'});}
 });
 app.get('/api/r536/tronlink-cli',(_req,res)=>{
  const st=r536Status();
  const probe=st.liveDeps?.tronlinkCliProbe??{enabled:false,installed:false};
  res.json({
   enabled:probe.enabled===true,
   installed:probe.installed===true,
   role:'EXTENSION_SIGN_OPTIONAL',
   replacesKeyVault:false,
   replacesSignPort:false,
   package:'@tronlink/tronlink-cli',
   pairsWith:'V25_WALLET_CLI',
   confirmExtensionSignRequired:true,
   deviceApprovalRequired:true,
   probe,
   balance:'POST /api/r536/tronlink-cli/balance',
   signOptions:'POST /api/r536/tronlink-cli/sign/options (auth + deviceId → DeviceApproval)',
   sign:'POST /api/r536/tronlink-cli/sign (auth + confirmExtensionSign + deviceRequestId)',
  });
 });
 app.post('/api/r536/tronlink-cli/balance',async(req,res)=>{
  if(!r536Live?.tronlinkCliBalance)return res.status(404).json({error:'R5.36 live deps not wired',code:'R536_NOT_WIRED'});
  try{res.json({ok:true,channel:'TRONLINK_CLI',result:await r536Live.tronlinkCliBalance(req.body||{})});}
  catch(e){res.status(e.code==='TRONLINK_CLI_OFF'?503:e.code==='ADDRESS_REQUIRED'||e.code==='INVALID_ADDRESS'?400:500).json({error:e.message,code:e.code||'TRONLINK_CLI_FAILED'});}
 });
 // Step 1: build plan + ask paired phone for DeviceApproval (same relay pattern as Owner signing).
 app.post('/api/r536/tronlink-cli/sign/options',auth,async(req,res)=>{
  if(!r536Live?.beginExtensionSignApproval)return res.status(404).json({error:'R5.36 live deps not wired',code:'R536_NOT_WIRED'});
  if(!approvalRelay)return res.status(503).json({error:'DeviceApproval relay not configured',code:'DEVICE_APPROVAL_RELAY_REQUIRED'});
  try{
   onlyKeys(req.body||{},['deviceId','type','toAddress','amount','contract','feeLimit']);
   const deviceId=req.body.deviceId;
   // A04: Relay+binding integrity required; deviceOwners alone is not approval.
   const {snapshot,gate}=evaluateBoundDeviceGate({
    owner:req.walletSession.owner,deviceId,deviceRegistry,deviceOwners,unboundDevices,deviceOwnerProvenance,strictProvenance,
   });
   if(!gate.ok)return res.status(gate.status).json(deviceTrustGateFailureBody(gate,snapshot));
   const out=await r536Live.beginExtensionSignApproval({
    owner:req.walletSession.owner,
    approvalRelay,
    deviceId,
    type:req.body.type,
    toAddress:req.body.toAddress,
    amount:req.body.amount,
    contract:req.body.contract??null,
    now:now(),
   });
   res.json({ok:true,channel:'TRONLINK_CLI_EXTENSION',...out});
  }catch(e){
   const code=e.code||'TRONLINK_CLI_OPTIONS_FAILED';
   const status=code==='TRONLINK_CLI_OFF'||code==='DEVICE_APPROVAL_RELAY_REQUIRED'?503:400;
   res.status(status).json({error:e.message,code});
  }
 });
 // Step 2: after phone approves — confirmExtensionSign + deviceRequestId → extension popup.
 app.post('/api/r536/tronlink-cli/sign',auth,async(req,res)=>{
  if(!r536Live?.extensionSignTransfer){
   return res.status(404).json({error:'R5.36 live deps not wired',code:'R536_NOT_WIRED'});
  }
  try{
   onlyKeys(req.body||{},['confirmExtensionSign','deviceRequestId','type','toAddress','amount','contract','feeLimit','localBroadcast']);
   if(req.body.confirmExtensionSign!==true){
    return res.status(400).json({error:'confirmExtensionSign:true required',code:'CONFIRM_REQUIRED'});
   }
   if(!approvalRelay)return res.status(503).json({error:'DeviceApproval relay not configured',code:'DEVICE_APPROVAL_RELAY_REQUIRED'});
   const deviceRequestId=req.body.deviceRequestId;
   if(typeof deviceRequestId!=='string'||!deviceRequestId){
    return res.status(400).json({error:'deviceRequestId required after sign/options',code:'DEVICE_APPROVAL_REQUIRED'});
   }
   const pending=r536Live.takePendingExtensionSign?.(deviceRequestId);
   if(!pending)return res.status(400).json({error:'Unknown or expired deviceRequestId; call sign/options again',code:'DEVICE_REQUEST_UNKNOWN'});
   const r=await approvalRelay.read(deviceRequestId);
   if(r.status!=='approved'||!r.approval){
    return res.status(403).json({error:'Paired phone has not approved this extension transfer plan',code:'DEVICE_APPROVAL_REQUIRED'});
   }
   if(r.planHash&&r.planHash!==pending.planHash){
    return res.status(403).json({error:'Device approval planHash mismatch',code:'PLAN_HASH_MISMATCH'});
   }
   const result=await r536Live.extensionSignTransfer({
    confirmExtensionSign:true,
    deviceRequestId,
    deviceApproval:r.approval,
    plan:pending.plan,
    _pending:pending,
    type:req.body.type,
    toAddress:req.body.toAddress,
    amount:req.body.amount,
    contract:req.body.contract??null,
    feeLimit:req.body.feeLimit??null,
    localBroadcast:req.body.localBroadcast===true,
   });
   res.json({ok:true,channel:'TRONLINK_CLI_EXTENSION',replacesKeyVault:false,deviceApprovalVerified:true,confirmExtensionSign:true,result});
  }catch(e){
   const code=e.code||'TRONLINK_CLI_SIGN_FAILED';
   const status=code==='TRONLINK_CLI_OFF'||code==='DEVICE_APPROVAL_RELAY_REQUIRED'||code==='DEVICE_GATE_REQUIRED'?503:code==='CONFIRM_REQUIRED'||code==='BOUNDARY'||code==='DEVICE_APPROVAL_REQUIRED'||code==='BROADCAST_DISABLED'||code==='TRANSFER_TYPE'||code==='AMOUNT'||code==='CONTRACT'||code==='INVALID_ADDRESS'||code==='TRANSFER_MISMATCH'||code==='PLAN_TRANSFER'?400:500;
   res.status(status).json({error:e.message,code});
  }
 });
 // --- R5.37 Secure Clipboard Bridge (state + ECDH; Appium host / PWA) ---
 const r537Required=(_req,res,next)=>r537Migration?next():res.status(404).json({error:'R5.37 migration service not wired'});
 app.get('/api/r537/status',r537Required,(_req,res)=>res.json(r537Migration.status()));
 app.post('/api/r537/migration',r537Required,(req,res)=>{
  try{
   const body=req.body||{};
   // create() already applies DEVICE_AUTHORIZED / OWNER_VERIFIED when seed fields present
   const view=r537Migration.create({
    deviceId:body.deviceId||null,
    ownerBase58:body.ownerBase58||null,
    ownerHex41:body.ownerHex41||null,
    importMode:body.importMode||null,
    allowedOperations:body.allowedOperations||null,
    wdaBundleId:body.wdaBundleId||null,
    clipboardTransport:body.clipboardTransport||null,
    ttlMs:body.ttlMs||null,
    scopeNote:body.scopeNote||null,
   });
   res.json(view);
  }catch(e){res.status(400).json({error:e.code||e.message});}
 });
 app.get('/api/r537/migration/:id',r537Required,(req,res)=>{
  try{res.json(r537Migration.get(req.params.id));}catch(e){res.status(404).json({error:e.code||e.message});}
 });
 app.get('/api/r537/migrations',r537Required,(_req,res)=>{
  try{res.json({tasks:r537Migration.list()});}catch(e){res.status(400).json({error:e.code||e.message});}
 });
 app.post('/api/r537/migration/:id/export-page-ready',r537Required,(req,res)=>{
  // Host/Appium marks export page (default source = Appium nav line).
  try{res.json(r537Migration.markExportPageReady(req.params.id,{...(req.body||{}),source:(req.body&&req.body.source)||'APPIUM_XCUITEST_ACTIVATE_APP'}));}catch(e){res.status(400).json({error:e.code||e.message});}
 });
 /** Hybrid Appium NAV: activateApp + selectors → EXPORT_PAGE_READY (never DeepLink). */
 app.post('/api/r537/migration/:id/appium-nav',r537Required,async(req,res)=>{
  try{
   if(typeof r537Migration.runAppiumNav!=='function'){
    return res.status(501).json({error:'Appium nav line not available',code:'APPIUM_NAV_UNAVAILABLE'});
   }
   if(!r537Migration.appiumAttached?.()){
    return res.status(503).json({
     error:'Appium driver not attached on V2.5 process',
     code:'APPIUM_UNCONFIGURED',
     hint:'Mac Wireless host: register + poll-nav (scripts/r537-mac-wireless-host.mjs). Windows V2.5 does not run XCUITest.',
     line:'APPIUM_XCUITEST_ACTIVATE_APP',
     deeplink:false,
     taskId:req.params.id,
     macHosts:typeof r537Migration.listMacHosts==='function'?r537Migration.listMacHosts():[],
    });
   }
   const out=await r537Migration.runAppiumNav(req.params.id,{
    selectorsPath:req.body?.selectorsPath||null,
    wdaBundleId:req.body?.wdaBundleId||null,
   });
   res.json(out);
  }catch(e){res.status(e.code==='APPIUM_UNCONFIGURED'?503:400).json({error:e.code||e.message,line:'APPIUM_XCUITEST_ACTIVATE_APP'});}
 });
 // --- Mac Wireless Automation Host (HTTPS relay → Windows V2.5) ---
 app.post('/api/r537/host/register',r537Required,(req,res)=>{
  try{
   if(typeof r537Migration.registerMacHost!=='function'){
    return res.status(501).json({error:'Mac host registry not available',code:'MAC_HOST_UNAVAILABLE'});
   }
   res.json(r537Migration.registerMacHost(req.body||{}));
  }catch(e){res.status(400).json({error:e.code||e.message});}
 });
 app.post('/api/r537/host/heartbeat',r537Required,(req,res)=>{
  try{
   const token=req.get('x-r537-host-token')||req.body?.token;
   res.json(r537Migration.heartbeatMacHost(token,req.body||{}));
  }catch(e){
   const st=e.code==='HOST_TOKEN_REQUIRED'||e.code==='HOST_TOKEN_INVALID'||e.code==='HOST_EXPIRED'?401:400;
   res.status(st).json({error:e.code||e.message});
  }
 });
 app.post('/api/r537/host/result',r537Required,(req,res)=>{
  try{
   const token=req.get('x-r537-host-token')||req.body?.token;
   const reported=r537Migration.reportMacHostResult(token,req.body||{});
   const taskId=req.body?.taskId;
   const status=req.body?.status;
   let migration=null;
   if(taskId&&(status==='EXPORT_PAGE_READY'||req.body?.phase==='EXPORT_PAGE_READY')){
    try{
     migration=r537Migration.markExportPageReady(taskId,{
      source:req.body?.line||'APPIUM_XCUITEST_ACTIVATE_APP',
      hostId:reported?.host?.hostId,
      wireless:true,
     });
    }catch(markErr){
     migration={error:markErr.code||markErr.message};
    }
   }
   res.json({...reported,migration});
  }catch(e){
   const st=e.code==='HOST_TOKEN_REQUIRED'||e.code==='HOST_TOKEN_INVALID'||e.code==='HOST_EXPIRED'?401:400;
   res.status(st).json({error:e.code||e.message});
  }
 });
 app.get('/api/r537/hosts',r537Required,(_req,res)=>{
  try{res.json({hosts:r537Migration.listMacHosts?.()||[]});}catch(e){res.status(400).json({error:e.code||e.message});}
 });
 // --- R5.37 WDT: SyncNode crypto trust (≠ Apple pairing / RemoteXPC) ---
 app.get('/api/r537/wdt/status',r537Required,(_req,res)=>{
  try{res.json(r537Migration.wdtStatus?.()??{error:'WDT not wired'});}catch(e){res.status(400).json({error:e.code||e.message});}
 });
 app.post('/api/r537/wdt/credentials/register',r537Required,async(req,res)=>{
  try{res.json(await r537Migration.wdtRegisterCredential(req.body||{}));}
  catch(e){res.status(400).json({error:e.code||e.message});}
 });
 app.post('/api/r537/wdt/pairing/challenge',r537Required,(req,res)=>{
  try{res.json(r537Migration.wdtCreatePairingChallenge(req.body||{}));}
  catch(e){res.status(400).json({error:e.code||e.message});}
 });
 app.post('/api/r537/wdt/pairing/complete',r537Required,async(req,res)=>{
  try{res.json(await r537Migration.wdtCompletePairing(req.body||{}));}
  catch(e){res.status(400).json({error:e.code||e.message});}
 });
 app.post('/api/r537/wdt/session/:id/seal',r537Required,(req,res)=>{
  try{res.json(r537Migration.wdtSeal(req.params.id,req.body||{}));}
  catch(e){res.status(400).json({error:e.code||e.message});}
 });
 app.post('/api/r537/migration/:id/export-confirmed',r537Required,(req,res)=>{
  try{
   const id=req.params.id;
   const cur=r537Migration.get(id);
   // Hybrid: do not skip Appium — require EXPORT_PAGE_READY before holder confirm.
   if(cur.status==='OWNER_VERIFIED'||cur.status==='TRONLINK_LAUNCHED'){
    return res.status(409).json({
     error:'AWAITING_APPIUM_NAV',
     code:'AWAITING_APPIUM_NAV',
     status:cur.status,
     hint:'Wait for Appium NAV_ONLY → EXPORT_PAGE_READY before paste/confirm',
    });
   }
   res.json(r537Migration.confirmOwnerExport(id));
  }catch(e){res.status(400).json({error:e.code||e.message});}
 });
 app.post('/api/r537/migration/:id/copy-confirmed',r537Required,(req,res)=>{
  try{res.json(r537Migration.confirmCopy(req.params.id));}catch(e){res.status(400).json({error:e.code||e.message});}
 });
 /** Hybrid: authorize one-time RemoteXPC clipboard read after holder copy. */
 app.post('/api/r537/migration/:id/clipboard-once',r537Required,(req,res)=>{
  try{
   if(typeof r537Migration.authorizeClipboardOnce!=='function'){
    return res.status(501).json({error:'clipboard-once not wired',code:'CLIPBOARD_ONCE_UNAVAILABLE'});
   }
   res.json(r537Migration.authorizeClipboardOnce(req.params.id,req.body||{}));
  }catch(e){res.status(400).json({error:e.code||e.message});}
 });
 app.get('/api/r537/migration/:id/handoff-notice',r537Required,(req,res)=>{
  try{
   if(typeof r537Migration.pwaHandoffNotice!=='function'){
    return res.status(501).json({error:'handoff notice unavailable'});
   }
   res.json(r537Migration.pwaHandoffNotice(req.params.id));
  }catch(e){res.status(404).json({error:e.code||e.message});}
 });
 app.post('/api/r537/migration/:id/ingest-v3',r537Required,(req,res)=>{
  try{
   const ks=req.body?.keystore;
   if(typeof ks!=='string')return res.status(400).json({error:'keystore string required'});
   const out=r537Migration.ingestPwaV3(req.params.id,ks);
   res.json(out);
  }catch(e){res.status(400).json({error:e.code||e.message});}
 });
 /**
  * R5.37.1: ecdh-upload extended — full keystore deposit OR payloadType PASSWORD_ONLY.
  * PASSWORD_ONLY reuses Deposit session crypto; does not rebuild key agreement.
  */
 app.post('/api/r537/migration/:id/ecdh-upload',r537Required,async(req,res)=>{
  try{
   const body=req.body||{};
   const payloadType=body.payloadType||body.type||null;
   if(payloadType==='PASSWORD_ONLY'){
    if(typeof r537Migration.passwordDeposit!=='function'){
     return res.status(501).json({error:'password-deposit not wired',code:'PASSWORD_DEPOSIT_UNAVAILABLE'});
    }
    // Device-signed envelope (same as /password-deposit) — PWA or automation with device key
    if(typeof body.deviceId==='string'&&typeof body.payload==='string'&&typeof body.signature==='string'){
     return res.json(await r537Migration.passwordDeposit(req.params.id,body));
    }
    return res.status(400).json({
     error:'PASSWORD_ONLY requires device-signed envelope (deviceId/payload/signature) or POST /password-deposit',
     code:'PASSWORD_ONLY_ENVELOPE_REQUIRED',
    });
   }
   const {serverPublicKey,session,keystore,password}=body;
   if(keystore==null||keystore===''){
    return res.status(400).json({
     error:'keystore required for full deposit — use payloadType PASSWORD_ONLY or /password-deposit when V3 is stashed',
     code:'KEYSTORE_REQUIRED_USE_PASSWORD_DEPOSIT',
    });
   }
   const out=r537Migration.buildEcdhUpload(req.params.id,{
    serverPublicKey,
    session,
    keystoreUtf8:keystore,
    password,
   });
   res.json({
    task:out.task,
    upload:out.upload,
    digestSha256:out.digestSha256,
    digestPrefix:out.digestSha256.slice(0,12),
    payloadType:'FULL_DEPOSIT',
   });
  }catch(e){
   const code=e.code||e.message;
   const status=code==='DEPOSIT_REPLAY'?409:400;
   res.status(status).json({error:code,code:typeof e.code==='string'?e.code:undefined});
  }
 });
 /** R5.37.1 PWA primary: password-only ECDH (V3 from Windows stash). Alias of ecdh-upload PASSWORD_ONLY. */
 app.post('/api/r537/migration/:id/password-deposit',r537Required,async(req,res)=>{
  try{
   if(typeof r537Migration.passwordDeposit!=='function'){
    return res.status(501).json({error:'password-deposit not wired',code:'PASSWORD_DEPOSIT_UNAVAILABLE'});
   }
   res.json(await r537Migration.passwordDeposit(req.params.id,req.body||{}));
  }catch(e){
   const code=e.code||e.message;
   const status=code==='DEPOSIT_REPLAY'?409:400;
   res.status(status).json({error:code,code:typeof e.code==='string'?e.code:undefined});
  }
 });
 app.post('/api/r537/migration/:id/deposit-committed',r537Required,async(req,res)=>{
  try{
   const view=await r537Migration.onDepositCommitted(req.params.id,req.body||{});
   res.json(view);
  }catch(e){res.status(400).json({error:e.code||e.message});}
 });
 app.post('/api/r537/migration/:id/sync-vault',r537Required,(req,res)=>{
  try{res.json(r537Migration.syncVaultReady(req.params.id));}catch(e){res.status(400).json({error:e.code||e.message});}
 });
 const newChallenge=ownerInput=>{
  if(challenges.size>=1000)throw Error('Too many pending login challenges');
  const owner=hexAddress(ownerInput),id=randomUUID(),expiresAt=now()+300000;
  const message=walletSessionMessage({origin,owner,nonce:id,expiresAt});
  challenges.set(id,{owner,message,expiresAt});return {id,message,expiresAt};
 };
 const unifiedAuth=createUnifiedAuthHub({now});
 // Both login paths (TronLink and Owner vault) end here: the Owner signature on this server's challenge is verified on chain authority.
 const openSession=async(id,signatures,res,pairId,pairService=wcPairs)=>{
  const challenge=challenges.get(id),rc2=pairService!==wcPairs;
  const refuse=(reason,error)=>{sessionAudit({event:'session_login_rejected',reason,owner:challenge?auditOwner(challenge.owner):null,channel:rc2?'RC2':pairId?'WALLETCONNECT':'WALLET_SIGNATURE'});return res.status(401).json({error});};
  if(!challenge||challenge.expiresAt<=now())return refuse('CHALLENGE_EXPIRED_OR_CONSUMED','Challenge expired or consumed');
  challenges.delete(id);
  const pair=pairId ? pairService.getPair(pairId) : null;
  const currentPair=()=>{
   const live=pairService.getPair(pairId);
   if(live?.status!=='connected')return false;
   return (!rc2||pairService.publicStatus(live).status==='connected')&&hexAddress(live.address)===challenge.owner;
  };
  if(pairId && !currentPair())return refuse('PAIR_OWNER_MISMATCH','WalletConnect pair does not match Owner');
  if(!Array.isArray(signatures)||signatures.length<1||signatures.length>5)throw Error('Owner signatures required');
  const identity=await services.verifyIdentity(challenge.owner,challenge.message,signatures);
  if(identity?.verified!==true||! /^[0-9a-f]{64}$/.test(identity.ownerFingerprint||'')||await services.ownerFingerprint(challenge.owner)!==identity.ownerFingerprint)return refuse('SIGNATURE_REJECTED','Owner login signature rejected');
  if(challenge.expiresAt<=now())return refuse('CHALLENGE_EXPIRED_WHILE_VERIFYING','Challenge expired while verifying');
  const token=randomBytes(32).toString('base64url'),session={id:randomUUID(),owner:challenge.owner,ownerFingerprint:identity.ownerFingerprint,authenticatedAt:now(),expiresAt:Math.min(now()+1800000,rc2&&pair?.expiresAt||Infinity)};
  if(pairId && !currentPair())return refuse('PAIR_EXPIRED','WalletConnect pair expired');
  if(walletSessionLedger)walletSessionLedger.record({
   sessionId:session.id,owner:session.owner,origin,network:'nile',expiresAt:session.expiresAt,
   verifiedAt:now(),challengeId:id,challengeHash:hash(challenge.message),
   signatureHashes:signatures.map(signature=>hash(signature)),ownerFingerprint:identity.ownerFingerprint,
   walletConnect:pair ? {pairId:rc2 ? undefined : pairId, channel:rc2 ? 'RC2' : undefined, approvalVerified:true} : null,
   phoneEvidence:{appOpened:null,passwordVerified:null,homeScreenObserved:null},
  });
  if(rc2){session.rc2Pair=currentPair;session.rc2PairId=pairId;}
  sessions.set(hash(token),session);
  sessionAudit({event:'session_opened',method:rc2?'RC2':pairId?'WALLETCONNECT':'WALLET_SIGNATURE',owner:auditOwner(session.owner),sessionId:session.id,expiresAt:session.expiresAt});
  if(!rc2)try{
   const ownerB58=typeof session.owner==='string'&&session.owner.startsWith('T')?session.owner:base58FromHex41(session.owner);
   unifiedAuth.observeDesktop({owner:ownerB58});
  }catch{/* session still issued */}
  res.json({token,expiresAt:session.expiresAt,owner:session.owner});
 };
 app.post('/api/session/challenge',(req,res)=>{onlyKeys(req.body,['owner']);res.json(newChallenge(req.body.owner));});
 // GET alias for clients that cannot POST. GET skips the Origin guard above; a challenge alone grants nothing.
 // Returns the Owner's pending (unexpired) challenge if one exists, otherwise mints a new one.
 app.get('/api/session/challenge',(req,res)=>{
  const query=req.query??{};
  if(Object.keys(query).some(key=>key!=='owner'&&key!=='id')||typeof query.owner!=='string')return res.status(400).json({error:'Unexpected request field'});
  let owner;
  try{owner=hexAddress(query.owner);}catch{return res.status(400).json({error:'OWNER_ADDRESS_REQUIRED',code:'OWNER_ADDRESS_REQUIRED'});}
  const wantedId=typeof query.id==='string'&&query.id?query.id:null;
  let found=null;
  for(const [id,row] of challenges){
   if(row.expiresAt<=now()||row.owner!==owner)continue;
   if(wantedId&&id!==wantedId)continue;
   if(!found||row.expiresAt>=found.expiresAt)found={id,message:row.message,expiresAt:row.expiresAt};
  }
  res.set('Cache-Control','no-store').json(found||newChallenge(query.owner));
 });
 app.post('/api/session',async(req,res)=>{onlyKeys(req.body,['id','signatures','pairId']);if(req.body.pairId!==undefined&&(typeof req.body.pairId!=='string'||!req.body.pairId))throw Error('Invalid WalletConnect pair ID');await openSession(req.body.id,req.body.signatures,res,req.body.pairId);});
 app.get('/api/session/evidence',auth,(req,res)=>{
  const evidence=walletSessionLedger?.get(req.walletSession.id,now());
  res.status(evidence?200:404).json(evidence||{error:'OWNER_SESSION_EVIDENCE_UNAVAILABLE'});
 });
 // R5.66 — TRON Nile WalletConnect (server SignClient pairing; browser only shows QR / polls).
 // Browser WSS to relay.walletconnect.org often hangs under TUN/fake-ip; Node relay path works.
 const wcPairs=walletConnectPairs??createWalletConnectPairService({origin,env:process.env,now});
 const revokeRc2Sessions=pairId=>{
  for(const [key,session]of sessions){
   if(session.rc2PairId===pairId)endSession(key,session,'rc2_pair_ended');
  }
 };
 mountTronWalletRc2(app,{origin,services,createChallenge:newChallenge,openSession,writeSessionLedger:walletSessionLedger,deviceRegistry,auditFile:rc2AuditFile,broadcastEnabled,revokeWorkflowSessions:revokeRc2Sessions,systemAuth,now});
 const dropEndedWcPair=()=>{
  const previous=unifiedAuth.snapshot();
  if(previous.connectionStatus!=='CONNECTED'||!previous.pairId||
      !['server-pair','desktop-pipeline'].includes(previous.source))return;
  const tracked=wcPairs.getPair(previous.pairId);
  if(!tracked||wcPairs.publicStatus(tracked).status!=='connected')unifiedAuth.disconnectPair(previous.pairId);
 };
 const ingestWcUnified=(pair)=>{
  dropEndedWcPair();
  if(!pair)return;
  const pub=wcPairs.publicStatus(pair);
  try{
   if(pub.status==='connected'&&pub.address){
    unifiedAuth.applyWalletConnect({pairId:pub.pairId,address:pub.address,status:'connected',source:'server-pair'});
   }else if(pub.status==='pairing'){
    unifiedAuth.applyWalletConnect({pairId:pub.pairId,status:'pairing',source:'server-pair'});
   }
  }catch{/* hub stays previous snapshot */}
 };
 let delegatedExecution;
 mountDesktopPipelineApi(app,{
  services,
  engine,
  ownerVault,
  broadcastEnabled:broadcastEnabled===true,
  signerReady:signerReady===true,
  getDesktopGrantStatus: owner => delegatedExecution?.desktopGrantStatus(owner),
  getActivePair:()=>{
   const p=typeof wcPairs.getSessionPair==='function'?wcPairs.getSessionPair():wcPairs.getActivePair();
   return p?wcPairs.publicStatus(p):null;
  },
  unifiedAuth,
  resolveSession:liveSession,
 });
  delegatedExecution = mountDelegatedExecutionApi(app,{
  auth,
  onlyKeys,
  now,
  unifiedAuth,
  ownerVault,
  getSignerAddress:()=>{
   const s=typeof services.signerAddress==='function'?services.signerAddress():null;
   if(!s)return null;
   try{return String(s).startsWith('T')?s:base58FromHex41(s);}catch{return null;}
  },
  resolveSession:liveSession,
  getSessionPair:()=>{
   const p=typeof wcPairs.getSessionPair==='function'?wcPairs.getSessionPair():wcPairs.getActivePair();
   return p?wcPairs.publicStatus(p):null;
  },
  buildTrc20Approve:(args)=>services.buildTrc20Approve(args),
  broadcastEnabled,
  prepareDelegatedTransfer:services.prepareDelegatedTransfer?.bind(services),
  broadcast:services.broadcast?.bind(services),
  verifyTrc20Approve:typeof services.verifyTrc20Approve==='function'?(args)=>services.verifyTrc20Approve(args):undefined,
  isDeviceBound:(ownerBase58)=>{
   try{
    const target=hexAddress(ownerBase58);
    return Object.values(deviceOwners??{}).some((owners)=>Array.isArray(owners)&&owners.some((o)=>{try{return hexAddress(o)===target;}catch{return false;}}));
   }catch{return false;}
  },
 });
 /** @type {{ phoneHref: string, pairId: string, watchHref: string, tronlinkDappHref: string|null, expiresAt: number }|null} */
 let wcPhoneHandoff=null;
 /** @type {number} */
 let wcEnsureLastAt=0;
 const WC_ENSURE_COOLDOWN_MS=8_000;
 const isWcNilePhoneHref=(href)=>{
  try{
   const u=new URL(href);
   return u.protocol==='https:'&&u.pathname.endsWith('/pwa/wc-nile.html')&&href.length<=2048;
  }catch{return false;}
 };
 const publishWcPhoneHandoff=(pairId)=>{
  const phoneHref=buildPhoneWcHref(origin,origin);
  const watchHref=buildWatchHref(origin,origin);
  if(!isWcNilePhoneHref(phoneHref)||!pairId)throw Error('INVALID_PHONE_HANDOFF');
  wcPhoneHandoff={
   phoneHref,
   pairId,
   watchHref,
   tronlinkDappHref:null,
   expiresAt:now()+300_000,
  };
  return wcPhoneHandoff;
 };
 const wcInstance={pid:process.pid,startedAt:new Date().toISOString()};
 app.get('/api/walletconnect/config',(_req,res)=>{
  // instance: non-sensitive identity so two listeners on one port can be told apart (diagnostic D11).
  res.json({...resolveWalletConnectPublicConfig({origin}),pairMode:'server-sign-client',sdk:walletSdkCatalog(),instance:wcInstance});
 });
 const wcQrPng=async(uri)=>{
  if(!isWalletConnectUri(uri)||uri.length>2048)return null;
  return QRCode.toBuffer(uri,{type:'png',errorCorrectionLevel:'M',margin:2,width:320,color:{dark:'#172329',light:'#ffffff'}});
 };
 app.get('/api/walletconnect/qr.png',async(req,res)=>{
  const uri=typeof req.query.uri==='string'?req.query.uri:'';
  try{
   const png=await wcQrPng(uri);
   if(!png)return res.status(400).type('text/plain').send('invalid wc uri');
   res.setHeader('Cache-Control','no-store');
   res.type('image/png').send(png);
  }catch{
   res.status(500).type('text/plain').send('qr failed');
  }
 });
 // Pairing-image analogue: phone jsQR reads the computer's current WC QR (no uri query).
 app.get('/api/walletconnect/active-qr.png',async(_req,res)=>{
  const pair=wcPairs.getActivePair();
  if(!pair?.uri)return res.status(404).type('text/plain').send('no active pair');
  try{
   const png=await wcQrPng(pair.uri);
   if(!png)return res.status(500).type('text/plain').send('qr failed');
   res.setHeader('Cache-Control','no-store');
   res.type('image/png').send(png);
  }catch{
   res.status(500).type('text/plain').send('qr failed');
  }
 });
 // Safari Camera → open phoneHref (PWA). Only allows /pwa/wc-nile.html HTTPS URLs.
 app.get('/api/walletconnect/phone-qr.png',async(req,res)=>{
  const href=typeof req.query.href==='string'?req.query.href:(wcPhoneHandoff?.phoneHref||'');
  if(!isWcNilePhoneHref(href))return res.status(400).type('text/plain').send('invalid phone href');
  try{
   const png=await QRCode.toBuffer(href,{type:'png',errorCorrectionLevel:'M',margin:2,width:360,color:{dark:'#172329',light:'#ffffff'}});
   res.setHeader('Cache-Control','no-store');
   res.type('image/png').send(png);
  }catch{
   res.status(500).type('text/plain').send('phone qr failed');
  }
 });
 app.post('/api/walletconnect/pair',async(_req,res)=>{
  try{
   const out=await wcPairs.createPair();
   res.json(out);
  }catch(error){
   res.status(502).json({error:'WALLETCONNECT_PAIR_FAILED',detail:String(error?.message||error)});
  }
 });
 // Phone PWA auto-fetch (pairing-image analogue): current pairing URI without knowing pairId.
 app.get('/api/walletconnect/active',(_req,res)=>{
  const pair=wcPairs.getActivePair();
  if(!pair)return res.status(404).json({error:'WALLETCONNECT_NO_ACTIVE_PAIR'});
  res.set('Cache-Control','no-store');
  res.json(wcPairs.publicStatus(pair));
 });
 // Desktop attaches here after the phone already approved (active pairing is gone).
 app.get('/api/walletconnect/session',(_req,res)=>{
  const pair=typeof wcPairs.getSessionPair==='function'?wcPairs.getSessionPair():wcPairs.getActivePair();
  if(!pair)return res.status(404).json({error:'WALLETCONNECT_NO_SESSION',PRODUCTION_E2E_SUCCESS:false});
  ingestWcUnified(pair);
  res.set('Cache-Control','no-store');
  res.json({...wcPairs.publicStatus(pair),unified:unifiedAuth.snapshot(),PRODUCTION_E2E_SUCCESS:false});
 });
 // Mirror onboarding autoFetchPairingQr: phone asks server to createPair + handoff when idle.
 app.post('/api/walletconnect/ensure-active',async(req,res)=>{
  try{
   onlyKeys(req.body||{},[]);
   let pair=wcPairs.getActivePair();
   let created=false;
   if(!pair){
    const since=now()-wcEnsureLastAt;
    if(since<WC_ENSURE_COOLDOWN_MS){
     return res.status(429).json({
      error:'WALLETCONNECT_ENSURE_COOLDOWN',
      retryAfterMs:WC_ENSURE_COOLDOWN_MS-since,
      PRODUCTION_E2E_SUCCESS:false,
     });
    }
    wcEnsureLastAt=now();
    const out=await wcPairs.createPair();
    pair=wcPairs.getPair(out.pairId);
    created=true;
   }
   if(!pair)return res.status(502).json({error:'WALLETCONNECT_ENSURE_FAILED',detail:'NO_PAIR'});
   const handoff=publishWcPhoneHandoff(pair.id);
   res.set('Cache-Control','no-store');
   res.json({
    created,
    ...wcPairs.publicStatus(pair),
    phoneHref:handoff.phoneHref,
    watchHref:handoff.watchHref,
    PRODUCTION_E2E_SUCCESS:false,
   });
  }catch(error){
   res.status(502).json({error:'WALLETCONNECT_ENSURE_FAILED',detail:String(error?.message||error),PRODUCTION_E2E_SUCCESS:false});
  }
 });
 // Published by r566:wc-session:autorun / ensure-active — Safari wc-watch polls this and location.assign(phoneHref).
 app.get('/api/walletconnect/phone-handoff',(_req,res)=>{
  if(!wcPhoneHandoff||wcPhoneHandoff.expiresAt<=now()){
   wcPhoneHandoff=null;
   return res.status(404).json({error:'WALLETCONNECT_NO_PHONE_HANDOFF'});
  }
  res.set('Cache-Control','no-store');
  res.json(wcPhoneHandoff);
 });
 app.post('/api/walletconnect/phone-handoff',(req,res)=>{
  onlyKeys(req.body,['phoneHref','pairId','watchHref','tronlinkDappHref','ttlMs']);
  const phoneHref=typeof req.body.phoneHref==='string'?req.body.phoneHref.trim():'';
  const pairId=typeof req.body.pairId==='string'?req.body.pairId.trim():'';
  const watchHref=typeof req.body.watchHref==='string'?req.body.watchHref.trim():'';
  const tronlinkDappHref=typeof req.body.tronlinkDappHref==='string'?req.body.tronlinkDappHref.trim():null;
  const ttlMs=Number(req.body.ttlMs);
  if(!isWcNilePhoneHref(phoneHref)||!pairId)return res.status(400).json({error:'INVALID_PHONE_HANDOFF'});
  wcPhoneHandoff={
   phoneHref,
   pairId,
   watchHref:watchHref||phoneHref,
   tronlinkDappHref:tronlinkDappHref&&tronlinkDappHref.startsWith('tronlinkoutside://')?tronlinkDappHref:null,
   expiresAt:now()+(Number.isFinite(ttlMs)&&ttlMs>0?Math.min(ttlMs,600000):300000),
  };
  res.set('Cache-Control','no-store');
  res.json({ok:true,...wcPhoneHandoff,PRODUCTION_E2E_SUCCESS:false});
 });
 app.get('/api/walletconnect/pair/:id',(req,res)=>{
  const pair=wcPairs.getPair(req.params.id);
  if(!pair)return res.status(404).json({error:'WALLETCONNECT_PAIR_NOT_FOUND'});
  ingestWcUnified(pair);
  res.json({...wcPairs.publicStatus(pair),sessionEvidenceSupported:Boolean(walletSessionLedger)});
 });
 app.post('/api/walletconnect/pair/:id/sign-message',async(req,res)=>{
  onlyKeys(req.body,['message']);
  const pair=wcPairs.getPair(req.params.id);
  const session=pair&&wcPairs.publicStatus(pair);
  if(session?.status!=='connected'||!session.address)return res.status(409).json({error:'WALLETCONNECT_SESSION_UNAVAILABLE'});
  const owner=hexAddress(session.address);
  const challenge=[...challenges.values()].find(item=>item.owner===owner&&item.message===req.body.message&&item.expiresAt>now());
  if(!challenge)return res.status(403).json({error:'WALLETCONNECT_LOGIN_CHALLENGE_REQUIRED',detail:'只允许请求当前钱包的有效登录挑战'});
  try{
   const signature=await wcPairs.signMessage(req.params.id,req.body.message);
   res.json({signature});
  }catch(error){
   const msg=String(error?.message||error);
   const status=error.code==='WALLETCONNECT_METHOD_NOT_APPROVED'?403:(/不存在|过期|尚未/.test(msg)?409:502);
   const rejected=[4001,5000].includes(Number(error?.code))||/user (rejected|denied)|用户拒绝/i.test(msg);
   const timeout=!rejected&&/timed? ?out|timeout|超时|request expired/i.test(msg);
   res.status(rejected?409:timeout?504:status).json({
    error:rejected?'WALLETCONNECT_SIGN_REJECTED':timeout?'WALLETCONNECT_SIGN_TIMEOUT':'WALLETCONNECT_SIGN_FAILED',
    detail:rejected?'钱包已拒绝登录签名':timeout?'登录签名等待超时':msg,
   });
  }
 });
 app.post('/api/walletconnect/pair/:id/sign-transaction',auth,async(req,res)=>{
  onlyKeys(req.body,['transaction']);
  const pair=wcPairs.getPair(req.params.id);
  const session=pair&&wcPairs.publicStatus(pair);
  if(session?.status!=='connected'||!session.address)return res.status(409).json({error:'WALLETCONNECT_SESSION_UNAVAILABLE'});
  if(hexAddress(session.address)!==req.walletSession.owner)return res.status(403).json({error:'WALLETCONNECT_OWNER_MISMATCH'});
  try{
   const signed=await wcPairs.signTransaction(req.params.id,req.body.transaction);
   res.json({signed});
  }catch(error){
   const msg=String(error?.message||error);
   const status=error.code==='WALLETCONNECT_METHOD_NOT_APPROVED'?403:(/不存在|过期|尚未/.test(msg)?409:502);
   res.status(status).json({error:'WALLETCONNECT_SIGN_TX_FAILED',detail:msg});
  }
 });
 app.delete('/api/walletconnect/pair/:id',async(req,res)=>{
  const closed=await wcPairs.closePair(req.params.id);
  unifiedAuth.disconnectPair(req.params.id);
  res.json(closed);
 });
 const vaultRequired=(_req,res,next)=>ownerVault&&ownerVault.status().configured!==false?next():res.status(404).json({error:'Owner vault not configured'});
 // Owner KeyVault only: R5.35 PASSWORD_V1 unlock; legacy Passkey importRegister detection kept for presence checks.
 const keyVaultRequired=(_req,res,next)=>typeof ownerVault?.unlockPassword==='function'||typeof ownerVault?.importRegister==='function'?next():res.status(404).json({error:'Owner KeyVault not configured'});
 // R5.35: Passkey session paths deprecated under password unlock.
 app.post('/api/owner-vault/session/options',vaultRequired,(_req,res)=>res.status(404).json({error:'Passkey vault session deprecated under R5.35; use POST /api/owner-vault/password/unlock',code:'PASSKEY_DEPRECATED'}));
 app.post('/api/owner-vault/session',vaultRequired,(_req,res)=>res.status(404).json({error:'Passkey vault session deprecated under R5.35; use POST /api/owner-vault/password/unlock',code:'PASSKEY_DEPRECATED'}));
 app.post('/api/owner-vault/password/unlock',vaultRequired,async(req,res)=>{
  onlyKeys(req.body,['password']);
  let password=req.body.password;
  try{
   if(typeof ownerVault.unlockPassword!=='function')return res.status(404).json({error:'Password unlock not configured'});
   if(typeof password!=='string'||!password)throw Error('V3 Keystore password required');
   const challenge=newChallenge(ownerVault.status().owner);
   let unlocked;
   try{unlocked=await ownerVault.unlockPassword(password,{sessionChallenge:challenge});}
   catch(error){
    challenges.delete(challenge.id);
    const code=auditCode(error);
    sessionAudit({event:'unlock_rejected',scope:'OWNER_VAULT',code,owner:auditOwner(ownerVault.status().owner)});
    if(code==='UNLOCK_THROTTLED'||code==='UNLOCK_BUSY')return res.status(429).json({error:error.message,code,retryAfterMs:error.retryAfterMs??null});
    throw error;
   }
   password='';req.body.password='';
   const token=randomBytes(32).toString('base64url');
   const challengeRow=challenges.get(challenge.id);challenges.delete(challenge.id);
   // A refused login must not leave an unlock session behind that nobody holds a token for.
   const refuse=(reason,error)=>{ownerVault.lockPassword(unlocked.unlockToken);sessionAudit({event:'session_login_rejected',reason,owner:auditOwner(ownerVault.status().owner),channel:'PASSWORD_UNLOCK'});return res.status(401).json({error});};
   if(!challengeRow||challengeRow.expiresAt<=now())return refuse('CHALLENGE_EXPIRED_OR_CONSUMED','Challenge expired or consumed');
   const identity=await services.verifyIdentity(challengeRow.owner,challengeRow.message,[unlocked.signature]);
   if(identity?.verified!==true||!/^[0-9a-f]{64}$/.test(identity.ownerFingerprint||'')||await services.ownerFingerprint(challengeRow.owner)!==identity.ownerFingerprint)return refuse('SIGNATURE_REJECTED','Owner login signature rejected');
   const session={id:randomUUID(),owner:challengeRow.owner,ownerFingerprint:identity.ownerFingerprint,authenticatedAt:now(),expiresAt:now()+1800000};sessions.set(hash(token),session);
   sessionAudit({event:'unlock_succeeded',scope:'OWNER_VAULT',owner:auditOwner(session.owner),sessionId:session.id,unlockExpiresAt:unlocked.expiresAt});
   sessionAudit({event:'session_opened',method:'PASSWORD_UNLOCK',owner:auditOwner(session.owner),sessionId:session.id,expiresAt:session.expiresAt});
   res.json({token,expiresAt:session.expiresAt,owner:session.owner,unlockToken:unlocked.unlockToken,unlockExpiresAt:unlocked.expiresAt,ownerUnlock:{mode:'PASSWORD_SESSION',ttlMs:unlocked.ttlMs,unlocked:true,expiresAt:unlocked.expiresAt}});
  }finally{if(typeof req.body.password==='string')req.body.password='';if(typeof password==='string')password='';}
 });
 app.delete('/api/owner-vault/password/unlock',async(req,res)=>{
  onlyKeys(req.body,['unlockToken']);
  if(typeof ownerVault?.lockPassword!=='function')return res.status(404).json({error:'Password unlock not configured'});
  const out=ownerVault.lockPassword(req.body.unlockToken);
  const bearer=req.get('authorization')?.match(/^Bearer ([A-Za-z0-9_-]{43})$/)?.[1];
  const s=bearer?sessions.get(hash(bearer)):null;
  if(s&&endSession(hash(bearer),s,'unlock_locked'))lockOwnerUnlocks(s.owner);
  res.json({locked:out.locked===true,ownerUnlock:ownerVault.unlockStatus?.()??{mode:'PASSWORD_SESSION',ttlMs:900000,unlocked:false,expiresAt:null}});
 });
 app.delete('/api/session',auth,(req,res)=>{endSession(hash(req.get('authorization').slice(7)),req.walletSession,'logout');lockOwnerUnlocks(req.walletSession.owner);res.json({closed:true});});
 app.post('/api/root-lab/owner-signing/:id/sign',async(req,res)=>{
  if(!ownerSigningGateway)return res.status(404).json({error:'Owner signing gateway not configured'});
  const token=req.get('authorization')?.match(/^Bearer ([A-Za-z0-9_-]{43})$/)?.[1];
  try{res.json(await ownerSigningGateway.signWithToken(req.params.id,req.body,token));}
  catch{res.status(403).json({error:'Scoped signing rejected; inspect grant without automatic retry'});}
 });
 const signingRequired=(_req,res,next)=>ownerSigningGateway&&approvalRelay?next():res.status(404).json({error:'Owner signing gateway not configured'});
 app.post('/api/owner-signing/grants/options',auth,signingRequired,async(req,res)=>{
  onlyKeys(req.body,['workflowIds','expiresAt','deviceId']);
  const {snapshot,gate}=evaluateBoundDeviceGate({
   owner:req.walletSession.owner,deviceId:req.body.deviceId,deviceRegistry,deviceOwners,unboundDevices,deviceOwnerProvenance,strictProvenance,
  });
  if(!gate.ok)return res.status(gate.status).json(deviceTrustGateFailureBody(gate,snapshot));
  const out=await ownerSigningGateway.options({workflowIds:req.body.workflowIds,expiresAt:req.body.expiresAt},req.walletSession);
  try{const r=await approvalRelay.request({deviceId:req.body.deviceId,plan:out.plan,planHash:out.planHash,nonce:out.nonce,expiresAt:out.plan.expiresAt});res.json({...out,deviceRequestId:r.id,DEVICE_TRUST_STATUS:snapshot.DEVICE_TRUST_STATUS});}
  catch{ownerSigningGateway.revoke(out.grant.id,req.walletSession);throw Error('Custody approval relay unavailable');}
 });
 app.post('/api/owner-signing/grants/:id/commit',auth,signingRequired,async(req,res)=>{
  onlyKeys(req.body,['response','deviceRequestId','consentToContinuousServerCustody']);
  const r=await approvalRelay.read(req.body.deviceRequestId);
  if(r.status!=='approved'||!r.approval)throw Error('Paired device custody approval required');
  res.json(await ownerSigningGateway.commit(req.params.id,{response:req.body.response,deviceApproval:r.approval,consentToContinuousServerCustody:req.body.consentToContinuousServerCustody},req.walletSession));
 });
 app.get('/api/owner-signing/grants/:id',auth,signingRequired,(req,res)=>res.json(ownerSigningGateway.get(req.params.id,req.walletSession)));
 app.delete('/api/owner-signing/grants/:id',auth,signingRequired,(req,res)=>{onlyKeys(req.body,[]);res.json(ownerSigningGateway.revoke(req.params.id,req.walletSession));});
 app.post('/api/owner-signing/grants/:id/sign',auth,signingRequired,async(req,res)=>res.json(await ownerSigningGateway.sign(req.params.id,req.body,req.walletSession)));
 const submissionRequired=(_req,res,next)=>ownerSigningSubmission&&approvalRelay?next():res.status(404).json({error:'Owner submission service not configured'});
 app.post('/api/owner-signing/submissions/:id/device/options',auth,submissionRequired,async(req,res)=>{
  onlyKeys(req.body,['deviceId']);
  const {snapshot,gate}=evaluateBoundDeviceGate({
   owner:req.walletSession.owner,deviceId:req.body.deviceId,deviceRegistry,deviceOwners,unboundDevices,deviceOwnerProvenance,strictProvenance,
  });
  if(!gate.ok)return res.status(gate.status).json(deviceTrustGateFailureBody(gate,snapshot));
  const v=await ownerSigningSubmission.devicePlan(req.params.id,req.walletSession);
  const r=await approvalRelay.request({deviceId:req.body.deviceId,plan:v.plan,planHash:v.planHash,nonce:randomBytes(32).toString('base64url'),expiresAt:Math.min(v.plan.expiresAt,now()+120000)});
  res.json({deviceRequestId:r.id,workflowId:v.id,planHash:v.planHash,transactionId:v.deviceTransactionId??v.plan.prepared.permissionTransaction.txID,DEVICE_TRUST_STATUS:snapshot.DEVICE_TRUST_STATUS});
 });
 app.post('/api/owner-signing/submissions/:id/broadcast',auth,submissionRequired,async(req,res)=>{
  onlyKeys(req.body,['planHash','transactionId','approveBroadcast','deviceRequestId']);
  if(!broadcastEnabled)return res.status(403).json({error:'Broadcast disabled'});
  const r=await approvalRelay.read(req.body.deviceRequestId);if(r.status!=='approved'||!r.approval)throw Error('Original transaction device approval required');
  res.json(await ownerSigningSubmission.broadcast(req.params.id,{planHash:req.body.planHash,transactionId:req.body.transactionId,approveBroadcast:req.body.approveBroadcast,deviceApproval:r.approval},req.walletSession));
 });
 app.post('/api/owner-signing/submissions/:id/proof',auth,submissionRequired,async(req,res)=>{
  if(!broadcastEnabled)return res.status(403).json({error:'Broadcast disabled'});
  onlyKeys(req.body,['planHash','transactionId','approveBroadcast','deviceRequestId']);
  const r=await approvalRelay.read(req.body.deviceRequestId);if(r.status!=='approved'||!r.approval)throw Error('Fresh device approval required for proof');
  res.json(await ownerSigningSubmission.proof(req.params.id,{planHash:req.body.planHash,transactionId:req.body.transactionId,approveBroadcast:req.body.approveBroadcast,deviceApproval:r.approval},req.walletSession));
 });
 app.get('/api/owner-signing/submissions/:id',auth,submissionRequired,(req,res)=>res.json(ownerSigningSubmission.get(req.params.id,req.walletSession)));
 app.post('/api/owner-signing/submissions/:id/reconcile',auth,submissionRequired,async(req,res)=>{onlyKeys(req.body,[]);res.json(await ownerSigningSubmission.reconcile(req.params.id,req.walletSession));});
 app.post('/api/owner-signing/submissions/:id/execute',auth,submissionRequired,async(req,res)=>{
  if(req.body.dryRun===false&&!broadcastEnabled)return res.status(403).json({error:'Broadcast disabled'});
  res.json(await ownerSigningSubmission.execute(req.params.id,req.body,req.walletSession));
 });
 app.get('/api/account',auth,async(req,res)=>{
  const a=await services.readAccount(req.walletSession.owner);
  if(a.ownerFingerprint!==req.walletSession.ownerFingerprint)return res.status(401).json({error:'Owner authority changed; authenticate again'});
  res.json({network:'nile',chainId:3448148188,owner:base58FromHex41(a.owner),ownerPermission:displayPermission(a.snapshot.owner),activePermissions:a.snapshot.actives.map(displayPermission),witnessPermission:displayPermission(a.snapshot.witness),signer:{address:base58FromHex41(a.signer),hasOtherAuthority:a.signerHasOtherAuthority},plannedPermission:{action:a.action,permissionId:a.permissionId,...displayPermission(a.target)},ready:a.ready,reason:a.reason,readAt:now()});
 });
 app.post('/api/workflows',auth,async(req,res)=>res.json(await engine.prepareActivation(req.body,req.walletSession)));
 app.get('/api/workflows/current',auth,(req,res)=>res.set('Cache-Control','no-store').json({workflow:engine.currentWorkflow(req.walletSession)}));
 app.get('/api/workflows/:id',auth,(req,res)=>res.json(engine.get(req.params.id,req.walletSession)));
 const awaitingOwner=req=>{const view=engine.get(req.params.id,req.walletSession);if(view.state!=='AWAITING_OWNER_APPROVAL'||view.initializationApproved)throw Error('Workflow is not awaiting Owner approval');return view;};
 app.get('/api/r52/status',(_req,res)=>res.json({enabled:Boolean(unified),version:'R5.2',broadcastEnabled:broadcastEnabled===true}));
 const unifiedRequired=(_req,res,next)=>unified&&approvalRelay?next():res.status(404).json({error:'R5.2 dual-channel authorization not configured'});
 const depositRequired=(_req,res,next)=>backupDeposit?next():res.status(404).json({error:'Owner backup deposit not configured'});
 const depositFail=(res,e)=>res.status(400).json({error:e.code||e.message,code:e.code||undefined,detail:String(e.message||e).slice(0,220)});
 app.post('/api/owner-backup/target',depositRequired,(req,res)=>{
  try{res.json(backupDeposit.target(req.body));}catch(e){depositFail(res,e);}
 });
 app.post('/api/owner-backup/deposit/session',depositRequired,(req,res)=>{
  try{res.json(backupDeposit.session(req.body));}catch(e){depositFail(res,e);}
 });
 // Deposit success → Windows auto-issues InitializeOnly (phone still must DeviceApproval; then auto-commit).
 // Supports importMode PRIVATE_KEY (auto backupPassword + DPAPI) and classic V3 keystore+password.
 app.post('/api/owner-backup/deposit/commit',depositRequired,async(req,res)=>{
  try{
   // Peel R5.37 correlation before device-signed onlyKeys(['deviceId','payload','signature']).
   const taskId=typeof req.body?.r537TaskId==='string'?req.body.r537TaskId:null;
   const depositBody=taskId?((({r537TaskId:_omit,...rest})=>rest)(req.body)):req.body;
   const out=backupDeposit.commit(depositBody);
   let autoInitializeOnly=null;
   if(postDepositInitializeOnly&&out?.deposited===true&&out.deviceId&&out.backupHash&&out.ownerAddress){
    try{autoInitializeOnly=await postDepositInitializeOnly.kick({deviceId:out.deviceId,backupHash:out.backupHash,ownerAddress:out.ownerAddress});}
    catch(e){autoInitializeOnly={status:'ISSUE_FAILED',error:e.message||String(e)};}
   }
   let r537=null;
   if(r537Migration&&taskId&&out?.deposited===true){
    try{
     r537=await r537Migration.onDepositCommitted(taskId,{
      ...out,
      // Only COMMITTED means InitializeOnly finished; AWAITING_PHONE stays at OWNER_ADDRESS_VERIFIED.
      initializeOnlyComplete:autoInitializeOnly?.status==='COMMITTED',
      autoInitializeOnly,
     });
     // syncVaultReady returns {task, OWNER_KEYVAULT_READY, vaultConfigured} — keep task fields at top level for PWA.
     if(r537?.status==='INITIALIZE_ONLY_COMPLETE'||r537?.status==='OWNER_ADDRESS_VERIFIED'){
      try{
       const sync=r537Migration.syncVaultReady(taskId);
       r537={
        ...(sync.task||r537),
        OWNER_KEYVAULT_READY:sync.OWNER_KEYVAULT_READY===true,
        vaultConfigured:sync.vaultConfigured===true,
       };
      }catch{/* vault may still be unconfigured */}
     }
    }catch(e){r537={error:e.code||e.message};}
   }
   res.json({...out,autoInitializeOnly,r537});
  }catch(e){depositFail(res,e);}
 });
 mountAccountKeyVaultRoutes(app,{accounts:accountVaults,auth,approvalRelay,deviceOwners,deviceRegistry,unboundDevices,now,origin,audit:sessionAudit,auditOwner,auditCode,v25Config});
 mountDeviceBindingRoutes(app,{auth,approvalRelay,deviceGate,deviceRegistry,deviceOwners,unboundDevices,deviceOwnerProvenance,strictProvenance,persist:persistDeviceOwners,auditFile:deviceBindingAuditFile,ownerVault,accountVaults,v25Config,now});
 const migrationRequired=(_req,res,next)=>migration&&approvalRelay?next():res.status(404).json({error:'Explicit migration not configured'});
 app.get('/api/owner-migration/readiness',auth,(req,res)=>{
  const status=ownerVault?.status?.();
  let vaultOwner=null;
  try{if(status?.owner)vaultOwner=hexAddress(status.owner);}catch{/* unknown identity must not match */}
  const bound=Object.values(deviceOwners??{}).some(owners=>Array.isArray(owners)&&owners.some(owner=>{try{return hexAddress(owner)===req.walletSession.owner;}catch{return false;}}));
  const readiness=custodyReadiness({owner:req.walletSession.owner,vaultOwner,
   configured:status?.configured===true,backupReady:ownerVault?.acquisitionStatus?.()?.supported===true,
   deviceBound:bound,enabled:Boolean(migration&&approvalRelay&&ownerVault)});
  res.set('Cache-Control','no-store').json(readiness);
 });
 // Turn-taking handoff for Deposit → auto InitializeOnly → phone approve → auto commit (DeviceApproval preserved).
 // R557-04: judge KeyVault for THIS session Owner (account vault first), not only the legacy global vault.
  const handoffStatusFor=async(owner,query={})=>{
   const auto=typeof postDepositInitializeOnly?.getActive==='function'?postDepositInitializeOnly.getActive():null;

  const globalStatus=ownerVault?.status?.();
  let globalOwner=null;
  try{if(globalStatus?.owner)globalOwner=hexAddress(globalStatus.owner);}catch{/* ignore */}
  const globalConfigured=globalStatus?.configured===true;
  const globalMatches=globalConfigured&&globalOwner===owner;

  let accountBundle=null;
  try{accountBundle=typeof accountVaults?.get==='function'?accountVaults.get(owner):null;}catch{accountBundle=null;}
  const accountStatus=accountBundle?.vault?.status?.()??null;
  const accountConfigured=accountStatus?.configured===true&&accountBundle?.legacy!==true;
  let accountOwnerOk=false;
  try{accountOwnerOk=accountConfigured&&hexAddress(accountStatus.owner)===owner;}catch{accountOwnerOk=false;}

  // Prefer independent account vault; legacy global only when it belongs to this session.
  let vaultScope=null;
  let activeVault=null;
  let configured=false;
  let vaultOwnerMatchesSession=false;
  let depositReadyClaim=false;
  let backupHash=null;
  if(accountOwnerOk){
   vaultScope='account';activeVault=accountBundle.vault;configured=true;vaultOwnerMatchesSession=true;
  }else if(globalMatches){
   vaultScope='legacy-global';activeVault=ownerVault;configured=true;vaultOwnerMatchesSession=true;
  }else if(accountBundle){
   vaultScope='account';
   const ka=accountBundle.vault?.acquisitionStatus?.();
   depositReadyClaim=ka?.supported===true;
   backupHash=ka?.sha256??null;
  }else if(globalConfigured&&!globalMatches){
   vaultScope=accountVaults?'account-required':'legacy-global-foreign';
  }else{
   vaultScope=null;
   const ka=ownerVault?.acquisitionStatus?.();
   depositReadyClaim=ka?.supported===true;
   backupHash=ka?.sha256??null;
  }

  const integrity=configured?probeOwnerKeyVaultIntegrity(activeVault,owner):{
   structuralOk:false,cryptographicVerified:false,vaultIntegrityVerified:false,reason:configured?'UNKNOWN':'NOT_CONFIGURED',
  };

  // R5.59.1 F03/F05: same snapshot as diagnostics (not a second bound-count path).
  const snap=buildDeviceTrustSnapshot({
   owner,
   deviceRegistry,
   deviceOwners,
   unboundDevices,
   deviceOwnerProvenance,
   strictProvenance,
    candidateDeviceId:typeof query.deviceId==='string'?query.deviceId:null,
   depositReadyClaim,
   vaultIntegrityVerified:integrity.vaultIntegrityVerified===true,
   vaultConfigured:configured,
  });
  const boundCount=snap.boundDeviceCount;
  // V3 acquisition supported ≠ Deposit device trust-ready when orphans/inconsistent.
  const depositReady=depositReadyClaim===true&&snap.DEPOSIT_DEVICE_READY===true
   &&snap.DEVICE_TRUST_STATUS!=='INCONSISTENT';

  const labels={
   WINDOWS_CONNECT:'现在轮到 Windows：连接 Owner（TronLink）',
   PHONE_DEPOSIT:'现在轮到手机：完成本账户 V3 ECDH Deposit（账户级 KeyVault，不是全局金库）',
   WINDOWS_INIT_ONLY:auto?.status==='ISSUING'?'Windows 正在自动发起 InitializeOnly…':'现在轮到 Windows：为本账户发起 InitializeOnly。',
   PHONE_APPROVE:'现在轮到手机：拉取并批准 InitializeOnly（DeviceApproval）',
   WINDOWS_COMMIT:auto?.status==='AWAITING_PHONE'?'手机已批准，等待 Windows 自动初始化 KeyVault。':'手机已批准。现在轮到 Windows：确认托管并初始化 KeyVault。',
   KEYVAULT_READY:integrity.vaultIntegrityVerified
    ?'本账户 KeyVault 已就绪（结构完整性已通过；密码学完整性须解锁/验签探针）'
    :'本账户 KeyVault 已配置（结构完整性未通过）',
   DEVICE_BINDING_REQUIRED:'此账户尚未绑定批准设备：需要已配对设备的持有人批准绑定（设备绑定 ≠ 钱包账户绑定）',
   DEVICE_TRUST_INCONSISTENT:'设备信任状态不一致（孤立绑定或跨模块矛盾）：须解绑/重新配对后继续，不会自动修补',
   KEYVAULT_OTHER_OWNER:'全局 Owner KeyVault 属于其他账户，且本账户独立 KeyVault 不可用',
   ACCOUNT_KEYVAULT_REQUIRED:'全局金库属于其他账户；须完成本账户独立 KeyVault（存入 + InitializeOnly）后继续',
  };
  // Binding outranks vault progress — DeviceApproval requires a *valid* paired+bound device.
  let turn='WINDOWS_CONNECT';
  let deviceApprovalStatus=null;
  if(snap.DEVICE_TRUST_STATUS==='INCONSISTENT'||(snap.classification?.orphanBoundCount||0)>0){
   turn='DEVICE_TRUST_INCONSISTENT';
  }else if(!boundCount)turn='DEVICE_BINDING_REQUIRED';
  else if(configured&&vaultOwnerMatchesSession)turn='KEYVAULT_READY';
  else if(vaultScope==='account-required'||(vaultScope==='account'&&!configured)){
   if(!depositReady)turn=accountVaults?'ACCOUNT_KEYVAULT_REQUIRED':'PHONE_DEPOSIT';
   else if(auto?.status==='AWAITING_PHONE')turn='PHONE_APPROVE';
   else if(auto?.status==='COMMITTED')turn='KEYVAULT_READY';
   else if(auto?.status==='ISSUING'||auto?.status==='ISSUE_FAILED')turn='WINDOWS_INIT_ONLY';
   else turn=accountVaults?'ACCOUNT_KEYVAULT_REQUIRED':'WINDOWS_INIT_ONLY';
  }else if(vaultScope==='legacy-global-foreign')turn='KEYVAULT_OTHER_OWNER';
  else if(!depositReady)turn='PHONE_DEPOSIT';
  else if(auto?.status==='AWAITING_PHONE')turn='PHONE_APPROVE';
  else if(auto?.status==='COMMITTED')turn='KEYVAULT_READY';
  else if(auto?.status==='ISSUING'||auto?.status==='ISSUE_FAILED')turn='WINDOWS_INIT_ONLY';
  else turn='WINDOWS_INIT_ONLY';

   const deviceRequestId=(typeof query.deviceRequestId==='string'?query.deviceRequestId.trim():'')||auto?.deviceRequestId||'';
  if(boundCount&&!configured&&depositReady&&deviceRequestId&&approvalRelay&&turn!=='DEVICE_TRUST_INCONSISTENT'){
   try{
    const row=await approvalRelay.read(deviceRequestId);
    deviceApprovalStatus=row?.status??null;
    if(row?.status==='pending')turn='PHONE_APPROVE';
    else if(row?.status==='approved'&&!configured)turn='WINDOWS_COMMIT';
    }catch{/* keep computed turn */}
   }
   return {
    turn,
   turnLabel:labels[turn]||turn,
   vaultConfigured:configured,
   vaultOwnerMatchesSession,
   vaultScope,
   vaultIntegrityVerified:integrity.vaultIntegrityVerified===true,
   vaultCryptographicIntegrityVerified:false,
   vaultIntegrity:integrity,
   depositReady,
   depositReadyClaim,
   DEPOSIT_DEVICE_READY:snap.DEPOSIT_DEVICE_READY===true,
   backupHash,
   suggestedDeviceId:snap.suggestedDeviceId??(boundCount?auto?.deviceId??null:null),
   boundDeviceCount:boundCount,
   boundDeviceCountLedger:snap.boundDeviceCountLedger,
   pairedDeviceCount:snap.pairedDeviceCount,
   deviceBindingStatus:snap.deviceBindingStatus,
   DEVICE_TRUST_STATUS:snap.DEVICE_TRUST_STATUS,
   DEVICE_TRUST_VERIFIED:false,
   ACCOUNT_BINDING_STATUS:snap.ACCOUNT_BINDING_STATUS,
   classification:snap.classification,
   deviceTrust:{
    DEVICE_TRUST_STATUS:snap.DEVICE_TRUST_STATUS,
    ACCOUNT_BINDING_STATUS:snap.ACCOUNT_BINDING_STATUS,
    DEVICE_TRUST_VERIFIED:false,
    DEPOSIT_DEVICE_READY:snap.DEPOSIT_DEVICE_READY===true,
    contradictions:snap.deviceTrust.contradictions,
    orphanBound:snap.deviceTrust.orphanBound===true,
    SERVER_ENFORCEMENT:true,
    // Rebuild summary from forced fields — never advertise VERIFIED=true while API keeps false
    summaryZh:[
     `ACCOUNT_BINDING_STATUS=${snap.ACCOUNT_BINDING_STATUS}`,
     `DEVICE_TRUST_STATUS=${snap.DEVICE_TRUST_STATUS}`,
     'DEVICE_TRUST_VERIFIED=false',
     `DEPOSIT_READY=${depositReady}`,
     `DEPOSIT_DEVICE_READY=${snap.DEPOSIT_DEVICE_READY===true}`,
     (snap.deviceTrust.contradictions||[]).length
      ?`矛盾=${(snap.deviceTrust.contradictions||[]).map((c)=>c.code).join(',')}`
      :(snap.DEVICE_TRUST_STATUS==='TRUST_VERIFIED'
       ?'STATUS=TRUST_VERIFIED≠正式旗标（须独立验收才可将 VERIFIED 置 true）'
       :'无跨模块矛盾'),
    ].join(' · '),
    PRODUCTION_E2E_SUCCESS:false,
   },
   deviceApprovalRequired:true,
   deviceApprovalStatus,
   deviceRequestId:deviceRequestId||null,
   autoInitializeOnly:auto,
   /** Pairing on relay ≠ approved binding to this session Owner. */
   serverPairedButNotBoundToSession:snap.serverPairedButNotBoundToSession,
   /** R557-08: true when createUnifiedAuthorization was wired with resolveVault (account isolation). */
    unifiedUsesAccountVault:unified?.usesAccountVaultResolver===true,
    PRODUCTION_E2E_SUCCESS:false,
   };
  };
  app.get('/api/owner-migration/handoff-status',auth,async(req,res)=>res.json(await handoffStatusFor(req.walletSession.owner,req.query??{})));
  // Login-free: anyone can query any Owner, so expose only the lane source fields — no device IDs, backup hashes or request IDs.
  app.get('/api/lanes',async(req,res)=>{
   if(Object.keys(req.query??{}).some(key=>key!=='owner'))return res.status(400).json({error:'Unexpected request field'});
   let owner;
   try{owner=hexAddress(req.query.owner);}catch{return res.status(400).json({error:'Invalid owner address'});}
   const status=await handoffStatusFor(owner);
   res.set('Cache-Control','no-store').json({
    owner:base58FromHex41(owner),
    turn:status.turn,
    boundDeviceCount:status.boundDeviceCount,
    DEVICE_TRUST_STATUS:status.DEVICE_TRUST_STATUS,
    vaultConfigured:status.vaultConfigured,
    depositReady:status.depositReady,
   });
  });
  // R5.36 #2: standalone InitializeOnly — Owner session + deviceId + DROP backup; no prepareActivation / awaitingOwner.
 app.post('/api/owner-migration/options',auth,migrationRequired,async(req,res)=>{
  onlyKeys(req.body,['deviceId','backupHash']);
  // R5.59.1 F04/F08 + A04: server trust gate — binding alone is not enough; orphans blocked.
  const {snapshot:snap,gate}=evaluateBoundDeviceGate({
   owner:req.walletSession.owner,deviceId:req.body.deviceId,deviceRegistry,deviceOwners,unboundDevices,deviceOwnerProvenance,strictProvenance,
  });
  if(!gate.ok)return res.status(gate.status).json(deviceTrustGateFailureBody(gate,snap));
  const live=ownerVault.acquisitionStatus?.();if(!live?.supported)throw Error(live?.detail||'Authorized local V3 backup is not ready');
  const backupHash=req.body.backupHash??live.sha256;if(backupHash!==live.sha256)throw Error('backupHash does not match the configured Windows authorized backup');
  const out=await migration.issue(null,{backupHash},req.walletSession);
  try{const r=await approvalRelay.request({deviceId:req.body.deviceId,plan:out.plan,planHash:out.planHash,nonce:out.migration.nonce,expiresAt:out.migration.expiresAt});res.json({...out,deviceRequestId:r.id,DEVICE_TRUST_STATUS:snap.DEVICE_TRUST_STATUS});}
  catch{migration.cancel(out.migration.id,req.walletSession);throw Error('Migration device request failed');}
 });
 // Deprecated for first-time vault: kept for callers that already prepared a full permission workflow.
 app.post('/api/workflows/:id/migration/options',auth,migrationRequired,async(req,res)=>{
  onlyKeys(req.body,['deviceId','backupHash']);const view=awaitingOwner(req);
  const {snapshot,gate}=evaluateBoundDeviceGate({
   owner:view.plan.walletAddress,deviceId:req.body.deviceId,deviceRegistry,deviceOwners,unboundDevices,deviceOwnerProvenance,strictProvenance,
  });
  if(!gate.ok)return res.status(gate.status).json(deviceTrustGateFailureBody(gate,snapshot));
  // R5.33-A: backupHash must match Windows dual-file deposit; browser never uploads the keystore or password.
  const live=ownerVault.acquisitionStatus?.();if(!live?.supported)throw Error(live?.detail||'Authorized local V3 backup is not ready');
  const backupHash=req.body.backupHash??live.sha256;if(backupHash!==live.sha256)throw Error('backupHash does not match the configured Windows authorized backup');
  const out=await migration.issue(view.id,{backupHash},req.walletSession);
  try{const r=await approvalRelay.request({deviceId:req.body.deviceId,plan:out.plan,planHash:out.planHash,nonce:out.migration.nonce,expiresAt:out.migration.expiresAt});res.json({...out,deviceRequestId:r.id,DEVICE_TRUST_STATUS:snapshot.DEVICE_TRUST_STATUS});}
  catch{migration.cancel(out.migration.id,req.walletSession);throw Error('Migration device request failed');}
 });
 app.post('/api/owner-migration/:id/register',auth,migrationRequired,(_req,res)=>res.status(404).json({error:'Passkey registration deprecated under R5.35 InitializeOnly',code:'PASSKEY_DEPRECATED'}));
 app.post('/api/owner-migration/:id/commit',auth,migrationRequired,async(req,res)=>{
  onlyKeys(req.body,['consent','deviceRequestId','response']);
  if(req.body.response!==undefined)return res.status(400).json({error:'Passkey response not accepted under R5.35; DeviceApproval + DROP password seal only',code:'PASSKEY_DEPRECATED'});
  const r=await approvalRelay.read(req.body.deviceRequestId);
  if(r.status!=='approved'||!r.approval)throw Error('Separately approve the migration on the paired device first');
  res.json(await migration.commit(req.params.id,{consent:req.body.consent,deviceApproval:r.approval},req.walletSession));
 });
 app.get('/api/owner-migration/:id',auth,migrationRequired,(req,res)=>res.json(migration.get(req.params.id,req.walletSession)));
 app.get('/api/owner-migration/:id/device/:requestId',auth,migrationRequired,async(req,res)=>{const c=migration.get(req.params.id,req.walletSession),r=await approvalRelay.read(req.params.requestId);if(r.workflowId!==c.id||r.planHash!==c.planHash||r.nonce!==c.nonce)throw Error('Migration device context mismatch');res.json({approved:r.status==='approved'&&r.expiresAt>now()});});
 app.delete('/api/owner-migration/:id',auth,migrationRequired,(req,res)=>{onlyKeys(req.body,[]);const r=migration.cancel(req.params.id,req.walletSession);res.json({id:r.id,status:r.status});});
 app.post('/api/workflows/:id/unified/options',auth,unifiedRequired,async(req,res)=>{
  onlyKeys(req.body,['deviceId']);const view=awaitingOwner(req);
  const {snapshot,gate}=evaluateBoundDeviceGate({
   owner:view.plan.walletAddress,deviceId:req.body.deviceId,deviceRegistry,deviceOwners,unboundDevices,deviceOwnerProvenance,strictProvenance,
  });
  if(!gate.ok)return res.status(gate.status).json(deviceTrustGateFailureBody(gate,snapshot));
  const out=await unified.options(view.id,req.walletSession);const c=out.context;
  const r=await approvalRelay.request({deviceId:req.body.deviceId,plan:view.plan,planHash:view.planHash,nonce:c.nonce,expiresAt:c.expiresAt});
  res.json({...out,deviceRequestId:r.id,DEVICE_TRUST_STATUS:snapshot.DEVICE_TRUST_STATUS});
 });
 app.get('/api/unified/:id',auth,unifiedRequired,(req,res)=>res.json(unified.sync(req.params.id,req.walletSession)));
 app.get('/api/unified/:id/device/:requestId',auth,unifiedRequired,async(req,res)=>{const c=unified.get(req.params.id,req.walletSession),r=await approvalRelay.read(req.params.requestId);if(r.workflowId!==c.workflowId||r.planHash!==c.planHash||r.nonce!==c.nonce)throw Error('Device request context mismatch');res.json({approved:r.status==='approved'&&r.expiresAt>now(),expiresAt:r.expiresAt});});
 app.post('/api/unified/:id/passkey/register',auth,unifiedRequired,(_req,res)=>res.status(404).json({error:'Passkey registration deprecated under R5.35',code:'PASSKEY_DEPRECATED'}));
 app.post('/api/unified/:id/authorize',auth,unifiedRequired,async(req,res)=>{onlyKeys(req.body,['unlockToken','response','deviceRequestId','approvedActions','planHash','keyImport']);if(req.body.keyImport!==undefined)onlyKeys(req.body.keyImport,['consentToServerCustody']);const r=await approvalRelay.read(req.body.deviceRequestId);if(r.status!=='approved'||!r.approval)throw Error('Paired phone has not approved the complete plan');res.json(await unified.authorize(req.params.id,{unlockToken:req.body.unlockToken,response:req.body.response,deviceApproval:r.approval,approvedActions:req.body.approvedActions,planHash:req.body.planHash,keyImport:req.body.keyImport},req.walletSession));});
 app.post('/api/unified/:id/broadcast',auth,unifiedRequired,async(req,res)=>{onlyKeys(req.body,['planHash','transactionId','approveBroadcast']);if(broadcastEnabled!==true)return res.status(403).json({error:'Broadcast disabled'});if(req.body.approveBroadcast!==true)throw Error('Explicit broadcast confirmation required');res.json(await unified.broadcast(req.params.id,req.body,req.walletSession));});
 app.post('/api/unified/:id/revoke',auth,unifiedRequired,(req,res)=>{onlyKeys(req.body,[]);res.json(unified.revoke(req.params.id,req.walletSession));});
 app.post('/api/unified/:id/continue',auth,unifiedRequired,async(req,res)=>{onlyKeys(req.body,['approveContinuation']);if(!broadcastEnabled||req.body.approveContinuation!==true)return res.status(403).json({error:'Explicit continuation and runtime broadcast approval required'});res.json(await unified.continue(req.params.id,req.walletSession));});
 // Fetch-stream SSE uses an Authorization header; bearer tokens never appear in URLs or access logs.
 app.get('/api/unified/:id/events',auth,unifiedRequired,(req,res)=>{res.set({'content-type':'text/event-stream','cache-control':'no-store','x-accel-buffering':'no'});let busy=false;const send=async()=>{if(busy)return;busy=true;try{if(await services.ownerFingerprint(req.walletSession.owner)!==req.walletSession.ownerFingerprint||req.walletSession.expiresAt<=now()||req.walletSession.revokedAt)throw Error('Session revoked');res.write('data: '+JSON.stringify(unified.sync(req.params.id,req.walletSession))+'\n\n');}catch{res.end();}finally{busy=false;}};void send();const timer=setInterval(()=>void send(),2000);timer.unref();res.on('close',()=>clearInterval(timer));});
 app.use('/api/workflows/:id/owner-vault',(_req,res,next)=>unified?res.status(409).json({error:'Use R5.2 dual-channel unified authorization'}):next());
 app.use('/api/workflows/:id/activate',(_req,res,next)=>unified?res.status(409).json({error:'Use the separately approved R5.2 broadcast endpoint'}):next());
 app.post('/api/owner-key-vault/revoke/options',auth,keyVaultRequired,async(req,res)=>{onlyKeys(req.body,[]);res.json(await ownerVault.revokeOptions(req.walletSession.owner));});
 app.post('/api/owner-key-vault/revoke',auth,keyVaultRequired,async(req,res)=>{onlyKeys(req.body,['unlockToken','response','confirm']);if(req.body.confirm!==true)throw Error('Explicit revocation confirmation required');res.json(await ownerVault.revoke(req.walletSession.owner,req.body.unlockToken??req.body.response));});
 app.post('/api/workflows/:id/owner-vault/options',auth,vaultRequired,async(req,res)=>{onlyKeys(req.body,[]);const view=awaitingOwner(req);res.json({authMode:'PASSWORD_V1',unlockRequired:true,planHash:view.planHash,permissionTxId:view.plan.prepared.permissionTransaction?.txID||null});});
 app.post('/api/workflows/:id/owner-vault/authorize',auth,vaultRequired,async(req,res)=>{onlyKeys(req.body,['unlockToken']);const view=awaitingOwner(req);res.json(await ownerVault.authorizeWithUnlock(req.body.unlockToken,view.id,view.plan));});
 app.post('/api/workflows/:id/activate',auth,async(req,res)=>{onlyKeys(req.body,['approval','signedOwnerTransaction','deviceApproval','dryRun']);if(req.body.dryRun===false&&broadcastEnabled!==true)return res.status(403).json({error:'Broadcast disabled'});res.json(await engine.activateIndependentSigner(req.params.id,req.body,req.walletSession));});
 app.post('/api/workflows/:id/execute',auth,async(req,res)=>{onlyKeys(req.body,unified?['transfer','dryRun','policyHash']:['transfer','dryRun']);if(unified){const c=unified.sync(req.params.id,req.walletSession);if(c.status!=='AUTOMATION_ACTIVE'||req.body.policyHash!==c.policyHash)throw Error('Active UAC and exact policyHash required');}if(req.body.dryRun===false&&broadcastEnabled!==true)return res.status(403).json({error:'Broadcast disabled'});res.json(await engine.execute(req.params.id,req.body.transfer,req.walletSession,{dryRun:req.body.dryRun!==false}));});
 app.post('/api/workflows/:id/reconcile',auth,async(req,res)=>{onlyKeys(req.body,['operationId']);res.json(await engine.reconcile(req.params.id,req.body.operationId,req.walletSession));});
 app.post('/api/workflows/:id/retire',auth,(req,res)=>{onlyKeys(req.body,[]);res.json(engine.retire(req.params.id,req.walletSession));});
 for(const [route,file] of Object.entries({'wallet-discovery.mjs':'discovery.mjs','wallet-inspect.mjs':'inspect.mjs','catalog.mjs':'catalog.mjs'})){
  app.get('/workflow/'+route,(_req,res)=>res.sendFile(fileURLToPath(new URL('../../sync-node-nile-orchestrator/src/wallet/'+file,import.meta.url))));
 }
 app.get('/workflow/shared/:name',(req,res)=>{
  if(!['deposit-client.js','v3-file.js','keystore-v3.js','canonical.js','device-p256.js','password-deposit.js','relay-clock.js'].includes(req.params.name))return res.sendStatus(404);
  res.sendFile(req.params.name,{root:fileURLToPath(new URL('../web/pwa/',import.meta.url)),dotfiles:'deny'});
 });
 // Phone WC Nile page (wc-nile.html) must share this origin with /api/walletconnect/active.
 mountLabApi(app);
 mountPwaStatic(app);
 app.use('/workflow/universal-wallet',express.static(fileURLToPath(new URL('../../syncnode-universal-wallet/',import.meta.url)),{index:false,dotfiles:'deny'}));
 app.get('/workflow/universal-wallet.html',(_req,res)=>res.redirect('/workflow/universal-wallet/apps/web/dashboard.html'));
 app.use('/workflow',express.static(fileURLToPath(new URL('../web/v25/',import.meta.url)),{index:'index.html',dotfiles:'deny'}));
 app.get('/',(_req,res)=>res.redirect('/workflow/'));
 app.get('/favicon.ico',(_req,res)=>res.status(204).end());
 app.use((err,_req,res,_next)=>res.status(err.status===413?413:400).json({error:err.status===413?'Request too large':'Workflow request rejected',detail:err.status||_req.path.includes('/migration/')||_req.path.startsWith('/api/owner-migration/')?undefined:String(err.message).slice(0,220)}));
 return app;
}





