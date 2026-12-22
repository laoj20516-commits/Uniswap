import { CAPABILITIES, capability } from './catalog.mjs';
import { AdapterSigner } from './signers.mjs';
import { CHAIN_IDS, NILE_GENESIS, NILE_USDT, NILE_USDT_HEX, NILE_USDT_DEPLOYMENT } from '../constants.mjs';

// Browser-safe per-capability request flow. Every wallet call here is either read-only, an unsigned build,
// or a single user-clicked wallet prompt. Nothing broadcasts; nothing retries after a rejection.
// Outcomes: verified (evidence observed), mismatch (wallet answered with wrong data -> registry "failed"),
// error (threw / declined / node rejected -> registry unchanged), skipped (not applicable).

export const FLOW_MODES = Object.freeze({
  connect:'用户点击连接后请求',
  'auto-read':'连接后自动只读检查',
  event:'自动订阅，实际收到事件才记为已验证',
  build:'按已确认参数构造未签名预览',
  sign:'核对预览并点击后请求钱包签名（不广播）',
  'user-action':'用户点击后请求钱包操作',
  surface:'随其他请求一并验证',
  'broadcast-disabled':'广播固定关闭，不调用',
});

const SURFACE_NOTES = Object.freeze({
  'provider.request':'任一 provider.request 成功返回即验证',
  'provider.on':'收到任一 provider 事件即验证',
  'adapter.on':'收到任一 adapter 事件即验证',
  'provider.removeListener':'页面无法观察移除效果，保持探测结果',
});

function modeOf(c) {
  if (c.effect === 'broadcast') return 'broadcast-disabled';
  if (c.category === 'event' && !c.detectable) return 'event';
  if (c.effect === 'connect') return 'connect';
  if (c.id === 'adapter.disconnect') return 'user-action';
  if (c.effect === 'read') return 'auto-read';
  if (c.effect === 'build') return 'build';
  if (c.policy === 'flow-gated') return 'sign';
  if (['verify-only', 'unsupported-v1', 'user-initiated'].includes(c.policy)) return 'user-action';
  return 'surface';
}

export function flowMode(id) { return modeOf(capability(id)); }
export function flowPlan() {
  return CAPABILITIES.map(c => {
    const mode = modeOf(c);
    return Object.freeze({ id:c.id, layer:c.layer, policy:c.policy, mode, trigger:FLOW_MODES[mode], note:SURFACE_NOTES[c.id] ?? c.note ?? null });
  });
}

const verified = (id, evidence, data) => ({ id, outcome:'verified', evidence, ...(data ? { data } : {}) });
const mismatch = (id, evidence) => ({ id, outcome:'mismatch', evidence });
const errored = (id, error) => ({ id, outcome:'error', evidence:String(error?.message ?? error).slice(0, 300) });
const skipped = (id, evidence) => ({ id, outcome:'skipped', evidence });

function abortError(signal) { return signal?.reason instanceof Error ? signal.reason : Error('Aborted'); }
// Races a wallet promise against a timer and an AbortSignal; the timer and listener are always cleared.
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

export function toHexAddress(tronWeb, value) {
  if (typeof value !== 'string') return null;
  if (/^41[0-9a-fA-F]{40}$/.test(value)) return value.toLowerCase();
  if (typeof tronWeb?.isAddress === 'function' && tronWeb.isAddress(value) && typeof tronWeb.address?.toHex === 'function') {
    return tronWeb.address.toHex(value).toLowerCase();
  }
  return null;
}

const USDT_READ_ABI = Object.freeze([
  { type:'function', name:'symbol', stateMutability:'view', constant:true, inputs:[], outputs:[{ name:'', type:'string' }] },
  { type:'function', name:'balanceOf', stateMutability:'view', constant:true, inputs:[{ name:'who', type:'address' }], outputs:[{ name:'', type:'uint256' }] },
]);

