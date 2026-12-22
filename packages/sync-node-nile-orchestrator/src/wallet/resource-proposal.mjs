import { summarizeUnsigned, toHexAddress } from './capability-flow.mjs';

// Sign-only resource proposals. They do not share state with NileFlow or the TRX / permission / 1 USDT trial.
// Confirmation strings start with RESOURCE-SIGN. broadcast() is present so a caller cannot miss that it is closed.
const KINDS = Object.freeze({
  freeze: Object.freeze({ type:'FreezeBalanceV2Contract', builder:'freezeBalanceV2', needsRecipient:false }),
  unfreeze: Object.freeze({ type:'UnfreezeBalanceV2Contract', builder:'unfreezeBalanceV2', needsRecipient:false }),
  delegate: Object.freeze({ type:'DelegateResourceContract', builder:'delegateResource', needsRecipient:true }),
  undelegate: Object.freeze({ type:'UnDelegateResourceContract', builder:'undelegateResource', needsRecipient:true }),
});
const RESOURCE_CODE = Object.freeze({ BANDWIDTH:0, ENERGY:1 });
const PAYMENT_CONFIRMATION = /^(SIGN|SUBMIT|BROADCAST|RELAY|EVIDENCE)(\s|$)/;

export const RESOURCE_KINDS = Object.freeze(Object.keys(KINDS));

const positiveInteger = (value, name, min = 1, max = Number.MAX_SAFE_INTEGER) => {
  if (typeof value !== 'string' || !/^[1-9][0-9]{0,15}$/.test(value) || Number(value) < min || Number(value) > max) throw Error(`${name} 必须是 ${min}–${max} 的整数`);
  return Number(value);
};
const resourceMatches = (value, resource) => value === resource || value === RESOURCE_CODE[resource];
const amountOf = (kind, value) => kind === 'freeze' ? value?.frozen_balance : kind === 'unfreeze' ? value?.unfreeze_balance : value?.balance;

function readParams(tronWeb, account, kind, params = {}) {
  if (params.confirmed !== true) throw Error('请先确认资源提案参数');
  if (!['ENERGY', 'BANDWIDTH'].includes(params.resource)) throw Error('资源类型只能是 ENERGY 或 BANDWIDTH');
  const resourceAmountSun = positiveInteger(params.resourceAmountSun, '资源数量（SUN）', 1000000);
  const recipient = KINDS[kind].needsRecipient ? toHexAddress(tronWeb, params.recipient) : null;
  if (KINDS[kind].needsRecipient && (!recipient || recipient === account)) throw Error('代理地址必须是不同于当前账户的有效 TRON 地址');
  return { resource:params.resource, resourceAmountSun, recipient };
}

function callBuilder(builder, kind, account, body) {
  if (kind === 'freeze') return builder.freezeBalanceV2(body.resourceAmountSun, body.resource, account);
  if (kind === 'unfreeze') return builder.unfreezeBalanceV2(body.resourceAmountSun, body.resource, account);
  if (kind === 'delegate') return builder.delegateResource(body.resourceAmountSun, body.recipient, body.resource, account, false);
  return builder.undelegateResource(body.resourceAmountSun, body.recipient, body.resource, account);
}

function assertBody(kind, parameter, account, params, tronWeb) {
  const amount = amountOf(kind, parameter);
  if (Number(amount) !== params.resourceAmountSun) throw Error('构造结果的数量与提案不一致');
  if (!resourceMatches(parameter?.resource, params.resource)) throw Error('构造结果的资源类型与提案不一致');
  if (!KINDS[kind].needsRecipient) return;
  const receiver = toHexAddress(tronWeb, parameter?.receiver_address ?? parameter?.receiverAddress);
  if (receiver !== params.recipient || receiver === account) throw Error('构造结果的代理地址与提案不一致');
  if (parameter?.lock === true) throw Error('资源提案不锁定代理');
}

function abortError(signal) { return signal?.reason instanceof Error ? signal.reason : Error('Aborted'); }
function withTimeout(promise, ms, signal) {
  if (signal?.aborted) return Promise.reject(abortError(signal));
  return new Promise((resolve, reject) => {
    let timer = null;
    const onAbort = () => finish(() => reject(abortError(signal)));
    const finish = fn => { clearTimeout(timer); signal?.removeEventListener('abort', onAbort); fn(); };
    timer = setTimeout(() => finish(() => reject(Error(`Wallet call timed out after ${ms} ms`))), ms);
    signal?.addEventListener('abort', onAbort, { once:true });
    Promise.resolve(promise).then(v => finish(() => resolve(v)), e => finish(() => reject(e)));
  });
}

