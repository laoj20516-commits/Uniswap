import { TrialJournal } from './nile-transfer-trial.mjs';
import { address, check, copy, hash, keys, restriction, snapshot, NILE_GENESIS } from './policy.mjs';
import { relayConfirmation, dispatchConfirmation, validateTx } from './transaction.mjs';
import { requireTokenTransfer, NILE_USDT_HEX, transferData } from './nile-usdt.mjs';

const EXPIRY_SETTLEMENT_MS=300000, MAX_CHAIN_STEPS=4, MAX_CHAIN_ERRORS=5;
const validRequestId=id=>typeof id==='string'&&/^[a-zA-Z0-9_-]{8,64}$/.test(id);

// Trusted server workflow. The browser supplies payment fields, never keys or raw transactions.
// autoSubmit is a host opt-in: the workflow issues the relay confirmations itself; the relay still persists
// submission-unknown before I/O and never resends.
export class ServerSigningWorkflow {
  #signer; #node; #relay; #policy; #journal; #state; #busy=false; #now; #fault=false; #auto; #pollMs; #timers=new Map(); #closed=false;
  constructor({directory,signer,node,relay,policy,now=Date.now,autoSubmit=false,pollMs=3000}) {
    check(typeof autoSubmit==='boolean'&&(!autoSubmit||relay.mode!=='nile-sign-only'),'Automatic submission requires an enabled relay');
    check(Number.isSafeInteger(pollMs)&&pollMs>0,'Invalid poll interval');
    this.#signer=signer;this.#node=node;this.#relay=relay;this.#now=now;this.#auto=autoSubmit;this.#pollMs=pollMs;
    this.#policy={...copy(policy),account:address(policy.account),recipients:policy.recipients.map(address)};
    this.#journal=new TrialJournal(directory);
    try {
      this.#state=this.#journal.load()??{version:1,policyHash:hash(this.#policy),requests:{}};
      check(this.#state.version===1&&this.#state.policyHash===hash(this.#policy),'Workflow policy mismatch');
      this.#state.chains??={};
    }catch(e){this.#journal.close();throw e;}
  }
  #save(){try{this.#journal.save(this.#state);}catch{this.#fault=true;throw Error('Workflow storage failed; manual recovery required');}}
  async #exclusive(action){check(!this.#busy&&!this.#fault&&!this.#closed,'Workflow busy, closed or storage fault');this.#busy=true;try{return await action();}finally{this.#busy=false;}}
  #assets(){return [...(this.#relay.mode==='simulation'?['TRX']:['TRX','USDT']),...(this.#policy.permissionTarget?['PERMISSION']:[])];}
  view(){return {account:this.#policy.account,network:'nile',mode:this.#relay.mode,submissionEnabled:this.#relay.mode!=='nile-sign-only',autoSubmit:this.#auto,policy:copy(this.#policy),supportedAssets:this.#assets(),
    requests:Object.entries(this.#state.requests).map(([requestId,r])=>({requestId,payment:r.payment,state:r.state,txID:r.tx?.txID,evidenceId:r.evidence?.evidenceId,signers:r.evidence?.signers,expected:r.evidence?.expected,preflight:r.submitPreflight??r.preflight??null,relay:r.tx?this.#summary(r.tx.txID):null})),
    chains:Object.entries(this.#state.chains).map(([chainId,c])=>({chainId,...copy(c),requestIds:c.steps.map((_,i)=>`${chainId}-${i}`)}))};}
  #summary(id){const r=this.#relay.status(id);return r?{state:r.state,attempts:r.attempts,lastError:r.lastError??null,receipt:r.receipt??null}:null;}
  #payment(step) {
    check(this.#assets().includes(step.asset),'Unsupported asset');
    if(step.asset==='PERMISSION'){
      check(step.to===undefined&&step.amount===undefined,'Permission request takes no recipient or amount');
      return {asset:'PERMISSION',target:hash(this.#policy.permissionTarget)};
    }
    check(typeof step.amount==='string'&&/^[1-9][0-9]{0,15}$/.test(step.amount),'Amount must be integer base units');
    const payment={asset:step.asset,to:address(step.to),amount:step.amount};
    check(this.#policy.recipients.includes(payment.to),'Recipient not whitelisted');
    check(BigInt(payment.amount)<=BigInt(step.asset==='TRX'?this.#policy.maxTrxSun:this.#policy.maxUsdtUnits),'Amount exceeds policy');
    return payment;
  }
  // Runs at build time and again immediately before every submission.
  async #preflight(payment) {
    check(await this.#node.identity()===NILE_GENESIS,'Wrong network');
    const account=await this.#node.account(this.#policy.account);
    let required=BigInt(this.#policy.maxFeeSun)+(payment.asset==='TRX'?BigInt(payment.amount):0n),permissionFeeSun=null;
    if(payment.asset==='PERMISSION') {
      const fee=(await this.#node.parameters()).chainParameter?.find(p=>p.key==='getUpdateAccountPermissionFee')?.value;
      check(Number.isSafeInteger(fee)&&fee>=0,'Permission update fee unavailable');
      permissionFeeSun=fee;required+=BigInt(fee);
    }
    const balance=account.balance??0;
    check(Number.isSafeInteger(balance)&&BigInt(balance)>=required,'Insufficient TRX balance for conservative local budget');
    return {balanceSun:balance,requiredSun:String(required),permissionFeeSun,checkedAt:this.#now()};
  }
  async #sign(requestId,payment) {
    let record=this.#state.requests[requestId];
    if(record){check(hash(record.payment)===hash(payment),'Request ID payment differs');if(record.evidence)return record;}
    else {
      check(this.#policy.expiresAt>this.#now(),'Policy expired');
      check(Object.keys(this.#state.requests).length<this.#policy.maxSignatures,'Request quota exhausted');
      record={payment,state:'building'};this.#state.requests[requestId]=record;this.#save();
    }
    if(!record.tx){
      record.preflight=await this.#preflight(payment);
      if(payment.asset==='USDT') {
        const token=await this.#node.tokenState(this.#policy.account);
        check(BigInt(token.balanceOf)>=BigInt(payment.amount),'Insufficient USDT balance');
        await this.#node.simulateUsdt(this.#policy.account,payment.to,Number(payment.amount));
        record.tx=await this.#node.buildUsdt(this.#policy.account,payment.to,Number(payment.amount),this.#policy.maxFeeSun-this.#policy.reservedFeeSun);
      }else if(payment.asset==='PERMISSION') {
        const before=snapshot(await this.#node.solidAccount(this.#policy.account),this.#policy.account);
        record.expected={type:'AccountPermissionUpdateContract',value:{owner_address:this.#policy.account,...restriction(before,this.#policy.permissionTarget,this.#policy.account)}};
        record.tx=await this.#node.build(record.expected.type,record.expected.value);
      }else record.tx=await this.#node.build('TransferContract',{owner_address:this.#policy.account,to_address:payment.to,amount:Number(payment.amount)});
      record.state='ready-to-sign';this.#save();
    }
    const expected=record.expected??(payment.asset==='TRX'?{type:'TransferContract',value:{owner_address:this.#policy.account,to_address:payment.to,amount:Number(payment.amount)}}
      :{type:'TriggerSmartContract',feeLimit:this.#policy.maxFeeSun-this.#policy.reservedFeeSun,value:{owner_address:this.#policy.account,contract_address:NILE_USDT_HEX,data:transferData(payment.to,payment.amount),call_value:0}});
    validateTx(record.tx,expected,this.#now());
    record.evidence=await this.#signer.sign({requestId,tx:record.tx});
    record.state='signed';this.#save();return record;
  }
  async #submit(record) {
    const txID=record.tx.txID;
    if(record.state==='signed'){
      record.submitPreflight=await this.#preflight(record.payment);
      await this.#relay.enqueue({tx:record.evidence.signed,expected:record.evidence.expected,confirmation:relayConfirmation(txID,record.evidence.expected)});
      record.state='confirmed';this.#save();
    }
    // A relay entry already past 'queued' (submission-unknown, pending, ...) is returned unchanged, never resent.
    if(record.state==='confirmed'){await this.#relay.dispatch(txID,dispatchConfirmation(txID));record.state='submitted';this.#save();}
  }
  async #reconcile(record) {
    if(record.state!=='submitted')return;
    const result=await this.#relay.reconcile(record.tx.txID);
    if(result.state==='verified'){
      if(record.payment.asset==='USDT'){
        try{requireTokenTransfer(result.receipt.log,{owner:this.#policy.account,to:record.payment.to,amount:BigInt(record.payment.amount)});}
        catch{record.state='readback-mismatch';this.#save();return;}
      }
      record.state='verified';this.#save();
    }else if(result.state==='failed'){record.state='failed';this.#save();}
  }
  request(body){return this.#exclusive(async()=>{
    keys(body,['requestId','asset','to','amount'],['requestId','asset']);
    check(validRequestId(body.requestId),'Invalid request ID');
    const record=await this.#sign(body.requestId,this.#payment(body));
    if(this.#auto)await this.#submit(record);
    return this.view();
  });}
  confirm(body){return this.#exclusive(async()=>{
    keys(body,['requestId','txID','confirmation']);const record=this.#state.requests[body.requestId];
    check(record?.evidence&&record.tx.txID===body.txID,'No matching signed transaction');
    check(body.confirmation===dispatchConfirmation(body.txID),'Explicit transaction submission confirmation required');
    await this.#submit(record);return this.view();
  });}
  reconcile(body){return this.#exclusive(async()=>{
    keys(body,['requestId']);const record=this.#state.requests[body.requestId];check(record?.tx,'Unknown request');
    await this.#reconcile(record);return this.view();
  });}
  // Steps run strictly in order: each is built only after the previous one is verified by solid readback.
  chain(body){return this.#exclusive(async()=>{
    check(this.#auto,'Automatic submission is disabled');
    keys(body,['chainId','steps']);
    check(typeof body.chainId==='string'&&/^[a-zA-Z0-9_-]{8,60}$/.test(body.chainId),'Invalid chain ID');
    check(Array.isArray(body.steps)&&body.steps.length>0&&body.steps.length<=MAX_CHAIN_STEPS,'Invalid chain steps');
    const steps=body.steps.map(step=>{keys(step,['asset','to','amount'],['asset']);return this.#payment(step);});
    check(steps.filter(s=>s.asset==='PERMISSION').length<=1,'At most one permission update per chain');
    const old=this.#state.chains[body.chainId];
    if(old)check(hash(old.steps)===hash(steps),'Chain ID steps differ');
    else {
      check(this.#policy.expiresAt>this.#now(),'Policy expired');
      check(steps.every((_,i)=>!this.#state.requests[`${body.chainId}-${i}`]),'Chain request IDs already used');
      check(Object.keys(this.#state.requests).length+steps.length<=this.#policy.maxSignatures,'Request quota exhausted');
      this.#state.chains[body.chainId]={steps,state:'running',current:0,errors:0,createdAt:this.#now()};this.#save();
    }
    this.#schedule(body.chainId,0);
    return this.view();
  });}
  advance(body){return this.#exclusive(async()=>{
    keys(body,['chainId']);check(this.#state.chains[body.chainId],'Unknown chain');
    await this.#advance(body.chainId);return this.view();
  });}
  async #advance(chainId) {
    const chain=this.#state.chains[chainId];
    if(chain.state!=='running')return false;
    const current=chain.current;
    try {
      const record=await this.#sign(`${chainId}-${current}`,chain.steps[current]);
      await this.#submit(record);
      await this.#reconcile(record);
      chain.errors=0;delete chain.lastError;
      if(record.state==='verified'){chain.current++;if(chain.current===chain.steps.length){chain.state='completed';chain.completedAt=this.#now();}}
      else if(record.state==='failed'||record.state==='readback-mismatch'){chain.state='stopped';chain.reason=`Step ${current} ${record.state}`;}
      else if(this.#now()>record.tx.raw_data.expiration+EXPIRY_SETTLEMENT_MS){chain.state='stopped';chain.reason=`Step ${current} not solid after expiry; reconcile manually, never resent`;}
    }catch(error){
      chain.errors++;chain.lastError=String(error);
      if(chain.errors>=MAX_CHAIN_ERRORS){chain.state='stopped';chain.reason=`Step ${current} failed repeatedly: ${chain.lastError}`;}
    }
    this.#save();return chain.current!==current;
  }
  #schedule(chainId,delay) {
    if(this.#closed||this.#timers.has(chainId))return;
    this.#timers.set(chainId,setTimeout(()=>{this.#timers.delete(chainId);void this.#tick(chainId);},delay));
  }
  async #tick(chainId) {
    if(this.#closed)return;
    let progressed=false;
    try{progressed=await this.#exclusive(()=>this.#advance(chainId));}
    catch{if(this.#fault)return;}
    if(this.#state.chains[chainId]?.state==='running')this.#schedule(chainId,progressed?0:this.#pollMs);
  }
  // Host calls this after construction to resume running chains from the journal.
  start(){check(this.#auto,'Automatic submission is disabled');for(const [id,c]of Object.entries(this.#state.chains))if(c.state==='running')this.#schedule(id,0);}
  close(){
    this.#closed=true;for(const timer of this.#timers.values())clearTimeout(timer);this.#timers.clear();
    check(!this.#busy,'Workflow busy');this.#journal.close();
  }
}
