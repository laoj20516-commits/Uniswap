// Browser side of the V3 owner flow: one Permit2 typed signature plus one owner transaction
// (factory.createAndActivate) that creates the Spender by CREATE2, applies the permit and activates.
// Reads go through the TronLink node, not the local server. The server only builds the unsigned call
// with a 10-minute signing window; the page re-encodes the calldata locally and checks the tx before
// TronLink signs it, records the txID, broadcasts once and then only queries the chain.
import { DEPLOY_OPTIONS, NILE, chainIdFromGenesisBlockId, checkCallTx } from '/nile-deploy-core.mjs';
import { policyHashV3, policyValues } from '/nile-v3-core.mjs';

const ethers = globalThis.ethers;
const $ = (id) => document.getElementById(id);
const state = { config: null, address: null, verified: null, busy: false, last: null };
const SIG_WINDOW_SECONDS = 3600;
const MAX_UINT256 = (1n << 256n) - 1n;
const ZERO = /^0x0{40}$/i;
let walletTimer = null;
let receiptTimer = null;

function clearTimer(id) {
  if (id !== null) { clearInterval(id); clearTimeout(id); }
  return null;
}
window.addEventListener('pagehide', () => {
  walletTimer = clearTimer(walletTimer);
  receiptTimer = clearTimer(receiptTimer);
});

