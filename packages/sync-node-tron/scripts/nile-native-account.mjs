// Browser side of the original-address page. Before TronLink signs, the page re-derives every transaction from
// the configured layout and the plan terms: the permission update must be exactly the layout, a step must be the
// planned call under active permission 2 with the plan hash recomputed locally. The signed copy must be the same
// transaction with exactly one signature appended.
import { NILE, appendsOneSignature, chainIdFromGenesisBlockId } from '/gov-core.mjs';
import { PERMIT2_ALLOWANCE_ABI, WALLET_EXECUTE_ABI } from '/wallet-execute-core.mjs';
import {
  ACTIVE_PERMISSION_ID,
  OWNER_PERMISSION_ID,
  PERMIT2_LOCKDOWN_ABI,
  checkDefaultPermissionUpdateTx,
  checkPermissionUpdateTx,
  checkStepTx,
  computeNativePlanHash,
  nativeLayout,
  tallySignatures,
} from '/native-account-core.mjs';

const ethers = globalThis.ethers;
const $ = (id) => document.getElementById(id);
const state = { cfg: null, address: null, isAccount: false, isKey: false, chain: null, checked: null, busy: false };
let walletTimer = null;
let receiptTimer = null;

function clearTimer(id) {
  if (id !== null) {
    clearInterval(id);
    clearTimeout(id);
  }
  return null;
}
window.addEventListener('pagehide', () => {
  walletTimer = clearTimer(walletTimer);
  receiptTimer = clearTimer(receiptTimer);
});

const errorText = (e) => (typeof e === 'string' ? e : e?.message ?? JSON.stringify(e));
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
const postJson = (url, body) => getJson(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}) });
const utc = (ms) => new Date(Number(ms)).toISOString();
const toBase58 = (hex41) => (window.tronWeb?.address?.fromHex ? window.tronWeb.address.fromHex(hex41) : hex41);

