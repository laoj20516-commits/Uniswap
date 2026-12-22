import {unlockWithPasskey} from '../local-wallet-vault.mjs';
import {deriveOwnerHex41,base58FromHex41} from '../local-wallet-keyfile.mjs';
import {approvalMessage,digest,hexAddress,walletSessionMessage} from './policy.mjs';
import {Trx,ethers,utils} from './tron-adapters.mjs';
import {checkPermissionUpdateTx} from '../native-permission-core.mjs';
import {getDefaultSignPort,isTronlinkCoreSignEnabled} from '../tronlink-core/sign-port.mjs';
import {getSharedUserStatisticsService} from '../tronlink-core/user-statistics-node.mjs';
import {buildPermissionUpdateStatisticsParams,safeRecordAsset,safeRecordTransaction} from '../tronlink-core/user-statistics-hooks.mjs';

export const deriveVaultOwner=privateKeyHex=>{const hex41=deriveOwnerHex41(privateKeyHex);return {hex41,base58:base58FromHex41(hex41)};};

function ownerPermissionUpdateOf(plan){
 let owner=null,tx=null,ok=false;
 try{
  owner=hexAddress(plan?.walletAddress);tx=plan.prepared.permissionTransaction;const contract=tx?.raw_data?.contract;
  ok=plan.prepared.action==='ADD'&&contract?.length===1&&contract[0].type==='AccountPermissionUpdateContract'&&String(contract[0].parameter?.value?.owner_address).replace(/^0x/i,'').toLowerCase()===owner&&!tx.signature?.length&&utils.transaction.txCheck(tx)===true;
 }catch{ok=false;}
 if(!ok)throw Error('Only the unsigned Owner permission update for wallet A can be signed');
 const problems=checkPermissionUpdateTx(ethers,tx,{plan:{snapshot:plan.prepared.snapshot,target:plan.prepared.target},nowMs:Date.now(),windowMs:300000});
 if(problems.length)throw Error('Owner transaction differs from approved complete permission plan or signing window');
 return {owner,tx};
}
function sessionTemplateOwner(message,{origin,owner}){
 const hex41=hexAddress(owner),match=typeof message==='string'?message.match(/\nNonce: ([0-9a-f-]{36})\nExpires: ([0-9]{1,16})$/):null;
 if(!match||message!==walletSessionMessage({origin,owner:hex41,nonce:match[1],expiresAt:Number(match[2])}))throw Error('Only this server\'s wallet session challenge for A can be signed');
 return hex41;
}

// Path B Owner signer on the existing Passkey-unlocked local-wallet vault. It is not a general Owner-key oracle: each call
// checks a fixed template before unlocking (this server's session challenge for A, the Owner approval of one plan, and that
// plan's unsigned AccountPermissionUpdate for A), and the engine re-validates every signature against the chain.
export function createVaultOwnerSigner({envelope,trusted,unlock=unlockWithPasskey,signPort=null}){
 if(!envelope||!trusted)throw Error('Local wallet vault envelope and trusted binding required');
 const port=signPort||(isTronlinkCoreSignEnabled()?getDefaultSignPort():null);
 const statsSvc=getSharedUserStatisticsService();
 const keyFor=(owner,prfOutput)=>unlock(envelope,prfOutput,{trusted,deriveOwner:deriveVaultOwner,expectedOwner:{hex41:owner}}).privateKeyHex;
 const notePermissionStats=(owner,tx)=>{
  if(!statsSvc?.enabled||!tx)return;
  void safeRecordTransaction(statsSvc,buildPermissionUpdateStatisticsParams({address:owner,tx}))
   .then(()=>safeRecordAsset(statsSvc,owner,'tron'));
 };
 /** Sync tx append — same secp256k1(txID) as prior ethers path; port.signDigest matches TronWallet/tronweb. */
 const signTxSync=(tx,privateKeyHex)=>{
  const signature=(port
   ?port.signDigest(tx.txID,privateKeyHex)
   :new ethers.SigningKey('0x'+privateKeyHex).sign('0x'+tx.txID).serialized.slice(2)
  ).toLowerCase();
  return {...structuredClone(tx),signature:[signature]};
 };
 const signMsg=(message,privateKeyHex)=>port?port.signMessageV2(message,privateKeyHex):Trx.signMessageV2(message,privateKeyHex);
 return {
  source:'LOCAL_WALLET_VAULT',
  /** SignPort engine used after KeyVault unlock (PASSWORD_V1 wrapKey / PRF). */
  engine:port?'tronlink-core':'ethers',
  signPort:port?port.engine||'tronlink-core':null,
  verifyKey:(owner,prfOutput)=>{keyFor(hexAddress(owner),prfOutput);return true;},
  async signUnified(plan,message,{origin,owner},prfOutput){
   const a=sessionTemplateOwner(message,{origin,owner});
   if(a!==hexAddress(plan.walletAddress))throw Error('Unified Owner mismatch');
   const {tx}=ownerPermissionUpdateOf(plan),privateKeyHex=keyFor(a,prfOutput);
   // Owner permission updates stay on SignPort.signDigest (txID) for harness/ethers parity;
   // agent path uses full TronWallet.signTransaction.
   const signedOwnerTransaction=signTxSync(tx,privateKeyHex);
   notePermissionStats(a,signedOwnerTransaction);
   return {loginSignature:await signMsg(message,privateKeyHex),approval:{planHash:digest(plan),signatures:[await signMsg(approvalMessage(plan),privateKeyHex)]},signedOwnerTransaction};
  },
  signOwnerTransaction(plan,prfOutput){
   const {owner,tx}=ownerPermissionUpdateOf(plan);
   const signed=signTxSync(tx,keyFor(owner,prfOutput));
   notePermissionStats(owner,signed);
   return signed;
  },
  async authorizeOwnerUpdate(plan,prfOutput){
   const reuse=plan?.prepared?.action==='REUSE'&&plan.prepared.permissionTransaction===undefined;
   const {owner,tx}=reuse?{owner:hexAddress(plan.walletAddress),tx:null}:ownerPermissionUpdateOf(plan),privateKeyHex=keyFor(owner,prfOutput);
   const approval={planHash:digest(plan),signatures:[await signMsg(approvalMessage(plan),privateKeyHex)]};
   if(!tx)return {approval};
   const signedOwnerTransaction=signTxSync(tx,privateKeyHex);
   notePermissionStats(owner,signedOwnerTransaction);
   return {approval,signedOwnerTransaction};
  },
  async signSessionMessage(message,{origin,owner},prfOutput){return signMsg(message,keyFor(sessionTemplateOwner(message,{origin,owner}),prfOutput));},
 };
}