function viewOf(slot) {
  if (!slot) return { path:'resource-proposal', state:'idle', broadcastEnabled:false, separateFrom:['qr-trx', 'permission-tightening', 'nile-usdt'] };
  const { tx, ...rest } = slot;
  return { ...rest, path:'resource-proposal', broadcastEnabled:false, separateFrom:['qr-trx', 'permission-tightening', 'nile-usdt'],
    tx: tx ? { txID:tx.txID, raw_data:tx.raw_data } : null };
}

export class ResourceProposal {
  #slot = null;
  #busy = false;
  status() { return structuredClone(viewOf(this.#slot)); }
  cancel() {
    if (this.#busy || this.#slot?.state === 'signing') throw Error('签名进行中，不能取消');
    if (!this.#slot || this.#slot.state === 'idle') throw Error('没有可取消的资源提案');
    const kind = this.#slot.kind;
    this.#slot = { kind, state:'cancelled', confirmation:null, tx:null, txID:null };
    return this.status();
  }
  async prepare({ kind, tronWeb, account, params } = {}) {
    if (this.#busy || this.#slot?.state === 'signing') throw Error('签名进行中');
    if (this.#slot?.state === 'signed') throw Error('已签名的资源提案还在；先取消再生成下一笔');
    const spec = KINDS[kind];
    if (!spec) throw Error('资源提案只接受质押、解锁、代理和回收');
    if (!/^41[0-9a-f]{40}$/.test(account ?? '')) throw Error('需要已连接的 hex 账户');
    const body = readParams(tronWeb, account, kind, params);
    const builder = tronWeb?.transactionBuilder;
    if (typeof builder?.[spec.builder] !== 'function') throw Error(`钱包不能构造 ${spec.builder}`);
    const tx = await callBuilder(builder, kind, account, body);
    const summary = summarizeUnsigned(tronWeb, tx, spec.type, account);
    if (!summary.ok) throw Error(summary.reason);
    assertBody(kind, summary.summary.parameter, account, body, tronWeb);
    const txID = summary.summary.txID;
    this.#slot = { kind, type:spec.type, state:'preview', owner:account, params:body, txID, tx:structuredClone(tx),
      confirmation:`RESOURCE-SIGN ${kind} ${txID}`, parameter:structuredClone(summary.summary.parameter) };
    return this.status();
  }
  async sign({ confirmation, wallet, verify, signal, timeoutMs = 120000 } = {}) {
    if (this.#busy) throw Error('签名进行中');
    const slot = this.#slot;
    if (slot?.state !== 'preview') throw Error('请先生成并核对资源提案');
    if (typeof confirmation !== 'string' || PAYMENT_CONFIRMATION.test(confirmation) || confirmation !== slot.confirmation) {
      throw Error('确认串必须是本次资源提案的 RESOURCE-SIGN，不能使用转账、证据或广播确认串');
    }
    if (typeof wallet?.context !== 'function' || typeof wallet?.sign !== 'function') throw Error('需要交易签名通道');
    if (typeof verify !== 'function') throw Error('需要本地签名校验');
    const before = await wallet.context();
    if (before.network !== 'nile' || before.account?.toLowerCase() !== slot.owner) throw Error('钱包账户或网络与资源提案不同');
    this.#busy = true;
    slot.state = 'signing';
    try {
      const signed = await withTimeout(wallet.sign(structuredClone(slot.tx)), timeoutMs, signal);
      if (signed?.txID !== slot.txID) throw Error('钱包改变了资源提案交易');
      const after = await wallet.context();
      if (after.network !== 'nile' || after.account?.toLowerCase() !== slot.owner) throw Error('签名期间钱包账户或网络发生变化');
      const signatureEvidence = await verify({ kind:'transaction', tx:signed });
      if (signatureEvidence?.txID !== slot.txID) throw Error('签名证据与资源提案 txID 不一致');
      slot.state = 'signed';
      slot.signatureEvidence = signatureEvidence;
      return this.status();
    } catch (error) {
      slot.state = 'stopped';
      throw error;
    } finally { this.#busy = false; }
  }
  broadcast() { throw Error('REAL_BROADCAST_DISABLED: resource proposals are sign-only and stay off the TRX, permission, and USDT paths'); }
}