function updateButtons() {
  const idle = !state.busy;
  const s = state.chain;
  const p = s?.pending ?? null;
  const planOpen = s?.plan?.status === 'OPEN';
  const converted = s?.account.permission === 'converted';
  $('connect').disabled = !idle;
  $('refresh').disabled = !idle;
  $('build-permission').disabled = !idle || !state.isAccount || !!p || s?.account.permission !== 'default';
  $('permission-reviewed').disabled = !idle || !state.isAccount || p?.kind !== 'permission' || p.approved.length > 0 || state.checked !== p?.tx.txID;
  $('sign-permission').disabled = $('permission-reviewed').disabled || !$('permission-reviewed').checked;
  $('build-restore').disabled = !idle || !state.address || !converted || planOpen || !!p;
  const canRestoreCosign = state.isKey && p?.kind === 'permission-restore' && !p.broadcast && !p.approved.includes(state.address) && !p.weight?.enough && state.checked === p.tx.txID;
  $('cosign-restore').disabled = !idle || !canRestoreCosign;
  $('plan-grant').disabled = !idle || !state.address || !converted || planOpen || !!p;
  $('plan-revoke').disabled = $('plan-grant').disabled;
  $('abandon-plan').disabled = !idle || !planOpen || !!p;
  $('build-step').disabled = !idle || !state.address || !planOpen || !!p;
  const canCosign = state.isKey && p?.kind === 'step' && !p.broadcast && !p.approved.includes(state.address) && !p.weight?.enough && state.checked === p.tx.txID;
  $('step-reviewed').disabled = !idle || !canCosign;
  $('cosign').disabled = $('step-reviewed').disabled || !$('step-reviewed').checked;
  $('broadcast').disabled = !idle || !state.cfg?.broadcastEnabled || !p?.weight?.enough || !!p?.broadcast;
  $('receipt').disabled = !idle || !(p?.broadcast || $('receipt-result').dataset.txid);
  $('discard').disabled = !idle || !p || !!p.broadcast;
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
      if (tw && tw.ready && tw.defaultAddress?.base58) {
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

// Catches an account or network switch in TronLink between steps.
async function wallet() {
  const tw = window.tronWeb;
  if (!tw || tw.defaultAddress?.base58 !== state.address) throw Error('TronLink 当前地址已变化，请重新连接');
  const genesis = await tw.trx.getBlockByNumber(0);
  if (chainIdFromGenesisBlockId(genesis?.blockID) !== NILE.chainId) throw Error('TronLink 已不在 Nile 网络');
  return tw;
}

async function connect() {
  state.address = null;
  state.isAccount = false;
  state.isKey = false;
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
  const l = state.cfg.layout;
  const key = l.keys.find((k) => k.base58 === address);
  state.address = address;
  state.isAccount = address === l.account;
  state.isKey = !!key;
  const role = [state.isAccount ? '原地址' : null, key ? `签名人（权重 ${key.weight}）` : null].filter(Boolean).join(' + ') || '不是原地址，也不是签名人';
  $('wallet').textContent = JSON.stringify({ network: 'Nile', address, role, trx: Number(await tw.trx.getBalance(address)) / 1e6 }, null, 2);
  setStatus(`已连接：${role}。`);
  await refresh();
}

const ERC20 = new ethers.Interface(WALLET_EXECUTE_ABI);
const P2 = new ethers.Interface(PERMIT2_ALLOWANCE_ABI);
const LOCKDOWN = new ethers.Interface(PERMIT2_LOCKDOWN_ABI);
const evmToBase58 = (a) => toBase58('41' + String(a).slice(2).toLowerCase());

/** Plain-language reading of a step, decoded locally from its calldata. */
function decodeStep(step) {
  if (step.kind === 'ERC20_APPROVE_ZERO' || step.kind === 'ERC20_APPROVE_PERMIT2') {
    const [spender, amount] = ERC20.decodeFunctionData('approve', step.data);
    return `${toBase58(step.targetHex41)}.approve(${evmToBase58(spender)}, ${amount})`;
  }
  if (step.kind === 'PERMIT2_APPROVE') {
    const [token, spender, amount, expiration] = P2.decodeFunctionData('approve', step.data);
    return `${toBase58(step.targetHex41)}.approve(token ${evmToBase58(token)}, spender ${evmToBase58(spender)}, ${amount}, 到期 ${utc(Number(expiration) * 1000)})`;
  }
  const [[pair]] = LOCKDOWN.decodeFunctionData('lockdown', step.data);
  return `${toBase58(step.targetHex41)}.lockdown([(token ${evmToBase58(pair.token)}, spender ${evmToBase58(pair.spender)})])`;
}

/** Re-derives the pending transaction locally; sets state.checked only when every check passes. */
function checkPending() {
  state.checked = null;
  const s = state.chain;
  const p = s?.pending;
  if (!p) return;
  const layout = state.cfg.layout;
  const problems = [];
  if (p.kind === 'permission') {
    const unsigned = { ...p.tx };
    delete unsigned.signature;
    problems.push(...checkPermissionUpdateTx(ethers, unsigned, { layout, nowMs: Date.now(), windowMs: state.cfg.signingWindowMs }));
  } else if (p.kind === 'permission-restore') {
    const unsigned = { ...p.tx };
    delete unsigned.signature;
    problems.push(...checkDefaultPermissionUpdateTx(ethers, unsigned, { accountHex41: layout.accountHex41, nowMs: Date.now(), windowMs: state.cfg.signingWindowMs }));
    problems.push(...tallySignatures(ethers, p.tx, layout).problems);
  } else {
    const plan = s.plan;
    const t = plan?.terms;
    if (!t || plan.status !== 'OPEN' || p.planId !== t.planId) throw Error('待签步骤不属于当前计划');
    if (computeNativePlanHash(ethers, t) !== plan.planHash) problems.push('计划哈希与本地重算不一致');
    const planLayout = nativeLayout({ accountHex41: t.accountHex41, keys: t.keys, threshold: t.threshold });
    if (JSON.stringify(planLayout) !== JSON.stringify(nativeLayout(layout))) problems.push('计划中的签名人 / 门槛与配置不一致');
    const h = state.cfg.hex41;
    if (t.tokenHex41 !== h.token || t.permit2Hex41 !== h.permit2 || t.spenderHex41 !== h.node) problems.push('计划中的代币 / Permit2 / 节点与配置不一致');
    if (p.index !== plan.steps.filter((x) => x.done).length) problems.push('待签步骤不是计划中的下一步');
    problems.push(...checkStepTx(ethers, p.tx, { accountHex41: layout.accountHex41, step: t.steps[p.index], feeLimit: state.cfg.feeLimit, nowMs: Date.now(), windowMs: state.cfg.signingWindowMs }));
    problems.push(...tallySignatures(ethers, p.tx, layout).problems);
  }
  if (problems.length) throw Error('待签交易未通过本地核对，不要签名：\n' + problems.join('\n'));
  state.checked = p.tx.txID;
}

function render() {
  const s = state.chain;
  $('state').textContent = JSON.stringify({
    chainTimeUtc: s.chainTimeUtc, account: s.account, fees: s.fees, node: state.cfg.node, nodeVersion: s.nodeVersion, allowances: s.allowances,
    layout: { keys: state.cfg.layout.keys.map((k) => `${k.base58}（权重 ${k.weight}）`), threshold: state.cfg.layout.threshold }, permissionRecord: s.permissionRecord,
  }, null, 2);
  const plan = s.plan;
  $('plan').textContent = plan
    ? JSON.stringify({
      action: plan.terms.action, status: plan.status, planHash: plan.planHash,
      steps: plan.steps.map((x) => ({ step: x.index + 1, text: x.text, decoded: decodeStep(plan.terms.steps[x.index]), result: x.done ? `${x.done.status} ${x.done.txID}` : '待执行', evidence: x.done?.evidence ?? undefined })),
      expectedFinal: plan.expectedFinal,
    }, null, 2)
    : '（无计划）';
  const p = s.pending;
  $('pending').textContent = p
    ? JSON.stringify({
      label: p.label, txID: p.tx.txID, permissionId: p.tx.raw_data.contract[0].Permission_id ?? 0, simulatedEnergy: p.simulatedEnergy, estimated: p.estimated, fee: p.fee,
      approvedSigners: p.approved, weight: p.weight ? `${p.weight.current}/${p.weight.threshold}${p.weight.enough ? '（已达门槛）' : ''}` : '0',
      weightLog: p.weightLog, expiresUtc: utc(p.expiration), broadcast: p.broadcast, localCheck: state.checked === p.tx.txID ? 'PASS（本地重新核对一致）' : '尚未通过',
    }, null, 2)
    : '（无）';
}

async function refresh() {
  state.chain = await getJson('/state');
  $('permission-reviewed').checked = false;
  $('step-reviewed').checked = false;
  try {
    checkPending();
  } finally {
    render();
  }
}

async function buildPermission() {
  await wallet();
  await postJson('/build-permission');
  await refresh();
  const l = state.cfg.layout;
  setStatus(`已构建并在本地核对通过。请核对：原地址 ${l.account} 的 Owner 与 Active 改为\n${l.keys.map((k) => `${k.base58} 权重 ${k.weight}`).join('\n')}\n门槛 ${l.threshold}；Active 只允许调用合约。勾选确认后签名。`);
}

async function signWith(tw, permissionId) {
  const p = state.chain.pending;
  checkPending();
  const signed = permissionId === 0 ? await tw.trx.sign(structuredClone(p.tx)) : await tw.trx.multiSign(structuredClone(p.tx), undefined, permissionId);
  if (!appendsOneSignature(p.tx, signed)) throw Error('TronLink 返回的交易与核对的交易不一致，未提交');
  const updated = await postJson('/signature', { txID: p.tx.txID, signed });
  await refresh();
  return updated;
}

async function signPermission() {
  const tw = await wallet();
  if (!state.isAccount) throw Error('只有原地址本身能签这笔权限变更');
  setStatus('TronLink 将弹出权限变更签名请求，请再次核对签名人、权重和门槛。');
  const p = await signWith(tw, OWNER_PERMISSION_ID);
  setStatus(`已签名并通过链上权重核对（${p.weight.current}/${p.weight.threshold}）。` + (state.cfg.broadcastEnabled ? '可以广播。' : '服务未开启广播。'));
}

async function buildRestore() {
  await wallet();
  await postJson('/build-restore');
  await refresh();
  setStatus(`已构建恢复默认权限交易。内容应为：Owner / Active 只有原地址 ${state.cfg.layout.account}，门槛 1，Active 使用默认操作位图。配置中任意签名人依次联署（Owner Permission_id 0），达到门槛后广播。`);
}

async function cosignRestore() {
  const tw = await wallet();
  if (!state.isKey) throw Error('当前钱包不是配置中的签名人');
  setStatus(`TronLink 将弹出权限变更 / 多签请求（permission id ${OWNER_PERMISSION_ID}）。`);
  const signed = await tw.trx.multiSign(structuredClone(state.chain.pending.tx), undefined, OWNER_PERMISSION_ID);
  if (!appendsOneSignature(state.chain.pending.tx, signed)) throw Error('TronLink 返回的交易与核对的交易不一致，未提交');
  const p = await postJson('/signature', { txID: state.chain.pending.tx.txID, signed });
  await refresh();
  setStatus(p.weight.enough
    ? `已达到门槛 ${p.weight.current}/${p.weight.threshold}。${state.cfg.broadcastEnabled ? '可以广播。' : '服务未开启广播。'}`
    : `已联署 ${p.weight.current}/${p.weight.threshold}（链上判定：权重不足）。请在 TronLink 切换到另一个签名人后重新连接并联署。`);
}

async function newPlan(action) {
  await wallet();
  await postJson('/new-plan', { action });
  await refresh();
  setStatus(`已建立${action === 'GRANT' ? '授权' : '撤销'}计划（${state.chain.plan.steps.length} 步）。点“构建下一步”，签名人依次联署，达到门槛后广播；上一步上链核对通过后再构建下一步。`);
}

async function abandonPlan() {
  await postJson('/abandon-plan');
  await refresh();
  setStatus('已放弃当前计划。已上链的步骤不会回退；新计划会按链上现有额度重新生成。');
}

async function buildStep() {
  await wallet();
  await postJson('/build-step');
  await refresh();
  const p = state.chain.pending;
  setStatus(`已构建 ${p.label} 并在本地核对通过（Permission_id ${ACTIVE_PERMISSION_ID}）。签名人依次连接、核对、联署。交易 30 分钟内有效。`);
}

async function cosign() {
  const tw = await wallet();
  if (!state.isKey) throw Error('只有配置中的签名人能联署');
  setStatus(`TronLink 将弹出多签请求（permission id ${ACTIVE_PERMISSION_ID}）。`);
  const p = await signWith(tw, ACTIVE_PERMISSION_ID);
  setStatus(p.weight.enough
    ? `已达到门槛 ${p.weight.current}/${p.weight.threshold}。${state.cfg.broadcastEnabled ? '可以广播。' : '服务未开启广播。'}`
    : `已联署 ${p.weight.current}/${p.weight.threshold}（链上判定：权重不足）。请在 TronLink 切换到另一个签名人后重新连接并联署。`);
}

async function checkReceipt() {
  const txID = state.chain?.pending?.tx.txID ?? $('receipt-result').dataset.txid;
  if (!txID) return 'NONE';
  const s = await getJson('/receipt?txID=' + txID);
  $('receipt-result').dataset.txid = txID;
  $('receipt-result').textContent = JSON.stringify({ txID, ...s, feeTrx: s.feeSun !== undefined ? s.feeSun / 1e6 : undefined }, null, 2);
  if (s.status === 'SUCCESS' || s.status === 'FAILED') {
    await refresh();
    setStatus(s.status === 'SUCCESS' ? `已上链成功：${txID}。上链后核对见计划 / 链上状态。` : `交易失败：${s.receiptResult ?? ''} ${s.revert ?? ''}\n已记录并停止，不自动重试。`, s.status === 'FAILED');
  }
  return s.status;
}

function startReceiptPolling() {
  receiptTimer = clearTimer(receiptTimer);
  let rounds = 0;
  const tick = async () => {
    rounds += 1;
    let status = 'UNKNOWN';
    try {
      status = await checkReceipt();
    } catch (e) {
      setStatus('查链失败：' + errorText(e) + '。请稍后点“查回执”，不要重复发送。', true);
    }
    if (status === 'SUCCESS' || status === 'FAILED' || rounds >= 40) {
      receiptTimer = null;
      if (status !== 'SUCCESS' && status !== 'FAILED') setStatus('暂未查到结果。请稍后点“查回执”，不要重复发送。', true);
      updateButtons();
      return;
    }
    receiptTimer = setTimeout(tick, 3000);
  };
  receiptTimer = setTimeout(tick, 3000);
}

async function broadcast() {
  const p = state.chain.pending;
  $('receipt-result').dataset.txid = p.tx.txID;
  const { txID, response } = await postJson('/broadcast', { txID: p.tx.txID });
  await refresh();
  setStatus(response.result === true
    ? `节点已接受 ${txID}，等待上链回执…（被接受不等于成功）`
    : `广播结果：${response.code ?? ''} ${response.message ?? response.error ?? ''}\n已记录，不会重发。正在查链。`, response.result !== true);
  startReceiptPolling();
}

async function discard() {
  await postJson('/discard', { txID: state.chain.pending.tx.txID });
  await refresh();
  setStatus('已放弃未发送的交易。');
}

async function init() {
  state.cfg = await getJson('/config.json');
  $('broadcast-mode').textContent = state.cfg.broadcastEnabled
    ? '广播：已开启（服务以 --enable-broadcast 启动）。'
    : '广播：未开启。可以构建、核对和签名；广播需用 --enable-broadcast 重启服务。';
  await refresh();
}

$('connect').addEventListener('click', () => withBusy(connect));
$('refresh').addEventListener('click', () => withBusy(refresh));
$('build-permission').addEventListener('click', () => withBusy(buildPermission));
$('sign-permission').addEventListener('click', () => withBusy(signPermission));
$('build-restore').addEventListener('click', () => withBusy(buildRestore));
$('cosign-restore').addEventListener('click', () => withBusy(cosignRestore));
$('plan-grant').addEventListener('click', () => withBusy(() => newPlan('GRANT')));
$('plan-revoke').addEventListener('click', () => withBusy(() => newPlan('REVOKE')));
$('abandon-plan').addEventListener('click', () => withBusy(abandonPlan));
$('build-step').addEventListener('click', () => withBusy(buildStep));
$('cosign').addEventListener('click', () => withBusy(cosign));
$('broadcast').addEventListener('click', () => withBusy(broadcast));
$('receipt').addEventListener('click', () => withBusy(checkReceipt));
$('discard').addEventListener('click', () => withBusy(discard));
$('permission-reviewed').addEventListener('change', updateButtons);
$('step-reviewed').addEventListener('change', updateButtons);
init().catch((e) => setStatus('无法读取配置：' + errorText(e), true)).finally(updateButtons);