async function runEach(checks, { signal, timeoutMs }) {
  const results = [];
  for (const [id, available, fn] of checks) {
    if (signal?.aborted) throw abortError(signal);
    if (!available) { results.push(skipped(id, '钱包未提供该方法或该层')); continue; }
    try { results.push(await withTimeout(fn(), timeoutMs, signal)); }
    catch (e) { if (signal?.aborted) throw abortError(signal); results.push(errored(id, e)); }
  }
  return results;
}

export async function runReadChecks({ tronWeb, adapter = null, account, signal, timeoutMs = 15000 } = {}) {
  if (!/^41[0-9a-f]{40}$/.test(account ?? '')) throw Error('Connected hex account required');
  const t = tronWeb, trx = t?.trx;
  const has = name => typeof trx?.[name] === 'function';
  const { txID, blockNumber } = NILE_USDT_DEPLOYMENT;
  return runEach([
    ['tronWeb.trx.getBlockByNumber', has('getBlockByNumber'), async () => {
      const id = String((await trx.getBlockByNumber(0))?.blockID ?? '').toLowerCase();
      return id === NILE_GENESIS ? verified('tronWeb.trx.getBlockByNumber', `getBlockByNumber(0) 返回 Nile 创世块 ${id}`) : mismatch('tronWeb.trx.getBlockByNumber', `0 号区块 ${id || '缺失'} 不是 Nile`);
    }],
    ['tronWeb.trx.getAccount', has('getAccount'), async () => {
      const a = await trx.getAccount(account), got = toHexAddress(t, a?.address);
      return got === account ? verified('tronWeb.trx.getAccount', `getAccount 返回 ${account}，type ${a.type ?? 'Normal'}，active 权限 ${a.active_permission?.length ?? 0} 组`)
        : mismatch('tronWeb.trx.getAccount', `getAccount 返回地址 ${got ?? '缺失'}，不是 ${account}`);
    }],
    ['tronWeb.trx.getBalance', has('getBalance'), async () => {
      const b = await trx.getBalance(account);
      return Number.isSafeInteger(b) && b >= 0 ? verified('tronWeb.trx.getBalance', `getBalance 返回 ${b} SUN`) : mismatch('tronWeb.trx.getBalance', `getBalance 返回非法值 ${String(b)}`);
    }],
    ['tronWeb.trx.getAccountResources', has('getAccountResources'), async () => {
      const r = await trx.getAccountResources(account);
      if (!r || typeof r !== 'object' || Array.isArray(r)) return mismatch('tronWeb.trx.getAccountResources', '返回值不是对象');
      const pick = ['freeNetLimit', 'freeNetUsed', 'NetLimit', 'EnergyLimit', 'EnergyUsed'].map(k => `${k}=${r[k] ?? 0}`).join(' ');
      return verified('tronWeb.trx.getAccountResources', `getAccountResources 返回 ${pick}`);
    }],
    ['tronWeb.trx.getChainParameters', has('getChainParameters'), async () => {
      const p = await trx.getChainParameters();
      const fee = Array.isArray(p) ? p.find(x => x?.key === 'getTransactionFee')?.value : undefined;
      return Number.isSafeInteger(fee) && fee > 0 ? verified('tronWeb.trx.getChainParameters', `getChainParameters 返回 ${p.length} 项，getTransactionFee=${fee}`)
        : mismatch('tronWeb.trx.getChainParameters', '缺少 getTransactionFee');
    }],
    ['tronWeb.trx.getTransaction', has('getTransaction'), async () => {
      const tx = await trx.getTransaction(txID);
      return tx?.txID === txID ? verified('tronWeb.trx.getTransaction', `getTransaction 返回已固化的 USDT 部署交易 ${txID}，结果 ${tx.ret?.[0]?.contractRet ?? '未知'}`)
        : mismatch('tronWeb.trx.getTransaction', `返回 txID ${tx?.txID ?? '缺失'}`);
    }],
    ['tronWeb.trx.getTransactionInfo', has('getTransactionInfo'), async () => {
      const info = await trx.getTransactionInfo(txID);
      return info?.id === txID && info.blockNumber === blockNumber ? verified('tronWeb.trx.getTransactionInfo', `getTransactionInfo 返回 ${txID} 位于区块 ${blockNumber}`)
        : mismatch('tronWeb.trx.getTransactionInfo', `返回 id ${info?.id ?? '缺失'}，区块 ${info?.blockNumber ?? '缺失'}`);
    }],
    ['tronWeb.contract', typeof t?.contract === 'function', async () => {
      const c = await t.contract(USDT_READ_ABI, NILE_USDT);
      const symbol = await c.symbol().call(), balance = await c.balanceOf(account).call();
      return symbol === 'USDT' ? verified('tronWeb.contract', `contract().symbol()/balanceOf() 常量调用返回 ${symbol}，余额 ${String(balance)}（最小单位）`)
        : mismatch('tronWeb.contract', `symbol 返回 ${String(symbol)}`);
    }],
    ['adapter.network', adapter?.connected === true && typeof adapter.network === 'function', async () => {
      const n = await adapter.network(), chainId = String(n?.chainId ?? '').toLowerCase();
      return chainId === CHAIN_IDS.nile ? verified('adapter.network', `adapter.network() 返回 chainId ${chainId}`) : mismatch('adapter.network', `chainId ${chainId || '缺失'} 不是 Nile`);
    }],
  ], { signal, timeoutMs });
}

