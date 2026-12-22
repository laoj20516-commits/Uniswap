import fs from 'node:fs';
import path from 'node:path';
import { utils } from 'tronweb';
import { NileNode } from './nile.mjs';
import { NILE_ORIGIN, NILE_GENESIS, address, sun, snapshot, restriction, hash, copy, check } from './policy.mjs';
import { validateTx, verifySignature, relayConfirmation } from './transaction.mjs';
import {NILE_USDT,NILE_USDT_HEX,NILE_USDT_CODE_SHA256,addressWord,transferData,bytecodeHash,requireTokenTransfer} from './nile-usdt.mjs';

const EXPIRY_SETTLEMENT_MS = 300000;

// Separate, opt-in test transport. NileNode and NileFlow retain their broadcast prohibition.
export class NileTrialNode extends NileNode {
  #fetch;
  constructor(options = {}) { super(options); this.#fetch = options.fetchImpl ?? globalThis.fetch; }
  async #post(route, body) {
    const r = await this.#fetch(`${NILE_ORIGIN}/${route}`, {method:'POST', headers:{'content-type':'application/json'},
      body:JSON.stringify(body), signal:AbortSignal.timeout(10000), redirect:'error'});
    check(r.ok, `Nile HTTP ${r.status}`); const j = await r.json(); check(!j.Error && !j.error, 'Nile RPC error'); return j;
  }
  parameters() { return this.#post('wallet/getchainparameters', {}); }
  async tokenState(owner) {
    const contract=await this.#post('wallet/getcontract',{value:NILE_USDT_HEX,visible:false});
    const codeSha256=bytecodeHash(contract.bytecode);
    check(codeSha256===NILE_USDT_CODE_SHA256,'Pinned Nile USDT bytecode changed');
    const out={contract:NILE_USDT,codeSha256};
    for(const [name,type,parameter] of [['name','string',''],['symbol','string',''],['decimals','uint8',''],['paused','bool',''],['deprecated','bool',''],['basisPointsRate','uint256',''],['balanceOf','uint256',addressWord(owner)],['isBlackListed','bool',addressWord(owner)]]) {
      const r=await this.#post('wallet/triggerconstantcontract',{owner_address:owner,contract_address:NILE_USDT_HEX,function_selector:`${name}(${parameter?'address':''})`,parameter,visible:false});
      check(r.result?.result===true&&r.constant_result?.[0],'Token view failed: '+name);
      const v=utils.abi.decodeParams([],[type],'0x'+r.constant_result[0])[0];out[name]=typeof v==='bigint'?v.toString():v;
    }
    check(out.name==='Tether USD'&&out.symbol==='USDT'&&out.decimals==='6'&&!out.paused&&!out.deprecated&&!out.isBlackListed&&out.basisPointsRate==='0','USDT metadata or transfer restrictions changed');
    return out;
  }
  async simulateUsdt(owner,to,amount) {
    const r=await this.#post('wallet/triggerconstantcontract',{owner_address:owner,contract_address:NILE_USDT_HEX,function_selector:'transfer(address,uint256)',parameter:transferData(to,amount).slice(8),call_value:0,visible:false});
    check(r.result?.result===true&&Number.isSafeInteger(r.energy_used)&&r.energy_used>0&&!r.transaction?.ret?.some(x=>(x.contractRet??x.ret)&&(x.contractRet??x.ret)!=='SUCCESS'),'USDT simulation failed');
    // Legacy USDT may transfer successfully while returning false; receipt events decide acceptance.
    return {energyUsed:r.energy_used,returnData:r.constant_result??[]};
  }
  async buildUsdt(owner,to,amount,feeLimit) {
    const r=await this.#post('wallet/triggersmartcontract',{owner_address:owner,contract_address:NILE_USDT_HEX,function_selector:'transfer(address,uint256)',parameter:transferData(to,amount).slice(8),call_value:0,fee_limit:feeLimit,visible:false});
    check(r.result?.result===true&&r.transaction,'USDT transaction construction failed');return r.transaction;
  }
  async submitTrial(tx) {
    check(await this.identity() === NILE_GENESIS, 'Wrong Nile genesis');
    return this.#post('wallet/broadcasttransaction', tx);
  }
}

