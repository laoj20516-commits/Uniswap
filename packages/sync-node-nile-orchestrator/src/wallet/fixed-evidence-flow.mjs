import { capability } from './catalog.mjs';
import { consoleMessage, consoleTypedData, requestUserAction, toHexAddress } from './capability-flow.mjs';
import { NILE_USDT } from '../constants.mjs';

// Independent evidence slots. Each capability keeps its own preview and confirmation.
// Confirmation strings start with EVIDENCE so they cannot satisfy NileFlow, the TRX/USDT/permission
// trial, or a resource proposal. Nothing here broadcasts or routes a signer.
const SPECS = Object.freeze({
  'tronWeb.trx.signMessageV2': Object.freeze({ kind:'message', channel:'provider' }),
  'adapter.signMessage': Object.freeze({ kind:'message', channel:'adapter' }),
  'tronWeb.trx.signTypedData': Object.freeze({ kind:'typed-data', channel:'provider' }),
  'adapter.signTypedData': Object.freeze({ kind:'typed-data', channel:'adapter' }),
  'rpc.wallet_watchAsset': Object.freeze({ kind:'watch-asset', channel:'provider' }),
  'tronWeb.trx.multiSign': Object.freeze({ kind:'multisign', channel:'provider' }),
  'adapter.multiSign': Object.freeze({ kind:'multisign', channel:'adapter' }),
});

export const FIXED_EVIDENCE_IDS = Object.freeze(Object.keys(SPECS));
export const WATCH_ASSET_PARAMS = Object.freeze({ type:'trc20', options:Object.freeze({ address:NILE_USDT }) });

const PAYMENT_CONFIRMATION = /^(SIGN|SUBMIT|BROADCAST|RELAY|RESOURCE-SIGN)(\s|$)/;
const canonical = value => JSON.stringify(value, (_, v) => v && typeof v === 'object' && !Array.isArray(v)
  ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b))) : v);