const BUILDS = Object.freeze([
  ['tronWeb.transactionBuilder.sendTrx', 'TransferContract'],
  ['tronWeb.transactionBuilder.triggerSmartContract', 'TriggerSmartContract'],
  ['tronWeb.transactionBuilder.updateAccountPermissions', 'AccountPermissionUpdateContract'],
  ['tronWeb.transactionBuilder.freezeBalanceV2', 'FreezeBalanceV2Contract'],
  ['tronWeb.transactionBuilder.unfreezeBalanceV2', 'UnfreezeBalanceV2Contract'],
  ['tronWeb.transactionBuilder.delegateResource', 'DelegateResourceContract'],
  ['tronWeb.transactionBuilder.undelegateResource', 'UnDelegateResourceContract'],
]);
const positiveInteger = (value, name, min = 1, max = Number.MAX_SAFE_INTEGER) => {
  if (typeof value !== 'string' || !/^[1-9][0-9]{0,15}$/.test(value) || Number(value) < min || Number(value) > max) throw Error(`${name} 必须是 ${min}–${max} 的整数`);
  return Number(value);
};

export function normalizeBuildParams(tronWeb, account, params = {}) {
  if (params.confirmed !== true) throw Error('请先确认构造参数');
  const recipient = toHexAddress(tronWeb, params.recipient);
  if (!recipient || recipient === account) throw Error('收款/代理地址必须是不同于当前账户的有效 TRON 地址');
  if (!['ENERGY', 'BANDWIDTH'].includes(params.resource)) throw Error('资源类型只能是 ENERGY 或 BANDWIDTH');
  return Object.freeze({
    recipient,
    trxAmountSun:positiveInteger(params.trxAmountSun, 'TRX 数量（SUN）'),
    usdtAmount:positiveInteger(params.usdtAmount, 'USDT 数量（最小单位）'),
    resourceAmountSun:positiveInteger(params.resourceAmountSun, '资源数量（SUN）', 1000000),
    feeLimitSun:positiveInteger(params.feeLimitSun, 'fee_limit（SUN）', 1, 1000000000),
    resource:params.resource,
  });
}

const permissionForBuilder = (p, type) => p && ({
  type, ...(p.id !== undefined ? { id:p.id } : {}), permission_name:p.permission_name, threshold:p.threshold,
  keys:(p.keys ?? []).map(k => ({ address:k.address, weight:k.weight })), ...(p.operations ? { operations:p.operations } : {}),
});

