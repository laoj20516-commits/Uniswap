import { TrialJournal, NileTrialNode } from './nile-transfer-trial.mjs';
import { isSimulationNode, submitSimulation } from './simulation.mjs';
import { validateTx, verifySignature, relayConfirmation, dispatchConfirmation } from './transaction.mjs';
import { address, check, copy, hash, snapshot, NILE_GENESIS } from './policy.mjs';

export { relayConfirmation, dispatchConfirmation };

// Durable queue shared by both relays: explicit per-transaction consent, txID dedup, write-before-submit,
// no automatic resend, and restart recovery by solid readback. The transport is fixed by the subclass.
class TransactionRelay {
  #journal; #node; #submit; #state; #now; #busy=false; #timeout; #mode; #allowedAccount; #dispatchConsent;
  constructor({directory, node, submit, mode, now, timeoutMs, allowedAccount=null, dispatchConsent=false}) {
    check(Number.isSafeInteger(timeoutMs)&&timeoutMs>0,'Invalid timeout');
    this.#node=node; this.#submit=submit; this.#mode=mode; this.#now=now; this.#timeout=timeoutMs;
    this.#allowedAccount=allowedAccount?address(allowedAccount):null; this.#dispatchConsent=dispatchConsent;
    this.#journal=new TrialJournal(directory);
    try {
      this.#state=this.#journal.load() ?? {version:1,mode,entries:{}};
      check(this.#state.version===1&&this.#state.entries,'Invalid relay journal');
      // Journals written before modes existed came from the simulator.
      check((this.#state.mode ?? 'simulation')===mode,`Relay journal belongs to ${this.#state.mode ?? 'simulation'} mode`);
    } catch(error) {this.#journal.close();throw error;}
  }
  get mode() {return this.#mode;}
  status(txID) {return copy(txID ? this.#state.entries[txID] ?? null : this.#state);}
  #save() {this.#journal.save(this.#state);}
  async #exclusive(action) {
    check(!this.#busy,'Relay busy');this.#busy=true;
    try{return await action();}finally{this.#busy=false;}
  }
  async #bounded(action) {
    let timer;
    try {return await Promise.race([Promise.resolve().then(action),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Relay timeout')),this.#timeout);})]);}
    finally {clearTimeout(timer);}
  }
  async #validate(tx,expected) {
    check(await this.#bounded(()=>this.#node.identity())===NILE_GENESIS,'Wrong network');
    validateTx(tx,expected,this.#now());
    const owner=address(tx.raw_data.contract[0].parameter.value.owner_address);
    check(!this.#allowedAccount||owner===this.#allowedAccount,'Transaction owner differs from the relay account');
    const permissions=snapshot(await this.#bounded(()=>this.#node.solidAccount(owner)),owner);
    return verifySignature(tx,permissions.owner);
  }
  enqueue({tx,expected,confirmation}) {return this.#exclusive(async()=>{
    check(tx&&typeof tx.txID==='string'&&/^[a-f0-9]{64}$/.test(tx.txID),'Invalid txID');
    check(confirmation===relayConfirmation(tx.txID,expected),'Explicit transaction and proposal confirmation required');
    const old=this.#state.entries[tx.txID];
    if(old){check(hash(old.expected)===hash(expected)&&hash(old.tx)===hash(tx),'Duplicate txID content differs');return copy(old);}
    const signers=await this.#validate(tx,expected);
    this.#state.entries[tx.txID]={tx:copy(tx),expected:copy(expected),signers,state:'queued',confirmedAt:this.#now(),confirmation,attempts:0};
    this.#save();return this.status(tx.txID);
  });}
  dispatch(txID,confirmation) {return this.#exclusive(async()=>{
    const entry=this.#state.entries[txID];check(entry,'Unknown txID');
    if(entry.state!=='queued')return copy(entry);
    if(this.#dispatchConsent)check(confirmation===dispatchConfirmation(txID),'Explicit broadcast confirmation required');
    await this.#validate(entry.tx,entry.expected);
    // Durable before dispatch: a timeout or restart can never cause automatic resend.
    entry.state='submission-unknown';entry.attempts++;entry.dispatchedAt=this.#now();this.#save();
    try {
      const result=await this.#bounded(()=>this.#submit(copy(entry.tx)));
      check(result?.result===true&&result.txid===txID,'Unexpected relay response');
      entry.state='pending';
    } catch(error) {entry.lastError=String(error);}
    this.#save();return copy(entry);
  });}
  reconcile(txID) {return this.#exclusive(async()=>{
    const entry=this.#state.entries[txID];check(entry,'Unknown txID');
    if(!['pending','submission-unknown'].includes(entry.state))return copy(entry);
    try {
      check(await this.#bounded(()=>this.#node.identity())===NILE_GENESIS,'Wrong network');
      const tx=await this.#bounded(()=>this.#node.transaction(txID));
      const receipt=await this.#bounded(()=>this.#node.receipt(txID));
      const head=await this.#bounded(()=>this.#node.solidHead());
      if(!tx.txID||!receipt.id)return copy(entry);
      check(tx.txID===txID&&receipt.id===txID&&hash(tx.raw_data)===hash(entry.tx.raw_data)&&hash(tx.signature)===hash(entry.tx.signature),'Readback transaction mismatch');
      check(Number.isSafeInteger(receipt.blockNumber)&&receipt.blockNumber>0&&head.block_header?.raw_data?.number>=receipt.blockNumber,'Not solidified');
      entry.state=tx.ret?.[0]?.contractRet==='SUCCESS'?'verified':'failed';
      entry.receipt=copy(receipt);entry.checkedAt=this.#now();delete entry.lastError;
    } catch(error) {entry.lastError=String(error);}
    this.#save();return copy(entry);
  });}
  close(){check(!this.#busy,'Relay busy');this.#journal.close();}
}

// No real transport is accepted. Explicit per-transaction consent is required even in simulation.
export class SimulationRelay extends TransactionRelay {
  constructor({directory, node, now=Date.now, timeoutMs=1000, simulatedAckDelayMs=0}) {
    check(isSimulationNode(node),'SIMULATION_ONLY: real relay transport disabled');
    check(Number.isSafeInteger(simulatedAckDelayMs)&&simulatedAckDelayMs>=0,'Invalid simulated delay');
    const submit=async tx=>{
      const response=submitSimulation(node,tx);
      if(simulatedAckDelayMs)await new Promise(resolve=>setTimeout(resolve,simulatedAckDelayMs));
      return response;
    };
    super({directory, node, submit, mode:'simulation', now, timeoutMs});
  }
}

// Real Nile broadcast through the fixed-origin NileTrialNode only. Off unless the host passes the explicit flag;
// every transaction needs both the RELAY (proposal-bound) and BROADCAST confirmations.
export class NileRelay extends TransactionRelay {
  constructor({directory, node, enableRealBroadcast=false, allowedAccount, now=Date.now, timeoutMs=15000}) {
    check(enableRealBroadcast===true,'REAL_BROADCAST_DISABLED: explicit startup flag required');
    check(node instanceof NileTrialNode&&!isSimulationNode(node),'NileRelay requires the fixed-origin NileTrialNode');
    check(typeof allowedAccount==='string','NileRelay requires a pinned account');
    super({directory, node, submit:tx=>node.submitTrial(tx), mode:'nile', now, timeoutMs, allowedAccount, dispatchConsent:true});
  }
}
