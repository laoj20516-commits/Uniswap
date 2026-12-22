import {createHash,randomUUID} from 'node:crypto';
import {addressBytes} from '../local-wallet-keyfile.mjs';

export const NILE_CHAIN_ID=3448148188;
export const NILE_USDT='41eca9bc828a3005b9a3b909f2cc5c2a54794de05f';
export const STATES=Object.freeze(['UNINITIALIZED','WALLET_CONNECTED','SIGNER_CONFIGURED','PERMISSION_PREPARED','AWAITING_OWNER_APPROVAL','PERMISSION_BROADCASTED','PERMISSION_VERIFIED','SIGNER_VERIFIED','STANDING_ACTIVE','EXECUTING','COMPLETED','FAILED']);
export function canonical(value) {
 const seen=new Set();
 function visit(v){
  if(typeof v==='string'&&!v.isWellFormed())throw Error('Invalid Unicode string');
  if(v===null||typeof v==='string'||typeof v==='boolean')return v;
  if(typeof v==='number'){if(!Number.isSafeInteger(v)||Object.is(v,-0))throw Error('Noncanonical number');return v;}
  if(typeof v!=='object'||seen.has(v))throw Error('Noncanonical or cyclic value');
  if(Object.getOwnPropertySymbols(v).length)throw Error('Symbol properties are not JSON');
  const descriptors=Object.getOwnPropertyDescriptors(v);
  for(const [k,d]of Object.entries(descriptors)){if(Array.isArray(v)&&k==='length')continue;if(!d.enumerable||d.get||d.set)throw Error('Only enumerable JSON data properties allowed');}
  seen.add(v);let out;
  if(Array.isArray(v)){if(Object.keys(v).length!==v.length)throw Error('Sparse or decorated array');for(let i=0;i<v.length;i++)if(!Object.hasOwn(v,String(i)))throw Error('Sparse array');out=v.map(visit);}
  else {if(Object.getPrototypeOf(v)!==Object.prototype&&Object.getPrototypeOf(v)!==null)throw Error('Only plain JSON objects allowed');out=Object.create(null);for(const k of Object.keys(v).sort()){if(!k.isWellFormed())throw Error('Invalid Unicode key');if(['__proto__','constructor','prototype','toJSON'].includes(k))throw Error('Reserved object key');out[k]=visit(v[k]);}}
  seen.delete(v);return out;
 }
 // Serialize sorted keys directly: JSON.stringify(object) reorders integer-looking keys numerically, violating JCS.
 const encode=v=>v===null||typeof v!=='object'?JSON.stringify(v):Array.isArray(v)?'['+v.map(encode).join(',')+']':'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+encode(v[k])).join(',')+'}';
 return encode(visit(value));
}
export const digest=value=>createHash('sha256').update(canonical(value)).digest('hex');
// Public V3 keystore facts that may enter a plan hash. No path, credential, or private key.
export function keystorePlanBinding(plan){
 const k=plan?.keyCustody;
 if(!k||typeof k!=='object')return null;
 const binding={type:k.type,fileName:k.fileName,sha256:k.sha256,bytes:k.bytes,kdf:k.kdf,kdfWork:k.kdfWork,addressDeclared:k.addressDeclared??null,credentialConfigured:k.credentialConfigured===true};
 if(binding.type!=='AUTHORIZED_V3_BACKUP'||typeof binding.fileName!=='string'||!/^[0-9a-f]{64}$/.test(binding.sha256||'')||!Number.isSafeInteger(binding.bytes)||binding.bytes<1||typeof binding.kdf!=='string'||!Number.isSafeInteger(binding.kdfWork))return null;
 if(binding.addressDeclared!==null&&typeof binding.addressDeclared!=='string')return null;
 return binding;
}
export const clone=value=>JSON.parse(canonical(value));
export const hexAddress=value=>{if(typeof value!=='string')throw Error('Address must be a string');const h=addressBytes(value).toString('hex').toLowerCase();if(h==='41'+'0'.repeat(40))throw Error('Zero address refused');return h;};
export function units(value){if(typeof value!=='string'||! /^[1-9][0-9]{0,77}$/.test(value)||BigInt(value)>((1n<<256n)-1n))throw Error('Amount must be positive canonical base-unit decimal text');return value;}
export function onlyKeys(obj,keys){if(!obj||typeof obj!=='object'||Array.isArray(obj)||Object.getPrototypeOf(obj)!==Object.prototype)throw Error('Expected object');if(Object.keys(obj).some(k=>!keys.includes(k)))throw Error('Unexpected request field');}
export function requestId(value){if(typeof value!=='string'||! /^[A-Za-z0-9_-]{8,100}$/.test(value))throw Error('Invalid request ID');return value;}
export function policyOf(input,now=Date.now()) {
 onlyKeys(input,['token','recipients','maxPerTransaction','maxTotal','maxExecutions','maxFeeLimitSun','expiresAt']);
 const token=hexAddress(input.token);if(token!==NILE_USDT)throw Error('Only the configured Nile USDT token is supported');
 if(!Array.isArray(input.recipients)||input.recipients.length<1||input.recipients.length>20)throw Error('Specify 1..20 recipients');
 const recipients=input.recipients.map(hexAddress).sort();if(new Set(recipients).size!==recipients.length)throw Error('Duplicate recipient');
 const maxPerTransaction=units(input.maxPerTransaction),maxTotal=units(input.maxTotal);
 if(BigInt(maxPerTransaction)>BigInt(maxTotal))throw Error('Per-transaction limit exceeds total');
 if(!Number.isSafeInteger(input.maxExecutions)||input.maxExecutions<2||input.maxExecutions>100)throw Error('Execution count must be 2..100 including activation proof');
 if(!Number.isSafeInteger(input.maxFeeLimitSun)||input.maxFeeLimitSun<1||input.maxFeeLimitSun>100000000)throw Error('Fee limit must be 1..100000000 sun');
 if(!Number.isSafeInteger(input.expiresAt)||input.expiresAt<=now||input.expiresAt>now+86400000)throw Error('Policy must expire within 24 hours');
 return {token,recipients,maxPerTransaction,maxTotal,maxExecutions:input.maxExecutions,maxFeeLimitSun:input.maxFeeLimitSun,expiresAt:input.expiresAt};
}
export function transferOf(input,policy,now=Date.now()) {
 onlyKeys(input,['recipient','amount','feeLimitSun','requestId']);
 const out={recipient:hexAddress(input.recipient),amount:units(input.amount),feeLimitSun:input.feeLimitSun,requestId:requestId(input.requestId)};
 if(now>=policy.expiresAt)throw Error('Standing policy expired');
 if(!policy.recipients.includes(out.recipient)||BigInt(out.amount)>BigInt(policy.maxPerTransaction))throw Error('Transfer outside approved policy');
 if(!Number.isSafeInteger(out.feeLimitSun)||out.feeLimitSun<1||out.feeLimitSun>policy.maxFeeLimitSun)throw Error('Transfer fee exceeds approved policy');
 return out;
}
export function sessionOwner(session,owner,now=Date.now()) {
 if(!session||session.revokedAt||typeof session.id!=='string'||! /^[0-9a-f]{64}$/.test(session.ownerFingerprint||'')||hexAddress(session.owner)!==owner||!Number.isSafeInteger(session.expiresAt)||session.expiresAt<=now)throw Error('Verified owner session required');
}
export const approvalMessage=plan=>'SyncNode V2.5 Owner Approval\n'+digest(plan);
export const walletSessionMessage=({origin,owner,nonce,expiresAt})=>`SyncNode V2.5 Wallet Session\nOrigin: ${origin}\nNetwork: Nile (${NILE_CHAIN_ID})\nOwner: ${owner}\nNonce: ${nonce}\nExpires: ${expiresAt}`;
export function newActivation(request,prepared,now=Date.now()) {
 onlyKeys(request,['walletAddress','signerAddress','policy','proof']);
 const walletAddress=hexAddress(request.walletAddress),signerAddress=hexAddress(request.signerAddress);
 if(walletAddress===signerAddress)throw Error('Independent signer must differ from owner account');
 const policy=policyOf(request.policy,now),proof=transferOf(request.proof,policy,now);
 if(BigInt(proof.amount)>=BigInt(policy.maxTotal))throw Error('Activation proof must leave remaining spending budget');
 return {domain:'SyncNode.UnifiedWorkflow',version:1,kind:'ACTIVATE_SIGNER',id:randomUUID(),network:'nile',chainId:NILE_CHAIN_ID,walletAddress,signerAddress,policy,proof,prepared:clone(prepared),createdAt:now,expiresAt:Math.min(now+300000,policy.expiresAt),nonce:randomUUID()};
}