export function summarizeUnsigned(tronWeb, tx, expectedType, account) {
  const c = tx?.raw_data?.contract;
  if (!Array.isArray(c) || c.length !== 1) return { ok:false, reason:'交易必须恰好包含一个合约' };
  if (c[0].type !== expectedType) return { ok:false, reason:`合约类型 ${c[0].type}，预期 ${expectedType}` };
  const owner = toHexAddress(tronWeb, c[0].parameter?.value?.owner_address);
  if (owner !== account) return { ok:false, reason:`owner_address ${owner ?? '缺失'} 不是当前账户` };
  if (tx.signature?.length) return { ok:false, reason:'构造结果已带签名' };
  if (typeof tx.txID !== 'string' || !/^[0-9a-f]{64}$/.test(tx.txID)) return { ok:false, reason:'缺少有效 txID' };
  return { ok:true, summary:{ txID:tx.txID, type:expectedType, expiration:tx.raw_data.expiration, parameter:c[0].parameter.value } };
}

export async function buildPreviews({ tronWeb, account, params, signal, timeoutMs = 15000 } = {}) {
  const p = normalizeBuildParams(tronWeb, account, params);
  const tb = tronWeb?.transactionBuilder, has = name => typeof tb?.[name] === 'function';
  const make = (id, type, build) => [id, has(id.split('.').at(-1)), async () => {
    const tx = await build();
    const r = summarizeUnsigned(tronWeb, tx, type, account);
    return r.ok ? verified(id, `构造未签名 ${type}，txID ${r.summary.txID}；未签名、未广播`, { preview:r.summary }) : mismatch(id, r.reason);
  }];
  const builders = {
    'tronWeb.transactionBuilder.sendTrx':() => tb.sendTrx(p.recipient, p.trxAmountSun, account),
    'tronWeb.transactionBuilder.triggerSmartContract':async () => {
      const r = await tb.triggerSmartContract(NILE_USDT_HEX, 'transfer(address,uint256)', { feeLimit:p.feeLimitSun, callValue:0 },
        [{ type:'address', value:p.recipient }, { type:'uint256', value:p.usdtAmount }], account);
      if (r?.result?.result !== true) throw Error('triggerSmartContract 未返回成功结果');
      return r.transaction;
    },
    'tronWeb.transactionBuilder.updateAccountPermissions':async () => {
      const a = await tronWeb.trx.getAccount(account);
      if (!a?.owner_permission || !Array.isArray(a.active_permission)) throw Error('无法读取当前权限');
      // Unchanged current permissions: exercises the builder without proposing any permission change.
      return tb.updateAccountPermissions(account, permissionForBuilder(a.owner_permission, 0), a.witness_permission ? permissionForBuilder(a.witness_permission, 1) : null,
        a.active_permission.map(x => permissionForBuilder(x, 2)));
    },
    'tronWeb.transactionBuilder.freezeBalanceV2':() => tb.freezeBalanceV2(p.resourceAmountSun, p.resource, account),
    'tronWeb.transactionBuilder.unfreezeBalanceV2':() => tb.unfreezeBalanceV2(p.resourceAmountSun, p.resource, account),
    'tronWeb.transactionBuilder.delegateResource':() => tb.delegateResource(p.resourceAmountSun, p.recipient, p.resource, account, false),
    'tronWeb.transactionBuilder.undelegateResource':() => tb.undelegateResource(p.resourceAmountSun, p.recipient, p.resource, account),
  };
  return runEach(BUILDS.map(([id, type]) => make(id, type, builders[id])), { signal, timeoutMs });
}

export function consoleMessage(account, nonce) {
  if (!/^[0-9a-f]{16,64}$/.test(nonce ?? '')) throw Error('nonce required');
  return `SyncNode Nile capability check\naccount ${account}\nnonce ${nonce}\nThis signature grants nothing and is never broadcast.`;
}
export function consoleTypedData(account, nonce) {
  if (!/^[0-9a-f]{16,64}$/.test(nonce ?? '')) throw Error('nonce required');
  return {
    domain:{ name:'SyncNode Capability Check', version:'1', chainId:Number.parseInt(CHAIN_IDS.nile, 16), verifyingContract:`0x${NILE_USDT_HEX.slice(2)}` },
    types:{ CapabilityCheck:[{ name:'account', type:'address' }, { name:'nonce', type:'string' }, { name:'purpose', type:'string' }] },
    message:{ account:`0x${account.slice(2)}`, nonce, purpose:'Nile capability verification only; grants nothing' },
  };
}