export class TrialJournal {
  #fd; #lock; #file; #closed = false;
  constructor(dir) {
    fs.mkdirSync(dir, {recursive:true}); this.#lock = path.join(dir, 'nile-transfer-trial.lock');
    // No automatic stale-lock stealing: a crash requires explicit operator reconciliation.
    this.#fd = fs.openSync(this.#lock, 'wx', 0o600);
    this.#file = path.join(dir, 'nile-transfer-trial.jsonl');
  }
  load() {
    if (!fs.existsSync(this.#file)) return null;
    let previous = null, latest = null;
    const data = fs.readFileSync(this.#file, 'utf8');
    check(!data || data.endsWith('\n'), 'Incomplete journal; manual recovery required');
    for (const line of data.split('\n').filter(Boolean)) {
      const {checksum, ...row} = JSON.parse(line);
      check(row.previous === previous && hash(row) === checksum, 'Journal integrity failure');
      previous = checksum; latest = row.state;
    }
    return latest;
  }
  save(state) {
    check(!this.#closed, 'Journal closed');
    const data = fs.existsSync(this.#file) ? fs.readFileSync(this.#file,'utf8').trimEnd() : '';
    const last = data ? JSON.parse(data.slice(data.lastIndexOf('\n')+1)) : null;
    const row = {previous:last?.checksum ?? null, at:Date.now(), state:copy(state)};
    const fd = fs.openSync(this.#file, 'a', 0o600);
    try { fs.writeFileSync(fd, JSON.stringify({...row,checksum:hash(row)})+'\n'); fs.fsyncSync(fd); }
    finally { fs.closeSync(fd); }
  }
  close() {
    if (this.#closed) return; fs.closeSync(this.#fd); fs.unlinkSync(this.#lock); this.#closed = true;
  }
}

export class NileTransferTrial {
  #node; #journal; #state; #now; #busy = false; #enabled; #allowedAccount; #allowedRecipient; #planBudget;
  constructor({node, journal, enableBroadcast = false, now = Date.now, allowedAccount = null, allowedRecipient = null, planBudgetSun = 200000000}) {
    check(Number.isSafeInteger(planBudgetSun)&&planBudgetSun>0,'Invalid total plan budget');
    this.#allowedAccount=allowedAccount?address(allowedAccount):null;this.#allowedRecipient=allowedRecipient?address(allowedRecipient):null;this.#planBudget=planBudgetSun;
    this.#node=node; this.#journal=journal; this.#state=journal.load(); this.#enabled=enableBroadcast; this.#now=now;
  }
  #save(state) { this.#journal.save(state); this.#state=copy(state); }
  async #exclusive(fn) { check(!this.#busy,'Operation in progress'); this.#busy=true; try{return await fn();}finally{this.#busy=false;} }
  status() {
    if (!this.#state) return {state:'idle', broadcastEnabled:this.#enabled, allowedAccount:this.#allowedAccount, allowedRecipient:this.#allowedRecipient,planBudgetSun:this.#planBudget};
    const {signed, ...view}=copy(this.#state);
    const relay=view.state==='signed'?{relayConfirmation:relayConfirmation(view.tx.txID,view.expected)}:{};
    return {...view,...relay,broadcastEnabled:this.#enabled,allowedAccount:this.#allowedAccount,allowedRecipient:this.#allowedRecipient,planBudgetSun:this.#planBudget};
  }
  inspectAccount(account) {return this.#exclusive(async()=>{
    const owner=address(account);check(!this.#allowedAccount||owner===this.#allowedAccount,'Connected wallet differs from authorized local account');
    check(await this.#node.identity()===NILE_GENESIS,'Wrong Nile genesis');
    const a=await this.#node.account(owner);
    return {owner,permissions:snapshot(a,owner),balanceSun:a.balance??0,readOnly:true};
  });}
  async #preflight(owner, to, amount, cap, tx) {
    check(await this.#node.identity() === NILE_GENESIS,'Wrong Nile genesis');
    check(!this.#allowedAccount||owner===this.#allowedAccount,'Connected wallet differs from authorized local account');
    const contractType=tx.raw_data.contract[0].type;
    check(contractType==='AccountPermissionUpdateContract'||!this.#allowedRecipient||to===this.#allowedRecipient,'Recipient differs from authorized address');
    check(cap<=this.#planBudget-(this.#state?.spentFeeSun??0),'Total plan fee budget exceeded');
    const a=await this.#node.account(owner), recipient=await this.#node.account(to);
    check(recipient.address && address(recipient.address)===to && (!recipient.type || recipient.type==='Normal'), 'Recipient must be an activated normal Nile account');
    const permissions=snapshot(a,owner);
    check(permissions.owner.keys.length===1 && permissions.owner.threshold===1 && permissions.owner.keys[0].address===owner, 'Only the account owner single-signature is supported');
    const parameters=await this.#node.parameters();
    const price=parameters.chainParameter?.find(p=>p.key==='getTransactionFee')?.value;
    check(Number.isSafeInteger(price)&&price>0,'Bandwidth price unavailable');
    // Assume all bandwidth is burned. No free-quota discount, no memo, no activation or multisig fee.
    const pb=utils.transaction.txJsonToPb(tx);
    pb.setSignatureList([new Uint8Array(65)]);
    const bytes=pb.serializeBinary().length+64;
    const kind=tx.raw_data.contract[0].type;
    const bandwidthFee=bytes*price;
    let estimate=bandwidthFee, token=null, simulation=null;
    if(kind==='AccountPermissionUpdateContract') {
      const fixed=parameters.chainParameter?.find(p=>p.key==='getUpdateAccountPermissionFee')?.value;
      check(Number.isSafeInteger(fixed)&&fixed>=0,'Permission update fee unavailable');estimate+=fixed;
    }
    if(kind==='TriggerSmartContract') {
      token=await this.#node.tokenState(owner);
      check(token.codeSha256===NILE_USDT_CODE_SHA256&&BigInt(token.balanceOf)>=BigInt(amount),'Insufficient pinned Nile USDT balance');
      simulation=await this.#node.simulateUsdt(owner,to,amount);
      const energyPrice=parameters.chainParameter?.find(p=>p.key==='getEnergyFee')?.value;
      check(Number.isSafeInteger(energyPrice)&&energyPrice>0,'Energy price unavailable');
      check(Number.isSafeInteger(simulation.energyUsed)&&simulation.energyUsed>0&&simulation.energyUsed*energyPrice*2<=tx.raw_data.fee_limit,'Energy estimate exceeds fee_limit with safety margin');
      estimate+=tx.raw_data.fee_limit;
    }
    check(Number.isSafeInteger(estimate)&&estimate<=cap,'Current estimated fee exceeds user budget');
    const principal=kind==='TransferContract'?BigInt(amount):0n;
    const availableTrxSun=a.balance??0;
    check(Number.isSafeInteger(availableTrxSun)&&BigInt(availableTrxSun)>=principal+BigInt(estimate),`Insufficient Nile TRX including estimated fee (available ${availableTrxSun} SUN, required ${principal+BigInt(estimate)} SUN)`);
    return {permissions, availableTrxSun,estimatedFeeSun:estimate, bandwidthBytes:bytes, bandwidthPriceSun:price,token,simulation,
      feeWarning:'Local preflight budget only. Native system contracts have no fee_limit; USDT fee_limit caps Energy, not Bandwidth. Network parameters or concurrent activity may change actual fees.'};
  }
  prepare({account,to,amountSun,feeBudgetSun,requestId,asset='TRX',target,acknowledgeSelfTransfer=false}) {return this.#exclusive(async()=>{
    check(!this.#state || ['verified','cancelled','expired'].includes(this.#state.state),'An unresolved trial already exists; reconcile it first');
    check(typeof requestId==='string'&&/^[a-zA-Z0-9_-]{8,64}$/.test(requestId),'Invalid requestId');
    // Keep all consumed request IDs across restarts, including after an explicit cancellation.
    const used=this.#state?.usedRequestIds ?? [];
    check(!used.includes(requestId),'Request already used');
    check(['TRX','NILE_USDT','PERMISSION'].includes(asset),'Unsupported trial asset');
    check(await this.#node.identity()===NILE_GENESIS,'Wrong Nile genesis');
    const owner=address(account), recipient=asset==='PERMISSION'?owner:address(to), amount=asset==='PERMISSION'?'0':sun(amountSun), requestedCap=Number(sun(feeBudgetSun));
    check(!this.#allowedAccount||owner===this.#allowedAccount,'Connected wallet differs from authorized local account');
    check(asset==='PERMISSION'||!this.#allowedRecipient||recipient===this.#allowedRecipient,'Recipient differs from authorized address');
    check(asset==='PERMISSION'||owner!==recipient||acknowledgeSelfTransfer===true,'Self-transfer requires explicit acknowledgement; balances will not move to another account');
    const spentFeeSun=this.#state?.spentFeeSun??0;
    const cap=Math.min(requestedCap,this.#planBudget-spentFeeSun);
    check(Number.isSafeInteger(cap)&&cap>0,'Total plan fee budget exhausted');
    let expected,tx,after=null;
    if(asset==='NILE_USDT') {
      check(amount==='1000000','USDT trial is limited to exactly 1 USDT (1000000 base units)');
      check(cap>1000000&&cap<=200000000,'USDT trial budget must be greater than 1 TRX and no more than 200 TRX');
      const feeLimit=cap-1000000; // Reserve 1 TRX for Bandwidth; preflight validates actual byte cost.
      expected={type:'TriggerSmartContract',feeLimit,value:{owner_address:owner,contract_address:NILE_USDT_HEX,data:transferData(recipient,amount),call_value:0}};
      tx=await this.#node.buildUsdt(owner,recipient,amount,feeLimit);
    } else if(asset==='PERMISSION') {
      const before=snapshot(await this.#node.account(owner),owner);after=restriction(before,target,owner);
      expected={type:'AccountPermissionUpdateContract',value:{owner_address:owner,...after}};
      tx=await this.#node.build(expected.type,expected.value);
    } else {
      expected={type:'TransferContract',value:{owner_address:owner,to_address:recipient,amount:Number(amount)}};
      tx=await this.#node.build(expected.type,expected.value);
    }
    const builtAt=this.#now();
    check(!tx.signature?.length,'Unsigned transaction required'); validateTx(tx,expected,builtAt);
    const preflight=await this.#preflight(owner,recipient,amount,cap,tx);
    const priorPermission=this.#state?.permissionAcceptance??null;
    if(priorPermission)check(priorPermission.owner===owner&&hash(preflight.permissions)===hash(priorPermission.after),'Previously verified permissions changed');
    const state={state:'preview',asset,atomic:false,requestId,usedRequestIds:[...used,requestId],owner,to:recipient,amountSun:amount,amountBaseUnits:amount,requestedFeeBudgetSun:requestedCap,feeBudgetSun:cap,spentFeeSun,selfTransfer:asset!=='PERMISSION'&&owner===recipient,
      expected,tx,builtAt,preflight,after,permissionAcceptance:priorPermission,realSignatureVerified:false,realBroadcastVerified:false};
    this.#save(state); return this.status();
  });}
  beginSign(confirmation) {return this.#exclusive(async()=>{
    const s=this.#state; check(s?.state==='preview','No unsigned preview');
    check(confirmation===`SIGN ${s.tx.txID}`,'Explicit transaction sign confirmation required');
    validateTx(s.tx,s.expected,this.#now());
    const live=await this.#preflight(s.owner,s.to,s.amountSun,s.feeBudgetSun,s.tx);
    check(hash(live.permissions)===hash(s.preflight.permissions),'Permissions changed');
    this.#save({...s,state:'signing'}); return {tx:copy(s.tx),owner:s.owner,genesis:NILE_GENESIS};
  });}
  acceptSigned(tx) {return this.#exclusive(async()=>{
    const s=this.#state; check(s?.state==='signing','Signing not requested');
    validateTx(tx,s.expected,this.#now());
    check(tx.txID===s.tx.txID&&hash(tx.raw_data)===hash(s.tx.raw_data),'Signed transaction changed');
    const signers=verifySignature(tx,s.preflight.permissions.owner);
    const live=await this.#preflight(s.owner,s.to,s.amountSun,s.feeBudgetSun,s.tx);
    check(hash(live.permissions)===hash(s.preflight.permissions),'Permissions changed during signing');
    this.#save({...s,state:'signed',signed:copy(tx),signers,signatureVerifiedAt:this.#now(),realSignatureVerified:true}); return this.status();
  });}
  failSigning(txID,reason) {return this.#exclusive(async()=>{
    const s=this.#state;check(s?.state==='signing'&&s.tx.txID===txID,'No matching pending signature');
    check(typeof reason==='string'&&reason.length<=500,'Invalid signing error');
    this.#save({...s,state:'stopped',signingError:reason,realSignatureVerified:false});return this.status();
  });}
  broadcast(confirmation) {return this.#exclusive(async()=>{
    check(this.#enabled,'Trial broadcast is disabled; explicit startup flag required');
    const s=this.#state; check(s?.state==='signed','Signed transaction unavailable or already attempted');
    check(confirmation===`BROADCAST ${s.tx.txID}`,'Explicit transaction broadcast confirmation required');
    validateTx(s.signed,s.expected,this.#now()); verifySignature(s.signed,s.preflight.permissions.owner);
    const live=await this.#preflight(s.owner,s.to,s.amountSun,s.feeBudgetSun,s.tx);
    check(hash(live.permissions)===hash(s.preflight.permissions),'Permissions changed');
    // Durable write BEFORE network I/O. On any error or timeout, never resubmit automatically.
    this.#save({...s,state:'submission-unknown',broadcastPreflight:live});
    const r=await this.#node.submitTrial(copy(s.signed));
    check(r.result===true&&r.txid===s.tx.txID,'Broadcast outcome rejected or unknown; reconcile by txID');
    this.#save({...this.#state,state:'pending'}); return this.status();
  });}
  // Hand-off to a relay: re-validates the signed body and live preflight; nothing is submitted here.
  relayCandidate(confirmation) {return this.#exclusive(async()=>{
    const s=this.#state; check(s?.state==='signed','Signed transaction unavailable or already attempted');
    check(confirmation===relayConfirmation(s.tx.txID,s.expected),'Explicit transaction and proposal confirmation required');
    validateTx(s.signed,s.expected,this.#now()); verifySignature(s.signed,s.preflight.permissions.owner);
    const live=await this.#preflight(s.owner,s.to,s.amountSun,s.feeBudgetSun,s.tx);
    check(hash(live.permissions)===hash(s.preflight.permissions),'Permissions changed');
    return {tx:copy(s.signed),expected:copy(s.expected),confirmation};
  });}
  // Called only after the relay durably queued this txID; idempotent so a lost response can be retried.
  markRelayed(txID) {return this.#exclusive(async()=>{
    const s=this.#state;
    if(s?.state==='relayed'&&s.tx.txID===txID)return this.status();
    check(s?.state==='signed'&&s.tx.txID===txID,'No matching signed transaction');
    this.#save({...s,state:'relayed',relayedAt:this.#now()}); return this.status();
  });}
  reconcile() {return this.#exclusive(async()=>{
    const s=this.#state; check(s&&['pending','submission-unknown','relayed'].includes(s.state),'No attempted transaction');
    check(await this.#node.identity()===NILE_GENESIS,'Wrong Nile genesis');
    const tx=await this.#node.transaction(s.tx.txID), receipt=await this.#node.receipt(s.tx.txID);
    if(!tx.txID||!receipt.id) {
      // Nodes reject a transaction after its expiration, so absence from the solid chain well past it is final.
      if(this.#now()>s.tx.raw_data.expiration+EXPIRY_SETTLEMENT_MS)this.#save({...s,state:'expired',expiredCheckedAt:this.#now()});
      return this.status();
    }
    check(tx.txID===s.tx.txID&&receipt.id===s.tx.txID,'Readback identity mismatch');
    validateTx(tx,s.expected,s.builtAt); verifySignature(tx,s.preflight.permissions.owner);
    check(hash(tx.raw_data)===hash(s.tx.raw_data),'Readback body mismatch');
    const head=await this.#node.solidHead();
    check(Number.isSafeInteger(receipt.blockNumber)&&receipt.blockNumber>0&&head.block_header?.raw_data?.number>=receipt.blockNumber,'Not solid');
    const success=tx.ret?.length===1&&tx.ret[0].contractRet==='SUCCESS'&&(!receipt.result||['SUCESS','SUCCESS'].includes(receipt.result))&&(!receipt.receipt?.result||receipt.receipt.result==='SUCCESS');
    if(success&&s.asset==='NILE_USDT')requireTokenTransfer(receipt.log,{owner:s.owner,to:s.to,amount:s.amountSun});
    if(success&&s.after)check(hash(snapshot(await this.#node.solidAccount(s.owner),s.owner))===hash(s.after),'Solid permission readback mismatch');
    const fee=receipt.fee??0;
    check(Number.isSafeInteger(fee)&&fee>=0,'Invalid actual fee');
    const permissionAcceptance=success&&s.after?{owner:s.owner,after:s.after,txID:s.tx.txID}:s.permissionAcceptance;
    this.#save({...s,state:success?'verified':'failed',realBroadcastVerified:success,permissionAcceptance,receipt:copy(receipt),actualFeeSun:fee,spentFeeSun:(s.spentFeeSun??0)+fee,feeBudgetExceeded:fee>s.feeBudgetSun});
    return this.status();
  });}
  // A relayed transaction may already be on chain, so it can only be resolved by reconcile.
  cancel() {return this.#exclusive(async()=>{
    check(this.#state&&['preview','signing','signed','stopped'].includes(this.#state.state),'Cannot cancel an attempted broadcast');
    const {signed,...s}=this.#state; this.#save({...s,state:'cancelled'}); return this.status();
  });}
}
