import { TronWeb, utils } from 'tronweb';
import { TrialJournal } from './nile-transfer-trial.mjs';
import { validateTx, verifySignature } from './transaction.mjs';
import { address, check, copy, hash, keys, restriction, snapshot, NILE_GENESIS } from './policy.mjs';
import { NILE_USDT_HEX } from './nile-usdt.mjs';

export const PREVIOUS_ACCOUNT = address('TC9FRAgg9Mwq48pxFfZ5d3bsEfi1vH1Cc4');
const positive = n => Number.isSafeInteger(n) && n > 0;

// Private key stays in the backend closure. Never pass it through an HTTP request or journal.
export function environmentSigningBackend({account, env=process.env, variable='SYNCNODE_NILE_SIGNER_KEY'}) {
  const secret=env[variable];
  check(typeof secret==='string'&&/^[a-fA-F0-9]{64}$/.test(secret),'Missing or invalid server signing key');
  let derived;
  try {derived=address(TronWeb.address.fromPrivateKey(secret));}catch{throw Error('Invalid server signing key');}
  check(derived===address(account)&&derived!==PREVIOUS_ACCOUNT,'Independent server signing account required');
  return {account:derived, sign:async tx=>utils.crypto.signTransaction(secret,copy(tx))};
}

// A policy-constrained backend service, not a public arbitrary-data signing endpoint.
// Network reads are delegated to the configured Nile read-only node; no broadcast methods are used.
export class ServerAccountSigner {
  #backend; #node; #policy; #journal; #state; #now; #busy=false; #faulted=false;
  constructor({directory,node,backend,policy,now=Date.now}) {
    const required=['network','account','recipients','maxTrxSun','maxUsdtUnits','maxFeeSun','reservedFeeSun','maxSignatures','expiresAt'];
    keys(policy,[...required,'permissionTarget'],required);
    check(policy.network==='nile','Only Nile signing is supported');
    check(Array.isArray(policy.recipients)&&policy.recipients.length>0,'Recipient whitelist required');
    for(const field of ['maxTrxSun','maxUsdtUnits','maxFeeSun','reservedFeeSun','maxSignatures','expiresAt'])check(positive(policy[field]),`Invalid ${field}`);
    check(policy.reservedFeeSun<=policy.maxFeeSun&&policy.expiresAt>now(),'Invalid policy limits or expiry');
    this.#policy={...copy(policy),account:address(policy.account),recipients:policy.recipients.map(address)};
    check(this.#policy.account!==PREVIOUS_ACCOUNT,'Use a new independent account, not the disclosed account');
    // Only a deployer-pinned target is ever signed; restriction() at signing time keeps owner/witness and only tightens actives.
    if(policy.permissionTarget!==undefined) {
      const t=policy.permissionTarget;keys(t,['owner','actives','witness'],['owner','actives']);
      this.#policy.permissionTarget=snapshot({address:this.#policy.account,owner_permission:t.owner,active_permission:t.actives,witness_permission:t.witness},this.#policy.account);
    }
    check(backend&&typeof backend.sign==='function'&&address(backend.account)===this.#policy.account,'Signing backend account mismatch');
    this.#backend=backend;this.#node=node;this.#now=now;
    this.#journal=new TrialJournal(directory);
    try {
      this.#state=this.#journal.load()??{version:1,policyHash:hash(this.#policy),requests:{}};
      check(this.#state.version===1&&this.#state.policyHash===hash(this.#policy),'Signing journal policy differs');
    }catch(error){this.#journal.close();throw error;}
  }
  status(){return {account:this.#policy.account,policyHash:this.#state.policyHash,requests:copy(this.#state.requests),broadcastEnabled:false};}
  #save(){try{this.#journal.save(this.#state);}catch{this.#faulted=true;throw Error('Signing journal write failed; stop and reconcile before restart');}}
  async sign({requestId,tx}) {
    check(!this.#busy,'Signer busy');check(!this.#faulted,'Signer storage fault; manual recovery required');this.#busy=true;
    try {
      check(typeof requestId==='string'&&/^[a-zA-Z0-9_-]{8,64}$/.test(requestId),'Invalid request ID');
      // Freeze caller data before the first await to avoid changes during preflight.
      const unsigned=copy(tx);check(unsigned&&!unsigned.signature?.length,'Unsigned transaction required');
      const requestHash=hash(unsigned),old=this.#state.requests[requestId];
      if(old){check(old.requestHash===requestHash,'Request ID content differs');check(old.state==='signed','Signing outcome unknown; do not automatically retry');return copy(old);}
      check(this.#policy.expiresAt>this.#now(),'Signing policy expired');
      const entries=Object.values(this.#state.requests);
      check(entries.length<this.#policy.maxSignatures,'Signing quota exhausted');
      check(!entries.some(entry=>entry.txID===unsigned.txID),'Transaction already reserved under another request');
      const c=unsigned.raw_data?.contract?.[0],v=c?.parameter?.value;
      check(v&&address(v.owner_address)===this.#policy.account,'Transaction owner differs from signer');
      let expected,to;
      if(c.type==='TransferContract') {
        check(positive(v.amount)&&v.amount<=this.#policy.maxTrxSun,'TRX amount exceeds policy');
        to=address(v.to_address);expected={type:c.type,value:{owner_address:this.#policy.account,to_address:to,amount:v.amount}};
      }else if(c.type==='TriggerSmartContract') {
        check(address(v.contract_address)===NILE_USDT_HEX,'Token contract not allowed');
        check(typeof v.data==='string'&&/^a9059cbb0{24}[a-f0-9]{40}[a-f0-9]{64}$/.test(v.data),'Only canonical USDT transfer allowed');
        to=address('41'+v.data.slice(32,72));const amount=BigInt('0x'+v.data.slice(72));
        check(amount>0n&&amount<=BigInt(this.#policy.maxUsdtUnits),'USDT amount exceeds policy');
        check(positive(unsigned.raw_data.fee_limit)&&unsigned.raw_data.fee_limit<=this.#policy.maxFeeSun-this.#policy.reservedFeeSun,'Energy fee limit exceeds policy');
        expected={type:c.type,feeLimit:unsigned.raw_data.fee_limit,value:{owner_address:this.#policy.account,contract_address:NILE_USDT_HEX,data:v.data,call_value:0}};
      }else if(c.type==='AccountPermissionUpdateContract') {
        check(this.#policy.permissionTarget,'Permission updates not enabled by server signing policy');
        check(!entries.some(entry=>entry.expected?.type===c.type),'Permission update already reserved under this policy');
      }else throw Error('Contract type not allowed by server signing policy');
      const permissionUpdate=c.type==='AccountPermissionUpdateContract';
      if(!permissionUpdate){check(this.#policy.recipients.includes(to),'Recipient not whitelisted');validateTx(unsigned,expected,this.#now());}
      check(await this.#node.identity()===NILE_GENESIS,'Wrong network');
      const permissions=snapshot(await this.#node.solidAccount(this.#policy.account),this.#policy.account);
      check(permissions.owner.threshold===1&&permissions.owner.keys.length===1&&permissions.owner.keys[0].weight===1&&permissions.owner.keys[0].address===this.#policy.account,'Independent single-owner account required');
      if(permissionUpdate)expected={type:c.type,value:{owner_address:this.#policy.account,...restriction(permissions,this.#policy.permissionTarget,this.#policy.account)}};
      // Recheck time after asynchronous node reads, immediately before reservation and signing.
      check(this.#policy.expiresAt>this.#now(),'Signing policy expired');validateTx(unsigned,expected,this.#now());
      this.#state.requests[requestId]={requestHash,txID:unsigned.txID,state:'signing',reservedAt:this.#now(),expected};this.#save();
      let signed;
      try {signed=await this.#backend.sign(copy(unsigned));}catch{throw Error('Backend signing failed; reservation retained');}
      validateTx(signed,expected,this.#now());check(signed.txID===unsigned.txID,'Signing backend changed transaction');
      const signers=verifySignature(signed,permissions.owner);
      const evidence={requestHash,txID:unsigned.txID,state:'signed',signedAt:this.#now(),expected,signed:copy(signed),signers,policyHash:this.#state.policyHash,broadcastEnabled:false};
      this.#state.requests[requestId]={...evidence,evidenceId:hash(evidence)};this.#save();
      return copy(this.#state.requests[requestId]);
    }finally{this.#busy=false;}
  }
  close(){check(!this.#busy,'Signer busy');this.#journal.close();}
}

