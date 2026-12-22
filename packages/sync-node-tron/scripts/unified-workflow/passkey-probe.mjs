import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {base58FromHex41} from '../local-wallet-keyfile.mjs';
import {hexAddress} from './policy.mjs';

const require=createRequire(import.meta.url);
const simpleWebAuthn=require('@simplewebauthn/server');
const {decodeCredentialPublicKey,cose}=require('@simplewebauthn/server/helpers');
const reject=(code,message)=>Object.assign(Error(message),{code});
const b64url=bytes=>Buffer.from(bytes).toString('base64url');
const HEX64=/^[0-9a-f]{64}$/;
const ENV_FLAGS=['secureContext','publicKeyCredential','platformAuthenticator','conditionalMediation','tronInjected','tronLinkInjected','tronWebInjected'];
const CEREMONY_STAGES=new Set(['api-missing','ceremony-cancelled','ceremony-timeout','ceremony-unavailable','server-rejected']);
const CEREMONY_NAMES=new Set(['NotAllowedError','AbortError','TimeoutError','NotSupportedError','InvalidStateError','SecurityError','TypeError','UnknownError']);
const MAX_CEREMONY_ATTEMPTS=8;

/** Best-effort browser class from the User-Agent. A Passkey provider is chosen by the system, not by this label. */
export function classifyBrowser(userAgent){
 const ua=typeof userAgent==='string'?userAgent:'';
 const labeledInApp=/ChatGPT|Instagram|FBAN|FBAV|Line\/|MicroMessenger|TikTok|Musical\.ly|Snapchat/i.test(ua);
 const ios=/iPhone|iPad|iPod/.test(ua);
 const android=/Android/.test(ua);
 let browserKind='other';
 if(ios){
  if(/CriOS\//.test(ua))browserKind='ios-chrome';
  else if(/FxiOS\//.test(ua))browserKind='ios-firefox';
  else if(/EdgiOS\//.test(ua))browserKind='ios-edge';
  else if(labeledInApp||!/Safari\//.test(ua))browserKind='ios-webview';
  else browserKind='ios-safari';
 }else if(android){
  if(labeledInApp||/\bwv\b/.test(ua))browserKind='android-webview';
  else if(/Chrome\//.test(ua))browserKind='android-chrome';
  else browserKind='android-browser';
 }else if(/Edg\//.test(ua))browserKind='desktop-edge';
 else if(/Chrome\//.test(ua))browserKind='desktop-chrome';
 else if(/Firefox\//.test(ua))browserKind='desktop-firefox';
 else if(/Safari\//.test(ua))browserKind='desktop-safari';
 return {browserKind,inAppBrowser:browserKind.endsWith('webview')||labeledInApp};
}

function environmentOf(input){
 if(!input||typeof input!=='object'||Array.isArray(input))throw reject('PROBE_BAD_INPUT','environment object required');
 const out={userAgent:typeof input.userAgent==='string'?input.userAgent.slice(0,300):null};
 for(const key of ENV_FLAGS)out[key]=typeof input[key]==='boolean'?input[key]:null;
 const caps=input.clientCapabilities;out.clientCapabilities=null;
 if(caps&&typeof caps==='object'&&!Array.isArray(caps)){
  out.clientCapabilities={};
  for(const [k,v] of Object.entries(caps).slice(0,40))if(/^[A-Za-z0-9:_.-]{1,60}$/.test(k)&&typeof v==='boolean')out.clientCapabilities[k]=v;
 }
 return out;
}
function prfDigestOf(input){
 if(!input||typeof input!=='object')throw reject('PROBE_BAD_INPUT','prf report required');
 const length=input.length;
 if(!Number.isInteger(length)||length<0||length>64)throw reject('PROBE_BAD_INPUT','prf length must be an integer 0..64');
 if(length===0)return {length:0,digest:null};
 if(typeof input.digest!=='string'||!HEX64.test(input.digest))throw reject('PROBE_BAD_INPUT','prf digest must be SHA-256 hex');
 return {length,digest:input.digest};
}
function algorithmOf(publicKey){
 try{const key=decodeCredentialPublicKey(publicKey);return {alg:key.get(cose.COSEKEYS.alg)??null,crv:key.get(cose.COSEKEYS.crv)??null};}catch{return {alg:null,crv:null};}
}

/**
 * Real-device WebAuthn/PRF compatibility probe for the Owner KeyVault origin. Everything is verified server-side; the
 * browser never self-reports success. PRF output never leaves the phone: only its length and SHA-256 are sent, which is
 * enough to show the same credential returns the same 32-byte PRF on separate assertions (what the vault relies on).
 * State is memory-only; this probe never touches the Owner KeyVault, P or the workflow ledger.
 */
export function createPasskeyProbe({rpId,origin,now=Date.now,ttlMs=900000,maxRuns=50,webauthn=simpleWebAuthn,verifyMessage=null,expectedOwner=null}){
 const host=new URL(origin).hostname;
 if(host!==rpId&&!host.endsWith('.'+rpId))throw Error('Probe rpId does not serve this origin');
 const owner=expectedOwner?hexAddress(expectedOwner):null;
 const runs=new Map();
 const walletMessage=id=>`SyncNode V2.5 Passkey Probe\nOrigin: ${origin}\nRun: ${id}`;
 const prune=()=>{for(const [id,r] of runs)if(r.expiresAt<=now())runs.delete(id);};
 const runOf=id=>{prune();const r=typeof id==='string'?runs.get(id):null;if(!r)throw reject('PROBE_RUN_UNKNOWN','Probe run unknown or expired; start again');return r;};
 // Public fingerprint of the PRF eval input, so the report shows every PRF came from the same input without the salt.
 const inputIdOf=salt=>createHash('sha256').update('SyncNode V2.5 probe PRF input\n'+salt).digest('hex').slice(0,16);
 const registrationOptions=async r=>{
  const options=await webauthn.generateRegistrationOptions({rpName:'SyncNode V2.5 Probe',rpID:rpId,userName:`probe-only-${r.id.slice(0,8)}`,userDisplayName:'SyncNode 探测专用（非正式 Vault，可删除）',
   userID:new Uint8Array(randomBytes(16)),challenge:randomBytes(32),attestationType:'none',
   authenticatorSelection:{residentKey:'preferred',userVerification:'required'},supportedAlgorithmIDs:[-7,-257],extensions:{prf:{eval:{first:r.salt}}}});
  r.challenge={stage:'REGISTER',value:options.challenge};
  return options;
 };
 const assertionOptions=async r=>{
  const options=await webauthn.generateAuthenticationOptions({rpID:rpId,challenge:randomBytes(32),userVerification:'required',
   allowCredentials:[{id:r.credential.id,transports:r.credential.transports}]});
  r.challenge={stage:'ASSERT',value:options.challenge,salt:r.salt};
  return {...options,extensions:{prf:{eval:{first:r.salt}}}};
 };
 // PRF values and their digests stay in memory for this run only; reports carry lengths and comparison results.
 function report(r){
  const reg=r.registration,credentialId=r.credential?.id??null;
  const verified=r.assertions.filter(a=>a.verified),withPrf=verified.filter(a=>a.prf.length>0);
  const digests=withPrf.map(a=>a.prf.digest);
  const twoWithPrf=withPrf.length>=2;
  const conclusion={
   webauthnRegistration:reg?.verified===true,
   userVerification:reg?.userVerified===true&&verified.length>0&&verified.every(a=>a.userVerified),
   es256:reg?.alg===-7,
   prfEnabled:reg?.prfEnabled===true,
   prfSameCredentialAndInput:twoWithPrf&&withPrf.every(a=>a.credentialId===credentialId&&a.inputId===withPrf[0].inputId),
   prf32Stable:twoWithPrf&&withPrf.every(a=>a.prf.length===32)&&digests.every(d=>d===digests[0]),
   originAndRpId:reg?.verified===true&&reg.origin===origin&&reg.rpId===rpId&&verified.every(a=>a.origin===origin&&a.rpId===rpId),
   walletSignature:r.wallet?r.wallet.verified:null,
   walletIsA:r.wallet&&owner?r.wallet.isA===true:null,
  };
  const passkeyPrfReady=['webauthnRegistration','userVerification','es256','prfEnabled','prfSameCredentialAndInput','prf32Stable','originAndRpId'].every(k=>conclusion[k]===true);
  const walletReady=conclusion.walletSignature===true&&conclusion.walletIsA===true;
   return {
   mode:'REAL_DEVICE_PROBE',credentialPurpose:'PROBE_ONLY: not an Owner KeyVault credential; the KeyVault only accepts the passkey registered inside its own migration',
   runId:r.id,origin,rpId,expectedOwner:owner?base58FromHex41(owner):null,startedAt:r.createdAt,environment:r.environment,browser:r.browser,ceremony:r.ceremony,
   registration:reg,
   assertions:r.assertions.map(({verified,userVerified,credentialId,origin:o,rpId:p,inputId,prf,counter,at})=>({verified,userVerified,credentialId,origin:o,rpId:p,prfInputId:inputId,prfLength:prf.length,counter,at})),
   prf:{inputId:inputIdOf(r.salt),assertionsWithPrf:withPrf.length,stableAcrossAssertions:twoWithPrf?digests.every(d=>d===digests[0]):null,
    matchesCreateResult:r.prfAtCreateDigest&&digests.length?digests[0]===r.prfAtCreateDigest:null},
   wallet:r.wallet,conclusion,verdict:{passkeyPrfReady,walletReady,singlePageReady:passkeyPrfReady&&walletReady},
   note:'Probe credential only. This does not unlock the Owner KeyVault, migrate P or sign anything on chain. PRF values and digests are not included.',
  };
 }
 return {
  async start(environment){
   prune();if(runs.size>=maxRuns)throw reject('PROBE_BUSY','Too many probe runs in progress');
   const id=randomUUID(),salt=b64url(randomBytes(32));
   const environmentRecord=environmentOf(environment);
   const r={id,createdAt:now(),expiresAt:now()+ttlMs,environment:environmentRecord,browser:classifyBrowser(environmentRecord.userAgent),salt,credential:null,challenge:null,registration:null,assertions:[],wallet:null,ceremony:[]};
   runs.set(id,r);
   return {id,options:await registrationOptions(r),walletMessage:walletMessage(id)};
  },
  /**
   * The system Passkey provider (Apple, Google, or another) failed before a credential existed.
   * Record the stage and mint one new registration challenge. The previous challenge cannot be reused.
   */
  async ceremony(id,{stage,name}){
   const r=runOf(id);
   if(r.credential)throw reject('PROBE_STAGE','Registration already verified for this run');
   if(!CEREMONY_STAGES.has(stage)||!CEREMONY_NAMES.has(name))throw reject('PROBE_BAD_INPUT','ceremony stage and error name must be from the probe list');
   if(r.ceremony.length>=MAX_CEREMONY_ATTEMPTS)throw reject('PROBE_STAGE','Too many ceremony retries; start a new run');
   const priorError=r.registration?.verified===false?String(r.registration.error||'').slice(0,160):null;
   r.ceremony.push({stage,name,at:now(),...(stage==='server-rejected'&&priorError?{serverError:priorError}:{})});
   r.registration=null;
   return {report:report(r),options:await registrationOptions(r)};
  },
  async register(id,{response,prfAtCreate}){
   const r=runOf(id);
   if(r.challenge?.stage!=='REGISTER')throw reject('PROBE_STAGE','Registration already done for this run');
   const expectedChallenge=r.challenge.value;r.challenge=null;
   let v=null,error=null;
   try{v=await webauthn.verifyRegistrationResponse({response,expectedChallenge,expectedOrigin:origin,expectedRPID:rpId,requireUserVerification:false});}catch(e){error=String(e?.message||e).slice(0,160);}
   const info=v?.verified===true?v.registrationInfo:null;
   if(!info){r.registration={verified:false,error};return {report:report(r)};}
   const publicKey=new Uint8Array(info.credential.publicKey),{alg,crv}=algorithmOf(publicKey);
   const transports=Array.isArray(response?.response?.transports)?response.response.transports.filter(t=>typeof t==='string'&&/^[a-z-]{1,20}$/.test(t)).slice(0,8):[];
   r.credential={id:info.credential.id,publicKey,counter:Number(info.credential.counter)||0,transports};
   const atCreate=prfAtCreate===undefined?null:prfDigestOf(prfAtCreate);r.prfAtCreateDigest=atCreate?.digest??null;
   r.registration={verified:true,credentialId:info.credential.id,origin:info.origin??null,rpId:info.rpID??null,userVerified:info.userVerified===true,alg,crv,fmt:info.fmt??null,aaguid:info.aaguid??null,
    credentialDeviceType:info.credentialDeviceType??null,credentialBackedUp:info.credentialBackedUp===true,transports,authenticatorAttachment:typeof response?.authenticatorAttachment==='string'?response.authenticatorAttachment.slice(0,20):null,
    prfEnabled:response?.clientExtensionResults?.prf?.enabled===true,prfAtCreate:atCreate?{length:atCreate.length}:null};
   return {report:report(r),options:await assertionOptions(r)};
  },
  async assert(id,{response,prf}){
   const r=runOf(id);
   if(r.challenge?.stage!=='ASSERT'||!r.credential)throw reject('PROBE_STAGE','Register the probe passkey first');
   if(r.assertions.length>=5)throw reject('PROBE_STAGE','At most five assertions per run');
   const prfReport=prfDigestOf(prf);
   if(response?.clientExtensionResults?.prf?.results)throw reject('PROBE_BAD_INPUT','Send only the PRF length and digest, never the PRF output');
   const {value:expectedChallenge,salt}=r.challenge;r.challenge=null;
   let result=null;
   try{result=await webauthn.verifyAuthenticationResponse({response,expectedChallenge,expectedOrigin:origin,expectedRPID:rpId,requireUserVerification:false,
    credential:{id:r.credential.id,publicKey:r.credential.publicKey,counter:r.credential.counter,transports:r.credential.transports}});}catch{result=null;}
   const verified=result?.verified===true&&response?.id===r.credential.id,info=verified?result.authenticationInfo:null;
   if(verified)r.credential.counter=info.newCounter;
   r.assertions.push({verified,userVerified:info?.userVerified===true,credentialId:verified?info.credentialID:null,origin:info?.origin??null,rpId:info?.rpID??null,
    inputId:inputIdOf(salt),prf:prfReport,counter:info?.newCounter??null,at:now()});
   return {report:report(r),options:await assertionOptions(r)};
  },
  async wallet(id,{signature}){
   const r=runOf(id);
   if(typeof verifyMessage!=='function')throw reject('PROBE_STAGE','Wallet signature check not configured');
   if(typeof signature!=='string'||!/^(0x)?[0-9a-fA-F]{130}$/.test(signature))throw reject('PROBE_BAD_INPUT','signature must be a 65-byte hex string');
   let address=null;
   try{address=hexAddress(await verifyMessage(walletMessage(id),signature));}catch{address=null;}
   r.wallet={verified:Boolean(address),address:address?base58FromHex41(address):null,isA:owner&&address?address===owner:null};
   return {report:report(r)};
  },
  report:id=>report(runOf(id)),
 };
}