const SIGN_FLOW = new Set(['tronWeb.trx.sign', 'adapter.signTransaction']);

// One wallet request per click. ctx.verify is the local server's signature recovery (no storage, no broadcast).
export async function requestUserAction(id, ctx = {}) {
  const c = capability(id);
  if (c.effect === 'broadcast') throw Error('REAL_BROADCAST_DISABLED: broadcast capabilities are never invoked');
  if (SIGN_FLOW.has(id)) throw Error('Use the reviewed preview signing flow for transaction signatures');
  const { provider, tronWeb, adapter, account, verify, signal, timeoutMs = 120000, nonce, recipient, readNetwork } = ctx;
  if (!/^41[0-9a-f]{40}$/.test(account ?? '') && id !== 'rpc.eth_requestAccounts') throw Error('Connected hex account required');
  const once = fn => withTimeout(fn(), timeoutMs, signal).catch(e => { if (signal?.aborted) throw abortError(signal); return errored(id, e); });
  const needVerify = () => { if (typeof verify !== 'function') throw Error('Local signature verifier required'); };
  const multiSignTx = async () => {
    const a = await tronWeb.trx.getAccount(account);
    const permissionId = a?.active_permission?.[0]?.id;
    if (!Number.isSafeInteger(permissionId) || permissionId < 2) throw Error('当前账户没有可用的 active 权限');
    const to = toHexAddress(tronWeb, recipient);
    if (!to || to === account) throw Error('multiSign 测试需要不同于当前账户的地址');
    return { permissionId, tx:await tronWeb.transactionBuilder.sendTrx(to, 1, account) };
  };
  const checkMultiSigned = async (signed, permissionId) => {
    const v = await verify({ kind:'transaction', tx:signed });
    return v.matches !== false && v.permissionId === permissionId && v.signers.includes(account)
      ? verified(id, `multiSign 使用 active 权限 #${permissionId} 签名 1 SUN 预览 ${v.txID}，恢复签名者 ${v.signers.join(',')}；签名仅存本地 cache/signatures，未广播`)
      : mismatch(id, `恢复签名者 ${v.signers.join(',')}，Permission_id ${v.permissionId}`);
  };
  const checkMessage = async (message, signature) => {
    const v = await verify({ kind:'message', message, signature });
    // matches:false means the server's pinned account differs from the connected one.
    return v.matches !== false && v.recovered === account ? verified(id, `消息签名恢复地址 ${v.recovered}（nonce ${nonce}）`) : mismatch(id, `消息签名恢复地址 ${v.recovered}`);
  };
  const checkTyped = async (typed, signature) => {
    const v = await verify({ kind:'typed-data', domain:typed.domain, types:typed.types, value:typed.message, signature, account });
    return v.matches ? verified(id, `TIP-712 签名恢复为当前账户（chainId ${typed.domain.chainId}，nonce ${nonce}）`) : mismatch(id, 'TIP-712 签名未恢复为当前账户');
  };
  switch (id) {
    case 'rpc.eth_requestAccounts': return once(async () => {
      const r = await provider.request({ method:'eth_requestAccounts' });
      return Array.isArray(r) && r.length ? verified(id, `eth_requestAccounts 返回 ${JSON.stringify(r)}`) : mismatch(id, `eth_requestAccounts 返回 ${JSON.stringify(r)}`);
    });
    case 'rpc.wallet_switchEthereumChain': return once(async () => {
      await provider.request({ method:'wallet_switchEthereumChain', params:[{ chainId:CHAIN_IDS.nile }] });
      const net = await readNetwork();
      return net.genesis === NILE_GENESIS ? verified(id, `wallet_switchEthereumChain(${CHAIN_IDS.nile}) 返回，随后读取创世块为 Nile`) : mismatch(id, `切换后创世块 ${net.genesis}`);
    });
    case 'rpc.wallet_watchAsset': return once(async () => {
      const r = await provider.request({ method:'wallet_watchAsset', params:{ type:'trc20', options:{ address:NILE_USDT } } });
      return r === false || r == null ? errored(id, `钱包返回 ${JSON.stringify(r)}（可能已拒绝）`) : verified(id, `wallet_watchAsset(trc20 ${NILE_USDT}) 返回 ${JSON.stringify(r)}`);
    });
    case 'tronWeb.trx.signMessageV2': return once(async () => {
      needVerify(); const message = consoleMessage(account, nonce);
      return checkMessage(message, await tronWeb.trx.signMessageV2(message));
    });
    case 'tronWeb.trx.signTypedData': return once(async () => {
      needVerify(); const typed = consoleTypedData(account, nonce);
      return checkTyped(typed, await tronWeb.trx._signTypedData(typed.domain, typed.types, typed.message));
    });
    case 'tronWeb.trx.multiSign': return once(async () => {
      needVerify(); const { permissionId, tx } = await multiSignTx();
      return checkMultiSigned(await tronWeb.trx.multiSign(tx, undefined, permissionId), permissionId);
    });
    case 'adapter.connect': return once(async () => {
      await adapter.connect();
      const got = toHexAddress(tronWeb, adapter.address);
      return adapter.connected && got === account ? verified(id, `adapter.connect() 后 connected=true，地址 ${adapter.address}`) : mismatch(id, `adapter 地址 ${adapter.address ?? '缺失'}`);
    });
    case 'adapter.disconnect': return once(async () => {
      await adapter.disconnect();
      return adapter.connected === false ? verified(id, 'adapter.disconnect() 后 connected=false') : mismatch(id, 'disconnect 后仍为 connected');
    });
    case 'adapter.switchChain': return once(async () => {
      await adapter.switchChain(CHAIN_IDS.nile);
      const n = await adapter.network(), chainId = String(n?.chainId ?? '').toLowerCase();
      return chainId === CHAIN_IDS.nile ? verified(id, `adapter.switchChain(${CHAIN_IDS.nile}) 返回，network() 为 Nile`) : mismatch(id, `切换后 chainId ${chainId}`);
    });
    case 'adapter.signMessage': return once(async () => {
      needVerify(); const message = consoleMessage(account, nonce);
      return checkMessage(message, await adapter.signMessage(message));
    });
    case 'adapter.signTypedData': return once(async () => {
      needVerify(); const typed = consoleTypedData(account, nonce);
      return checkTyped(typed, await adapter.signTypedData(typed));
    });
    case 'adapter.multiSign': return once(async () => {
      needVerify(); const { permissionId, tx } = await multiSignTx();
      return checkMultiSigned(await adapter.multiSign(tx, { permissionId }), permissionId);
    });
    default: throw Error(`${id} has no console action (mode ${modeOf(c)})`);
  }
}