export async function contentDigest(value) {
  const text = typeof value === 'string' ? value : canonical(value);
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

export async function evidenceConfirmation(kind, content) {
  if (kind === 'multisign') {
    if (typeof content !== 'string' || !/^[0-9a-f]{64}$/.test(content)) throw Error('multisign 确认必须绑定预览 txID');
    return `EVIDENCE multisign ${content}`;
  }
  if (!['message', 'typed-data', 'watch-asset'].includes(kind)) throw Error(`未知证据类型 ${String(kind)}`);
  return `EVIDENCE ${kind} ${await contentDigest(content)}`;
}

function specOf(id) {
  const spec = SPECS[id];
  if (!spec) throw Error(`${id} 没有独立的证据编排`);
  capability(id);
  return spec;
}

function hexAccount(account) {
  if (!/^41[0-9a-f]{40}$/.test(account ?? '')) throw Error('需要已连接的 hex 账户');
  return account.toLowerCase();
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

const verified = (id, evidence) => ({ id, outcome:'verified', evidence });
const mismatch = (id, evidence) => ({ id, outcome:'mismatch', evidence });
const errored = (id, error) => ({ id, outcome:'error', evidence:String(error?.message ?? error).slice(0, 300) });

export class FixedEvidenceOrchestrator {
  #slots = new Map();
  status(id) {
    specOf(id);
    const slot = this.#slots.get(id);
    if (!slot) return { id, path:'fixed-evidence', state:'idle', broadcastEnabled:false };
    return { id, path:'fixed-evidence', kind:slot.kind, channel:slot.channel, state:slot.state, confirmation:slot.confirmation,
      display:slot.display, txID:slot.txID ?? null, broadcastEnabled:false };
  }
  cancel(id) {
    const slot = this.#slots.get(id);
    if (!slot || slot.state === 'signing') throw Error('没有可取消的证据编排');
    this.#slots.delete(id);
    return this.status(id);
  }
  async prepare(id, ctx = {}) {
    const spec = specOf(id);
    const current = this.#slots.get(id);
    if (current?.state === 'signing') throw Error('钱包请求进行中');
    const account = hexAccount(ctx.account);
    const built = await buildPayload(id, spec, account, ctx);
    const slot = { ...spec, ...built, account, state:'preview' };
    this.#slots.set(id, slot);
    return this.status(id);
  }
  async commit(id, confirmation, ctx = {}) {
    const slot = this.#slots.get(id);
    if (!slot || slot.state !== 'preview') throw Error('请先编排并核对当前内容');
    if (typeof confirmation !== 'string' || PAYMENT_CONFIRMATION.test(confirmation) || confirmation !== slot.confirmation) {
      throw Error('确认串必须与本次证据内容一致，且不能使用转账、资源提案或广播确认串');
    }
    if (hexAccount(ctx.account) !== slot.account) throw Error('账户已变化，请重新编排');
    slot.state = 'signing';
    try {
      const result = await execute(id, slot, ctx);
      slot.state = result.outcome === 'error' ? 'stopped' : 'evidenced';
      slot.result = result;
      return result;
    } catch (error) {
      slot.state = 'stopped';
      throw error;
    }
  }
  broadcast() { throw Error('REAL_BROADCAST_DISABLED: evidence orchestration stores a result and never broadcasts'); }
}

async function buildPayload(id, spec, account, ctx) {
  if (spec.kind === 'message') {
    const message = consoleMessage(account, ctx.nonce);
    return { confirmation:await evidenceConfirmation('message', message), display:message, nonce:ctx.nonce, message };
  }
  if (spec.kind === 'typed-data') {
    const typed = consoleTypedData(account, ctx.nonce);
    return { confirmation:await evidenceConfirmation('typed-data', typed), display:JSON.stringify(typed, null, 2), nonce:ctx.nonce, typed };
  }
  if (spec.kind === 'watch-asset') {
    const params = WATCH_ASSET_PARAMS;
    return { confirmation:await evidenceConfirmation('watch-asset', params), display:JSON.stringify(params, null, 2), params };
  }
  const tronWeb = ctx.tronWeb;
  const recipient = toHexAddress(tronWeb, ctx.recipient);
  if (!recipient || recipient === account) throw Error('multiSign 测试需要不同于当前账户的地址');
  const live = await tronWeb.trx.getAccount(account);
  const permissionId = live?.active_permission?.[0]?.id;
  if (!Number.isSafeInteger(permissionId) || permissionId < 2) throw Error('当前账户没有可用的 active 权限');
  const tx = await tronWeb.transactionBuilder.sendTrx(recipient, 1, account);
  const txID = tx?.txID;
  if (typeof txID !== 'string' || !/^[0-9a-f]{64}$/.test(txID)) throw Error('multiSign 预览缺少 txID');
  if (tx.signature?.length) throw Error('multiSign 预览不能带签名');
  const owner = toHexAddress(tronWeb, tx.raw_data?.contract?.[0]?.parameter?.value?.owner_address);
  if (owner !== account) throw Error('multiSign 预览的 owner 不是当前账户');
  const amount = tx.raw_data.contract[0].parameter.value.amount;
  if (Number(amount) !== 1) throw Error('multiSign 预览必须是 1 SUN');
  const display = JSON.stringify({ permissionId, tx:{ txID, raw_data:tx.raw_data } }, null, 2);
  return { confirmation:await evidenceConfirmation('multisign', txID), display, tx:structuredClone(tx), txID, permissionId, recipient };
}

async function execute(id, slot, ctx) {
  if (slot.kind === 'multisign') return signMulti(id, slot, ctx);
  return requestUserAction(id, {
    provider:ctx.provider, tronWeb:ctx.tronWeb, adapter:ctx.adapter, account:slot.account, nonce:slot.nonce,
    verify:ctx.verify, signal:ctx.signal, timeoutMs:ctx.timeoutMs, readNetwork:ctx.readNetwork,
  });
}

async function signMulti(id, slot, ctx) {
  if (typeof ctx.verify !== 'function') throw Error('Local signature verifier required');
  const call = slot.channel === 'provider'
    ? () => ctx.tronWeb.trx.multiSign(structuredClone(slot.tx), undefined, slot.permissionId)
    : () => ctx.adapter.multiSign(structuredClone(slot.tx), { permissionId:slot.permissionId });
  let signed;
  try { signed = await withTimeout(call(), ctx.timeoutMs ?? 120000, ctx.signal); }
  catch (error) {
    if (ctx.signal?.aborted) throw abortError(ctx.signal);
    return errored(id, error);
  }
  const preview = slot.tx.raw_data.contract[0].parameter.value;
  const signedContract = signed?.raw_data?.contract?.[0];
  const signedValue = signedContract?.parameter?.value;
  const sameTransfer = signedContract?.type === 'TransferContract' && Number(signedValue?.amount) === 1
    && String(signedValue?.owner_address).toLowerCase() === String(preview.owner_address).toLowerCase()
    && String(signedValue?.to_address).toLowerCase() === String(preview.to_address).toLowerCase();
  if (!sameTransfer) return mismatch(id, '签名交易与 1 SUN 预览不一致');
  const v = await ctx.verify({ kind:'transaction', tx:signed });
  return v.matches !== false && v.permissionId === slot.permissionId && v.signers?.includes(slot.account)
    ? verified(id, `multiSign 使用 active 权限 #${slot.permissionId} 签名预览 ${slot.txID}，恢复签名者 ${v.signers.join(',')}；签名仅存本地，未广播`)
    : mismatch(id, `恢复签名者 ${(v.signers ?? []).join(',')}，Permission_id ${v.permissionId}`);
}