function errorText(e) {
  if (typeof e === 'string') return e;
  if (e && typeof e.message === 'string') return e.message;
  try { return JSON.stringify(e); } catch { return String(e); }
}
function setStatus(text, isError = false) {
  $('status').textContent = text;
  $('status').className = isError ? 'error' : '';
}
async function getJson(url, init) {
  const r = await fetch(url, init);
  const body = await r.json().catch(() => ({ error: `HTTP ${r.status}` }));
  if (!r.ok) throw Error(body.error ?? `HTTP ${r.status}`);
  return body;
}
const postJson = (url, body) => getJson(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const usdt = (units) => (BigInt(units) === MAX_UINT256 ? '无限额（2^256-1）' : (Number(units) / 1e6).toFixed(6) + ' USDT');
const utc = (secs) => new Date(Number(secs) * 1000).toISOString();
const hexToUtf8 = (hex) => {
  try { return new TextDecoder().decode(ethers.getBytes('0x' + String(hex).replace(/^0x/, ''))); } catch { return String(hex); }
};

function updateButtons() {
  const ready = !!state.address && !state.busy;
  const live = ready && !!state.config?.broadcastEnabled && !!state.verified?.canActivate;
  $('connect').disabled = state.busy;
  $('verify').disabled = !ready;
  $('activate-reviewed').disabled = !live;
  $('activate').disabled = !live || !$('activate-reviewed').checked;
  $('refresh-state').disabled = state.busy;
  $('receipt').disabled = state.busy || !state.last;
}
async function withBusy(fn) {
  if (state.busy) return;
  state.busy = true;
  updateButtons();
  try {
    await fn();
  } catch (e) {
    setStatus(errorText(e), true);
  } finally {
    state.busy = false;
    updateButtons();
  }
}

function waitForTronWeb(timeoutMs) {
  return new Promise((resolve) => {
    const started = Date.now();
    const check = () => {
      const tw = window.tronWeb;
      if (tw && tw.ready && tw.defaultAddress && tw.defaultAddress.base58) {
        walletTimer = clearTimer(walletTimer);
        resolve(tw);
      } else if (Date.now() - started > timeoutMs) {
        walletTimer = clearTimer(walletTimer);
        resolve(null);
      }
    };
    walletTimer = clearTimer(walletTimer);
    walletTimer = setInterval(check, 200);
    check();
  });
}

const hex41 = (tw, a) => tw.address.toHex(a).toLowerCase();
const evm = (tw, a) => '0x' + hex41(tw, a).slice(2);
const base58 = (tw, evmAddress) => tw.address.fromHex('41' + evmAddress.slice(2).toLowerCase());

// Catches an account or network switch in TronLink between steps.
async function wallet() {
  const tw = window.tronWeb;
  if (!tw || tw.defaultAddress?.base58 !== state.address) throw Error('TronLink 当前地址已变化，请重新连接');
  const genesis = await tw.trx.getBlockByNumber(0);
  if (chainIdFromGenesisBlockId(genesis?.blockID) !== NILE.chainId) throw Error('TronLink 已不在 Nile 网络');
  const chain = await tw.fullNode.request('jsonrpc', { jsonrpc: '2.0', id: 1, method: 'eth_chainId', params: [] }, 'post');
  if (BigInt(chain.result) !== BigInt(state.config.manifest.chainId)) throw Error('eth_chainId 不是 Nile');
  return tw;
}

async function codeHash(tw, a) {
  const r = await tw.fullNode.request('jsonrpc', { jsonrpc: '2.0', id: 1, method: 'eth_getCode', params: [evm(tw, a), 'latest'] }, 'post');
  return !r.result || r.result === '0x' ? null : ethers.keccak256(r.result);
}
function revertReason(hex) {
  if (typeof hex === 'string' && hex.startsWith('08c379a0')) {
    try { return ethers.AbiCoder.defaultAbiCoder().decode(['string'], '0x' + hex.slice(8))[0]; } catch { /* fall through */ }
  }
  return hex || '';
}
// Constant call (or simulation) on the TronLink node from `from`.
async function call(tw, from, target, iface, method, args = []) {
  const data = iface.encodeFunctionData(method, args);
  const r = await tw.fullNode.request('wallet/triggerconstantcontract', { owner_address: hex41(tw, from), contract_address: hex41(tw, target), data: data.slice(2), visible: false }, 'post');
  if (!r?.result?.result || r.transaction?.ret?.[0]?.ret === 'FAILED') {
    throw Error(`${method} 模拟失败：${revertReason(r?.constant_result?.[0]) || (r?.result?.message ? hexToUtf8(r.result.message) : 'unknown')}`);
  }
  return { result: iface.decodeFunctionResult(method, '0x' + (r.constant_result?.[0] ?? '')), energy: r.energy_used ?? null };
}

function renderPolicy() {
  const m = state.config.manifest;
  const p = m.policy;
  $('policy').textContent = JSON.stringify({
    version: m.version,
    factory: m.factory,
    predictedSpender: m.spender,
    owner: p.owner,
    operator: p.operator,
    treasury: p.treasury,
    token: p.token,
    maxPerOperation: usdt(p.maxPerOperation),
    maxPerDayUtc: usdt(p.maxPerDay),
    lifetimeBudget: usdt(p.lifetimeBudget),
    validAfterUtc: utc(p.validAfter),
    expirationUtc: utc(p.expiration),
    activationDeadlineUtc: utc(p.activationDeadline),
    policyHash: m.policyHash,
    trustedHashes: { factory: m.factoryRuntimeHash, permit2: m.permit2RuntimeHash, token: m.tokenRuntimeHash, spender: m.spenderRuntimeHash },
  }, null, 2);
}

async function refreshPolicyState() {
  const s = await getJson('/policy-state');
  $('policy-state').textContent = JSON.stringify({
    ...s,
    totalSpent: usdt(s.totalSpent),
    lifetimeRemaining: usdt(s.lifetimeRemaining),
    spentTodayUtc: usdt(s.spentTodayUtc),
    todayRemaining: usdt(s.todayRemaining),
    permit2ScopedAllowance: usdt(s.permit2ScopedAllowance),
    tokenAllowanceToPermit2: usdt(s.tokenAllowanceToPermit2),
    ownerBalance: usdt(s.ownerBalance),
    treasuryBalance: usdt(s.treasuryBalance),
  }, null, 2);
}

async function connect() {
  state.address = null;
  state.verified = null;
  setStatus('正在请求 TronLink 授权…');
  if (window.tronLink && typeof window.tronLink.request === 'function') {
    const r = await window.tronLink.request({ method: 'tron_requestAccounts' });
    if (r && r.code && r.code !== 200) throw Error('TronLink 未授权本页：' + (r.message ?? r.code));
  }
  const tw = await waitForTronWeb(10000);
  if (!tw) throw Error('TronLink 未就绪：请解锁 TronLink 并切换到 Nile');
  const genesis = await tw.trx.getBlockByNumber(0);
  const chainId = chainIdFromGenesisBlockId(genesis?.blockID);
  if (chainId !== NILE.chainId) throw Error(`TronLink 当前网络不是 Nile（genesis chainId ${chainId}）`);
  const address = tw.defaultAddress.base58;
  const owner = state.config.manifest.policy.owner;
  const [balanceSun, resources] = await Promise.all([tw.trx.getBalance(address), tw.trx.getAccountResources(address)]);
  $('wallet').textContent = JSON.stringify({
    network: 'Nile',
    address,
    role: address === owner ? 'owner' : '不是本 Policy 的 owner',
    trx: Number(balanceSun) / 1e6,
    energyAvailable: (resources.EnergyLimit ?? 0) - (resources.EnergyUsed ?? 0),
    freeBandwidthAvailable: (resources.freeNetLimit ?? 0) - (resources.freeNetUsed ?? 0),
  }, null, 2);
  if (address !== owner) throw Error(`当前账户不是 owner ${owner}，请在 TronLink 切换后重新连接`);
  state.address = address;
  setStatus('已连接 owner。先点“核验”。');
}

// Everything the activation depends on, read from the TronLink node against the trusted manifest.
async function verifyV3(tw) {
  const m = state.config.manifest;
  const p = m.policy;
  const { factoryV3, spenderV3, token: tokenAbi, permit2: permit2Abi } = state.config.abis;
  const factoryIface = new ethers.Interface(factoryV3);
  const spenderIface = new ethers.Interface(spenderV3);
  const tokenIface = new ethers.Interface(tokenAbi);
  const permit2Iface = new ethers.Interface(permit2Abi);
  if (m.version !== 3) throw Error('不是 V3 配置');
  if (tw.defaultAddress.base58 !== p.owner) throw Error('当前钱包不是 owner');
  for (const [a, h, label] of [[m.factory, m.factoryRuntimeHash, 'factory'], [m.permit2, m.permit2RuntimeHash, 'Permit2'], [p.token, m.tokenRuntimeHash, 'token']]) {
    if ((await codeHash(tw, a)) !== h) throw Error(`${label} 代码哈希与可信配置不一致`);
  }
  const read = async (target, iface, method, args) => (await call(tw, p.owner, target, iface, method, args)).result;
  const same = (a, b) => a.toLowerCase() === b.toLowerCase();
  if (!same((await read(m.factory, factoryIface, 'token'))[0], evm(tw, p.token)) || !same((await read(m.factory, factoryIface, 'permit2'))[0], evm(tw, m.permit2))) throw Error('工厂配置（token/permit2）不一致');
  if (!same((await read(m.factory, factoryIface, 'networkId'))[0], m.networkId)) throw Error('工厂 networkId 不一致');
  if (!same((await read(m.factory, factoryIface, 'permit2CodeHash'))[0], m.permit2RuntimeHash)) throw Error('工厂 Permit2 代码哈希固定值不一致');
  const values = policyValues(p, (a) => evm(tw, a));
  const h = policyHashV3(ethers, { networkId: m.networkId, factory: evm(tw, m.factory), permit2: evm(tw, m.permit2), permit2RuntimeHash: m.permit2RuntimeHash, values });
  if (h !== m.policyHash.toLowerCase()) throw Error('本地计算的 V3 policyHash 与可信配置不一致');
  if (!same((await read(m.factory, factoryIface, 'policyHashOf', [values]))[0], h)) throw Error('工厂 policyHashOf 与本地计算不一致');

  const [registered] = await read(m.factory, factoryIface, 'spenderForHash', [h]);
  const spenderCode = await codeHash(tw, m.spender);
  let spenderState = null;
  let createEnergy = null;
  if (ZERO.test(registered)) {
    if (spenderCode !== null) throw Error('预测的 Spender 地址已有代码但未在工厂登记');
    const sim = await call(tw, p.owner, m.factory, factoryIface, 'create', [values]);
    if (base58(tw, sim.result[0]) !== m.spender) throw Error(`节点模拟 create 得到 ${base58(tw, sim.result[0])}，与预测地址 ${m.spender} 不一致`);
    createEnergy = sim.energy;
  } else {
    if (base58(tw, registered) !== m.spender) throw Error(`工厂已为本 Policy 登记 ${base58(tw, registered)}，与预测地址不一致`);
    if (spenderCode !== m.spenderRuntimeHash) throw Error('已登记 Spender 的代码哈希与可信配置不一致');
    spenderState = Number((await read(m.spender, spenderIface, 'state'))[0]);
    if (!same((await read(m.spender, spenderIface, 'policyHash'))[0], h)) throw Error('Spender policyHash 不一致');
  }
  const [baseAllowance] = await read(p.token, tokenIface, 'allowance', [evm(tw, p.owner), evm(tw, m.permit2)]);
  const [scopedAmount, scopedExpiration, nonce] = await read(m.permit2, permit2Iface, 'allowance', [evm(tw, p.owner), evm(tw, p.token), evm(tw, m.spender)]);
  const block = await tw.trx.getCurrentBlock();
  const now = Math.floor(block.block_header.raw_data.timestamp / 1000);
  const budget = BigInt(p.lifetimeBudget);
  const problems = [];
  if (spenderState !== null && spenderState !== 0) problems.push(`Spender 已是 ${['WAITING', 'ACTIVE', 'REVOKED'][spenderState]}，无需激活`);
  if (BigInt(baseAllowance) < budget) problems.push(`底层授权 ${usdt(baseAllowance)} 小于终身预算，请先在 /owner 页做底层授权`);
  if (now > Number(p.activationDeadline)) problems.push('已过激活截止时间');
  return {
    h, values, nonce: BigInt(nonce), now, canActivate: problems.length === 0, problems,
    report: {
      registeredSpender: ZERO.test(registered) ? null : m.spender,
      spenderState: spenderState === null ? 'NOT_CREATED' : ['WAITING', 'ACTIVE', 'REVOKED'][spenderState],
      simulatedCreateEnergy: createEnergy,
      tokenAllowanceToPermit2: usdt(baseAllowance),
      permit2Scoped: { amount: usdt(scopedAmount), expiration: scopedExpiration.toString(), nonce: nonce.toString() },
      chainTimeUtc: utc(now),
    },
  };
}

async function verify() {
  const tw = await wallet();
  setStatus('V3 核验中（读取经 TronLink 节点）…');
  state.verified = await verifyV3(tw);
  $('verify-result').textContent = JSON.stringify(state.verified.report, null, 2);
  setStatus(state.verified.canActivate
    ? `核验通过：网络、owner、factory/Permit2/token 代码哈希、工厂配置、V3 policyHash，节点模拟 CREATE2 地址与预测 Spender ${state.config.manifest.spender} 一致。`
    : '核验完成，但不能激活：\n' + state.verified.problems.join('\n'), !state.verified.canActivate);
  await refreshPolicyState();
}

const PERMIT_TYPES = {
  PermitDetails: [{ name: 'token', type: 'address' }, { name: 'amount', type: 'uint160' }, { name: 'expiration', type: 'uint48' }, { name: 'nonce', type: 'uint48' }],
  PermitSingle: [{ name: 'details', type: 'PermitDetails' }, { name: 'spender', type: 'address' }, { name: 'sigDeadline', type: 'uint256' }],
};

async function record(stage, built, response) {
  await postJson('/record', {
    kind: 'v3-activate', stage, ownerHex41: built.ownerHex41, targetHex41: built.factoryHex41, txID: built.tx.txID, expiration: built.tx.raw_data.expiration,
    response: stage === 'broadcast' ? response : undefined,
  });
}

async function activate() {
  const m = state.config.manifest;
  const p = m.policy;
  let tw = await wallet();
  const v = await verifyV3(tw);
  state.verified = v;
  if (!v.canActivate) throw Error('不能激活：' + v.problems.join('；'));
  const sigDeadline = Math.min(Number(p.activationDeadline), v.now + SIG_WINDOW_SECONDS);
  const domain = { name: 'Permit2', chainId: Number(m.chainId), verifyingContract: evm(tw, m.permit2) };
  const permit2Iface = new ethers.Interface(state.config.abis.permit2);
  const [separator] = (await call(tw, p.owner, m.permit2, permit2Iface, 'DOMAIN_SEPARATOR')).result;
  if (separator.toLowerCase() !== ethers.TypedDataEncoder.hashDomain(domain)) throw Error('Permit2 domain 不一致');
  const message = {
    details: { token: evm(tw, p.token), amount: String(p.lifetimeBudget), expiration: String(p.expiration), nonce: v.nonce.toString() },
    spender: evm(tw, m.spender),
    sigDeadline: String(sigDeadline),
  };
  setStatus(`第 1 步（共 2 步）：TronLink 请求 Permit2 类型消息签名。\n核对：spender ${m.spender}，额度 ${usdt(p.lifetimeBudget)}，到期 ${utc(p.expiration)}，sigDeadline ${utc(sigDeadline)}。`);
  let signature = await tw.trx._signTypedData(domain, PERMIT_TYPES, message);
  signature = String(signature).startsWith('0x') ? String(signature) : '0x' + signature;
  tw = await wallet();

  setStatus('签名完成。服务端用 owner 身份模拟整笔 createAndActivate 并构建交易…');
  const { tx, summary } = await postJson('/build-create-and-activate', { permit: { nonce: v.nonce.toString(), sigDeadline: String(sigDeadline) }, signature });
  const factoryIface = new ethers.Interface(state.config.abis.factoryV3);
  const data = factoryIface.encodeFunctionData('createAndActivate', [v.values, [[message.details.token, message.details.amount, message.details.expiration, message.details.nonce], message.spender, message.sigDeadline], signature]);
  const built = { tx, summary, ownerHex41: hex41(tw, p.owner), factoryHex41: hex41(tw, m.factory) };
  const feeLimit = m.feeLimit ?? DEPLOY_OPTIONS.feeLimit;
  const problems = checkCallTx(ethers, tx, { ownerHex41: built.ownerHex41, contractHex41: built.factoryHex41, data, feeLimit, nowMs: Date.now() });
  if (problems.length) throw Error('服务端构建的交易未通过本地核对，未签名：' + problems.join('; '));
  $('built').textContent = JSON.stringify({ ...summary, feeLimitTrx: feeLimit / 1e6, expirationUtc: new Date(tx.raw_data.expiration).toISOString() }, null, 2);

  setStatus(`第 2 步（共 2 步）：TronLink 请求交易签名。\n核对：签名者 ${p.owner}，调用合约 ${m.factory}（V3 工厂），不转 TRX，fee_limit 上限 ${feeLimit / 1e6} TRX（模拟能量 ${summary.simulatedEnergy}）。交易 10 分钟内有效。`);
  const signed = await tw.trx.sign(structuredClone(tx));
  if (signed?.txID !== tx.txID || signed.raw_data_hex !== tx.raw_data_hex || !Array.isArray(signed.signature) || signed.signature.length !== 1) {
    throw Error('TronLink 返回的签名交易与核对的交易不一致，未广播');
  }
  $('activate-reviewed').checked = false;
  await record('signed', built);
  state.last = { txID: tx.txID };
  setStatus('已签名并记录 txID ' + tx.txID + '，广播一次…');
  let response;
  try {
    const r = await tw.trx.sendRawTransaction(signed);
    response = { result: r?.result === true, code: r?.code ?? null, message: r?.message ? hexToUtf8(r.message) : null };
  } catch (e) {
    await record('broadcast', built, { error: errorText(e) });
    setStatus('广播结果不明（' + errorText(e) + '）。txID 已记录：' + tx.txID + '。正在查链，不要重复发送。', true);
    startReceiptPolling();
    return;
  }
  await record('broadcast', built, response);
  setStatus(response.result
    ? '节点已接受 txID ' + tx.txID + '，等待上链回执…（被接受不等于成功）'
    : '节点拒绝：' + (response.code ?? '') + ' ' + (response.message ?? '') + '\n已记录，不自动修改参数重试。仍会查链确认。', !response.result);
  startReceiptPolling();
}

async function checkReceipt() {
  if (!state.last) return 'NONE';
  const s = await getJson('/receipt?txID=' + state.last.txID);
  $('receipt-result').textContent = JSON.stringify({ txID: state.last.txID, ...s, feeTrx: s.feeSun !== undefined ? s.feeSun / 1e6 : undefined }, null, 2);
  if (s.status === 'SUCCESS') {
    await refreshPolicyState();
    setStatus('createAndActivate 已上链成功：Spender 已创建并激活。txID ' + state.last.txID);
  } else if (s.status === 'FAILED') {
    setStatus(`交易失败：${s.receiptResult ?? ''} ${s.resMessage ?? ''}\n已记录并停止，不自动重试。`, true);
  }
  return s.status;
}
function startReceiptPolling() {
  receiptTimer = clearTimer(receiptTimer);
  let rounds = 0;
  const tick = async () => {
    rounds += 1;
    let status = 'UNKNOWN';
    try { status = await checkReceipt(); } catch (e) { setStatus('查链失败：' + errorText(e) + '。请稍后点“查回执”，不要重复发送。', true); }
    if (status === 'SUCCESS' || status === 'FAILED' || rounds >= 40) {
      receiptTimer = null;
      if (status !== 'SUCCESS' && status !== 'FAILED') setStatus('暂未查到结果。请稍后点“查回执”，不要重复发送。', true);
      updateButtons();
      return;
    }
    receiptTimer = setTimeout(tick, 3000);
  };
  receiptTimer = setTimeout(tick, 3000);
  updateButtons();
}

async function init() {
  state.config = await getJson('/owner-config.json');
  if (state.config.manifest.version !== 3) throw Error('服务当前配置不是 V3（需用 --config nile-c-config.local.json 启动）');
  $('broadcast-mode').textContent = state.config.broadcastEnabled
    ? '广播：已开启（服务以 --enable-broadcast 启动）。'
    : '广播：未开启。只能核验；激活需用 --enable-broadcast 启动服务。';
  renderPolicy();
  updateButtons();
}

$('connect').addEventListener('click', () => withBusy(connect));
$('verify').addEventListener('click', () => withBusy(verify));
$('activate').addEventListener('click', () => withBusy(activate));
$('refresh-state').addEventListener('click', () => withBusy(refreshPolicyState));
$('receipt').addEventListener('click', () => withBusy(checkReceipt));
$('activate-reviewed').addEventListener('change', updateButtons);
init().catch((e) => setStatus('无法读取 owner 配置：' + errorText(e), true));