export const SIGNING_CHANNELS = Object.freeze({
  provider:Object.freeze({ capability:'tronWeb.trx.sign', label:'注入 TronWeb：trx.sign' }),
  adapter:Object.freeze({ capability:'adapter.signTransaction', label:'TronLinkAdapter：signTransaction' }),
});

// The two transaction-signing channels of the reviewed preview flow, both as a {context, sign} wallet with a hex account.
// Neither has a broadcast entry point; the adapter channel never connects implicitly.
export function createSigningChannel(kind, { providerSigner, adapter, tronWeb } = {}) {
  const channel = SIGNING_CHANNELS[kind];
  if (!channel) throw Error(`未知签名通道 ${String(kind)}`);
  if (kind === 'provider') {
    if (typeof providerSigner?.context !== 'function' || typeof providerSigner.sign !== 'function') throw Error('请先连接钱包');
    return Object.freeze({ kind, capability:channel.capability, context:() => providerSigner.context(), sign:tx => providerSigner.sign(tx) });
  }
  if (adapter?.connected !== true) throw Error('TronLinkAdapter 尚未连接：请先在能力表中点击 adapter.connect 的「请求」');
  const signer = new AdapterSigner(adapter);
  const context = async () => {
    const c = await signer.context(), account = toHexAddress(tronWeb, c.account);
    if (!account) throw Error('TronLinkAdapter 返回的地址无效');
    return { ...c, account };
  };
  return Object.freeze({ kind, capability:channel.capability, context, sign:tx => signer.sign(tx) });
}

