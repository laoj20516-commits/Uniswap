import { NILE_GENESIS, parseQR, address, snapshot, restriction, hash, copy, check } from './policy.mjs';
import { validateTx, verifySignature } from './transaction.mjs';
import { submitSimulation, isSimulationNode } from './simulation.mjs';

export class NileFlow {
  #node; #wallet; #now; #qr; #owner; #stages = []; #audit = []; #busy = false;
  constructor({node, wallet, account, qr, now = Date.now}) {
    this.#node = node; this.#wallet = wallet; this.#owner = address(account); this.#now = now;
    this.#qr = parseQR(qr, now());
    this.#log('qr-preview', {network:'nile', atomic:false, from:this.#owner, ...this.#qr});
  }
  #log(event, data) {
    const row = {sequence:this.#audit.length, time:this.#now(), event, data:copy(data), previous:this.#audit.at(-1)?.hash ?? null};
    this.#audit.push({...row, hash:hash(row)});
  }
  audit() { return copy(this.#audit); }
  status() { return this.#stages.map(s => ({id:s.id, kind:s.kind, state:s.state, txID:s.tx.txID})); }
  async #exclusive(fn) {
    check(!this.#busy, 'Another operation is in progress'); this.#busy = true;
    try { return await fn(); } finally { this.#busy = false; }
  }
  #fresh() { check(this.#now() < this.#qr.expiresAt, 'QR expired'); }
  async #context() {
    check(await this.#node.identity() === NILE_GENESIS, 'Wrong network');
    const w = await this.#wallet.context();
    check(w.network === 'nile' && address(w.account) === this.#owner, 'Wallet account/network changed');
    const current = snapshot(await this.#node.account(this.#owner), this.#owner);
    // v1 supports owner-single-signature only; no partial-signature collector.
    check(current.owner.threshold === 1 && current.owner.keys.length === 1 && current.owner.keys[0].address === this.#owner, 'Owner multisig/delegated signing unsupported in v1');
    return current;
  }
  proposePermissions(target) { return this.#exclusive(() => this.#propose('permission', target)); }
  proposeTransfer() { return this.#exclusive(() => this.#propose('transfer')); }
  async #propose(kind, target) {
    this.#fresh();
    check(this.#stages.every(s => s.state === 'verified'), 'Previous stage must be solidly verified');
    check(!this.#stages.some(s => s.kind === kind) && !this.#stages.some(s => s.kind === 'transfer'), 'Stage order/replay prohibited');
    const before = await this.#context();
    const after = kind === 'permission' ? restriction(before, target, this.#owner) : null;
    const type = after ? 'AccountPermissionUpdateContract' : 'TransferContract';
    const value = after ? {owner_address:this.#owner, ...after} : {owner_address:this.#owner, to_address:this.#qr.to, amount:Number(this.#qr.amountSun)};
    const fee = await this.#node.feeQuote();
    const tx = copy(await this.#node.build(type, value));
    check(!tx.signature?.length, 'Node returned signed transaction');
    const builtAt = this.#now(); validateTx(tx, {type, value}, builtAt);
    this.#fresh();
    const proposal = {network:'nile', genesis:NILE_GENESIS, atomic:false, executionMode:isSimulationNode(this.#node) ? 'simulation' : 'read-build-sign-only', kind, requestId:this.#qr.requestId,
      warning:'NON_ATOMIC: permission changes persist if the later transfer fails. No automatic rollback.',
      fee, before, after, expected:{type, value}, tx, expiresAt:Math.min(tx.raw_data.expiration, this.#qr.expiresAt)};
    const id = hash(proposal);
    this.#stages.push({id, proposal:copy(proposal), kind, before, after, tx, builtAt, state:'preview'});
    this.#log('proposal', {id, proposal});
    return {id, proposal:copy(proposal), signConfirmation:`SIGN ${kind} ${id}`};
  }
  #stage(id, state) {
    const s = this.#stages.find(s => s.id === id);
    check(s && s.state === state, 'Stage unavailable or already consumed'); return s;
  }
  async #unchanged(s) {
    this.#fresh(); check(this.#now() < s.proposal.expiresAt, 'Transaction proposal expired');
    check(hash(await this.#context()) === hash(s.before), 'Permissions changed; stop and create a new flow');
  }
  sign(id, confirmation) { return this.#exclusive(async () => {
    const s = this.#stage(id, 'preview');
    check(confirmation === `SIGN ${s.kind} ${id}`, 'Explicit proposal-specific sign confirmation required');
    try {
      await this.#unchanged(s); s.state = 'signing'; this.#log('sign-confirmed', {id});
      const signed = copy(await this.#wallet.sign(copy(s.tx)));
      await this.#unchanged(s);
      validateTx(signed, s.proposal.expected, this.#now());
      check(signed.txID === s.tx.txID && hash(signed.raw_data) === hash(s.tx.raw_data), 'Wallet changed transaction');
      verifySignature(signed, s.before.owner); s.signed = signed; s.state = 'signed';
      this.#log('signed', {id, txID:s.tx.txID});
      return {txID:s.tx.txID, submitConfirmation:`SUBMIT ${s.kind} ${id}`, realBroadcastEnabled:false};
    } catch(e) { s.state = 'stopped'; this.#log('stopped', {id, reason:String(e)}); throw e; }
  }); }
  submit(id, confirmation) { return this.#exclusive(async () => {
    const s = this.#stage(id, 'signed');
    check(confirmation === `SUBMIT ${s.kind} ${id}`, 'Explicit submit confirmation required');
    try {
      await this.#unchanged(s);
      validateTx(s.signed, s.proposal.expected, this.#now()); verifySignature(s.signed, s.before.owner);
      // Mark unknown BEFORE I/O. Neither timeouts nor errors may trigger another submission.
      s.state = 'submission-unknown'; this.#log('submit-confirmed', {id, txID:s.tx.txID});
      const result = submitSimulation(this.#node, copy(s.signed));
      check(result.result === true && result.txid === s.tx.txID, 'Submission rejected or identity mismatch');
      s.state = 'pending'; this.#log('submitted', {id, txID:s.tx.txID}); return this.status();
    } catch(e) { this.#log('submission-stopped-no-retry', {id, reason:String(e)}); throw e; }
  }); }
  reconcile(id) { return this.#exclusive(async () => {
    const s = this.#stages.find(s => s.id === id);
    check(s && ['pending','submission-unknown'].includes(s.state), 'Nothing to reconcile');
    check(await this.#node.identity() === NILE_GENESIS, 'Wrong network');
    const tx = await this.#node.transaction(s.tx.txID);
    const receipt = await this.#node.receipt(s.tx.txID);
    if (!tx?.txID || !receipt?.id) { this.#log('pending-solid-readback', {id}); return {verified:false}; }
    check(tx.txID === s.tx.txID && receipt.id === s.tx.txID, 'Readback txID mismatch');
    validateTx(tx, s.proposal.expected, s.builtAt);
    check(hash(tx.raw_data) === hash(s.tx.raw_data), 'Readback body mismatch'); verifySignature(tx, s.before.owner);
    const head = await this.#node.solidHead();
    check(Number.isSafeInteger(receipt.blockNumber) && receipt.blockNumber > 0 && Number.isSafeInteger(head.block_header?.raw_data?.number) && head.block_header.raw_data.number >= receipt.blockNumber, 'Receipt not solid');
    // Native system contracts normally have no receipt.result; do not require a VM-only field.
    check(tx.ret?.length === 1 && tx.ret[0].contractRet === 'SUCCESS' && (receipt.result === undefined || receipt.result === 'SUCESS' || receipt.result === 'SUCCESS') && (!receipt.receipt?.result || receipt.receipt.result === 'SUCCESS'), 'On-chain execution failed');
    if (s.after) check(hash(snapshot(await this.#node.solidAccount(this.#owner), this.#owner)) === hash(s.after), 'Solid permission readback mismatch');
    const simulated = isSimulationNode(this.#node);
    s.state = 'verified'; this.#log('verified', {id, txID:s.tx.txID, block:receipt.blockNumber, fee:receipt.fee ?? 0, simulated});
    return {verified:true, txID:s.tx.txID, atomic:false, simulated};
  }); }
  cancel(id) {
    check(!this.#busy, 'Operation in progress'); const s = this.#stages.find(s => s.id === id);
    check(s && ['preview','signed'].includes(s.state), 'Cannot cancel an in-flight submission');
    s.state = 'cancelled'; delete s.signed; this.#log('cancelled', {id});
  }
}