// Only a server-accepted signature whose stored evidence matches the pinned account counts as verification.
export function signingResult(kind, accepted) {
  const channel = SIGNING_CHANNELS[kind];
  if (!channel) throw Error(`未知签名通道 ${String(kind)}`);
  const e = accepted?.signatureEvidence, txID = accepted?.tx?.txID;
  if (accepted?.state !== 'signed' || accepted.realSignatureVerified !== true || typeof txID !== 'string') {
    return errored(channel.capability, `服务端未接受签名（状态 ${accepted?.state ?? '未知'}）`);
  }
  if (e?.saved !== true || e.txID !== txID) return errored(channel.capability, '签名证据未保存或 txID 不一致');
  if (e.matches !== true) return mismatch(channel.capability, `签名者 ${(e.signers ?? []).join(',')} 不是服务端固定账户 ${e.expectedAccount}`);
  return verified(channel.capability, `${channel.label} 真实签名 txID ${txID}，签名者 ${e.signers.join(',')} 与服务端固定账户一致，证据 ${e.evidenceId}；未广播`);
}

// Writes only observed outcomes. Errors and skips never change the registry.
export function applyResults(registry, key, results, now = Date.now) {
  return results.map(r => {
    const entry = { id:r.id, outcome:r.outcome, evidence:r.evidence, at:now(), applied:false };
    if (!key || !['verified', 'mismatch'].includes(r.outcome)) return entry;
    try { registry.markVerified(key, r.id, { passed:r.outcome === 'verified', evidence:r.evidence, now }); entry.applied = true; }
    catch (e) { entry.note = String(e.message ?? e); }
    return entry;
  });
}

// A successful rpc.* request also proves the provider.request transport.
export function surfaceResults(result) {
  return result.outcome === 'verified' && result.id.startsWith('rpc.')
    ? [result, verified('provider.request', `provider.request 成功返回（${result.id.slice(4)}）`)] : [result];
}

// Events are verified only when actually received. Observations are kept until they land on a present
// capability, so an event that arrives before its layer is inspected (e.g. adapter) is applied after re-inspection.
export function createEventVerifier({ registry, now = Date.now }) {
  let key = null; const observations = []; const log = [];
  const idsFor = e => [`event.${e.source}.${e.type}`, ...(e.source === 'provider' ? ['provider.on'] : e.source === 'adapter' ? ['adapter.on'] : [])]
    .filter(id => { try { capability(id); return true; } catch { return false; } });
  const apply = obs => {
    if (!key) return;
    for (const id of obs.ids.filter(x => !obs.applied.has(x))) {
      const evidence = id.startsWith('event.') ? `${obs.event.source} ${obs.event.type} 于 ${new Date(obs.at).toISOString()} 实际收到 ${JSON.stringify(obs.event)}`
        : `${id.split('.')[0]} 监听器于 ${new Date(obs.at).toISOString()} 收到 ${obs.event.type}`;
      const [entry] = applyResults(registry, key, [verified(id, evidence)], () => obs.at);
      if (entry.applied) { obs.applied.add(id); log.push(entry); }
    }
  };
  return {
    observe(event) { const obs = { event, at:now(), ids:idsFor(event), applied:new Set() }; observations.push(obs); apply(obs); },
    setKey(next) { key = next; for (const obs of observations) apply(obs); },
    log:() => log.slice(),
    pending:() => observations.filter(o => o.ids.some(id => !o.applied.has(id))).length,
  };
}
