// Browser side of the Nile governance page. Every transaction from the server is re-derived locally
// (permission layout, or Timelock calldata re-encoded from the manifest and ABIs) and checked before
// TronLink signs it; the signed copy must be the same transaction with exactly one signature appended.
import {
  GOVERNANCE_PERMISSION_ID,
  NILE,
  OPERATION_STATES,
  appendsOneSignature,
  chainIdFromGenesisBlockId,
  checkGovernanceTx,
  checkPermissionUpdateTx,
  governanceCalldata,
  governanceOperation,
} from '/gov-core.mjs';

const ethers = globalThis.ethers;
const $ = (id) => document.getElementById(id);
const state = { cfg: null, address: null, role: null, pending: null, checked: null, busy: false };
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
const utc = (ms) => new Date(ms).toISOString();

function updateButtons() {
  const idle = !state.busy;
  const p = state.pending;
  const signer = ['A', 'B', 'C'].includes(state.role);
  const isGov = state.role === 'governance';
  $('connect').disabled = !idle;
  $('refresh').disabled = !idle;
  $('build-permission').disabled = !idle || !isGov || !!p;
  $('permission-reviewed').disabled = !idle || !isGov || p?.kind !== 'permission' || p.approved.length > 0 || state.checked !== p?.tx.txID;
  $('sign-permission').disabled = $('permission-reviewed').disabled || !$('permission-reviewed').checked;
  $('build-governance').disabled = !idle || !state.address || !state.cfg?.manifest || !!p;
  const canCosign = signer && p?.kind === 'governance' && !p.broadcast && !p.approved.includes(state.address) && !p.weight?.enough && state.checked === p.tx.txID;
  $('governance-reviewed').disabled = !idle || !canCosign;
  $('cosign').disabled = $('governance-reviewed').disabled || !$('governance-reviewed').checked;
  $('broadcast').disabled = !idle || !state.cfg?.broadcastEnabled || !p?.weight?.enough || !!p?.broadcast;
  $('receipt').disabled = !idle || !p?.broadcast;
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

function roleOf(address) {
  const c = state.cfg.config;
  if (address === c.governance.base58) return 'governance';
  const i = c.signers.findIndex((s) => s.base58 === address);
  return i >= 0 ? 'ABC'[i] : null;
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
  state.role = null;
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
  const role = roleOf(address);
  $('wallet').textContent = JSON.stringify({ network: 'Nile', address, role: role ?? '不是治理账户，也不是签名人 A/B/C', trx: Number(await tw.trx.getBalance(address)) / 1e6 }, null, 2);
  if (!role) throw Error('当前账户不是治理账户或 A/B/C，请在 TronLink 切换后重新连接');
  state.address = address;
  state.role = role;
  setStatus(`已连接：${role === 'governance' ? '治理账户' : '签名人 ' + role}。`);
  await refresh();
}

function renderPending() {
  const p = state.pending;
  if (!p) {
    $('pending').textContent = '（无）';
    return;
  }
  $('pending').textContent = JSON.stringify({
    label: p.label,
    txID: p.tx.txID,
    calls: p.calls,
    operationId: p.operationId,
    simulatedEnergy: p.simulatedEnergy,
    approvedSigners: p.approved,
    weight: p.weight ? `${p.weight.current}/${p.weight.threshold}${p.weight.enough ? '（已达阈值）' : ''}` : '0',
    expiresUtc: utc(p.expiration),
    broadcast: p.broadcast,
    localCheck: state.checked === p.tx.txID ? 'PASS（本地重新编码一致）' : '尚未通过',
  }, null, 2);
}

/** Re-derives the pending transaction locally; sets state.checked only when every check passes. */
function checkPending() {
  state.checked = null;
  const p = state.pending;
  if (!p) return;
  const c = state.cfg.config;
  let problems;
  if (p.kind === 'multisig') {
    throw Error('当前待签的是合约多签交易，请在 /msig 页面处理');
  } else if (p.kind === 'permission') {
    const unsigned = { ...p.tx, signature: undefined };
    delete unsigned.signature;
    problems = checkPermissionUpdateTx(ethers, unsigned, { accountHex41: c.governance.hex41, signersHex41: c.signers.map((s) => s.hex41), threshold: c.threshold, nowMs: Date.now(), windowMs: state.cfg.signingWindowMs });
  } else {
    const m = state.cfg.manifest;
    if (!m) throw Error('页面没有部署清单；部署后请重启服务并刷新页面');
    const op = governanceOperation(ethers, { manifest: m, action: p.action, abis: state.cfg.abis });
    const data = governanceCalldata(ethers, { abis: state.cfg.abis, op, phase: p.phase, delay: m.timelockDelaySeconds });
    problems = checkGovernanceTx(ethers, p.tx, { governanceHex41: m.hex41.governance, timelockHex41: m.hex41.timelock, data, feeLimit: state.cfg.feeLimit, nowMs: Date.now(), windowMs: state.cfg.signingWindowMs });
    if (op.id !== p.operationId) problems.push('操作 ID 与本地计算不一致');
  }
  if (problems.length) throw Error('待签交易未通过本地核对，不要签名：\n' + problems.join('\n'));
  state.checked = p.tx.txID;
}

async function loadPending(pending) {
  state.pending = pending;
  $('permission-reviewed').checked = false;
  $('governance-reviewed').checked = false;
  try {
    checkPending();
  } finally {
    renderPending();
  }
}

async function refresh() {
  const s = await getJson('/state');
  const actions = s.actions ? Object.fromEntries(Object.entries(s.actions).map(([k, v]) => [k, `${v.state}${v.etaUtc ? '，ETA ' + v.etaUtc : ''}`])) : '尚未部署';
  $('state').textContent = JSON.stringify({ chainTimeUtc: s.chainTimeUtc, governance: s.governance, codeMatches: s.codeMatches, actions, spender: s.spender }, null, 2);
  await loadPending(s.pending);
}

async function buildPermission() {
  await wallet();
  await loadPending(await postJson('/build-permission'));
  const c = state.cfg.config;
  setStatus(`已构建并在本地核对通过。请核对：治理账户 ${c.governance.base58} 的 Owner 与 Active 都改为 2/3：\nA ${c.signers[0].base58}\nB ${c.signers[1].base58}\nC ${c.signers[2].base58}\nActive 只允许调用合约。勾选确认后签名。`);
}

async function signWith(tw, permissionId) {
  const p = state.pending;
  checkPending();
  const signed = permissionId === 0 ? await tw.trx.sign(structuredClone(p.tx)) : await tw.trx.multiSign(structuredClone(p.tx), undefined, permissionId);
  if (!appendsOneSignature(p.tx, signed)) throw Error('TronLink 返回的交易与核对的交易不一致，未提交');
  const updated = await postJson('/signature', { txID: p.tx.txID, signed });
  await loadPending(updated);
  return updated;
}

async function signPermission() {
  const tw = await wallet();
  if (state.role !== 'governance') throw Error('只有治理账户本身能签这笔权限变更');
  setStatus('TronLink 将弹出权限变更签名请求，请再次核对签名人和阈值。');
  const p = await signWith(tw, 0);
  setStatus(`已签名并通过链上权重核对（${p.weight.current}/${p.weight.threshold}）。` + (state.cfg.broadcastEnabled ? '可以广播。' : '服务未开启广播。'));
}

async function buildGovernance() {
  await wallet();
  const action = $('action').value;
  const phase = $('phase').value;
  await loadPending(await postJson('/build-governance', { action, phase }));
  setStatus(`已构建 ${action}/${phase} 并在本地重新编码核对通过（调用 Timelock，Permission_id ${GOVERNANCE_PERMISSION_ID}）。签名人 A/B/C 依次连接、核对、联署。交易 30 分钟内有效。`);
}

async function cosign() {
  const tw = await wallet();
  if (!['A', 'B', 'C'].includes(state.role)) throw Error('只有签名人 A/B/C 能联署');
  setStatus(`TronLink 将以签名人 ${state.role} 弹出多签请求（permission id ${GOVERNANCE_PERMISSION_ID}）。`);
  const p = await signWith(tw, GOVERNANCE_PERMISSION_ID);
  setStatus(p.weight.enough
    ? `已达到阈值 ${p.weight.current}/${p.weight.threshold}。${state.cfg.broadcastEnabled ? '可以广播。' : '服务未开启广播。'}`
    : `已联署 ${p.weight.current}/${p.weight.threshold}。请在 TronLink 切换到另一个签名人后重新连接并联署。`);
}

async function checkReceipt() {
  const p = state.pending;
  const txID = p?.tx.txID ?? $('receipt-result').dataset.txid;
  if (!txID) return 'NONE';
  const s = await getJson('/receipt?txID=' + txID);
  $('receipt-result').dataset.txid = txID;
  $('receipt-result').textContent = JSON.stringify({ txID, ...s, feeTrx: s.feeSun !== undefined ? s.feeSun / 1e6 : undefined }, null, 2);
  if (s.status === 'SUCCESS' || s.status === 'FAILED') {
    await refresh();
    setStatus(s.status === 'SUCCESS' ? `已上链成功：${txID}` : `交易失败：${s.receiptResult ?? ''} ${s.revert ?? ''}\n已记录并停止，不自动重试。`, s.status === 'FAILED');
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
  const p = state.pending;
  const { txID, response } = await postJson('/broadcast', { txID: p.tx.txID });
  $('receipt-result').dataset.txid = txID;
  await refresh();
  setStatus(response.result === true
    ? `节点已接受 ${txID}，等待上链回执…（被接受不等于成功）`
    : `广播结果：${response.code ?? ''} ${response.message ?? response.error ?? ''}\n已记录，不会重发。正在查链。`, response.result !== true);
  startReceiptPolling();
}

async function discard() {
  await postJson('/discard', { txID: state.pending.tx.txID });
  await refresh();
  setStatus('已放弃未发送的交易。');
}

async function init() {
  state.cfg = await getJson('/config.json');
  $('broadcast-mode').textContent = state.cfg.broadcastEnabled
    ? '广播：已开启（服务以 --enable-broadcast 启动）。'
    : '广播：未开启。可以构建、核对和签名；广播需用 --enable-broadcast 重启服务。';
  if (!OPERATION_STATES.length) throw Error('gov-core 未加载');
  await refresh();
}

$('connect').addEventListener('click', () => withBusy(connect));
$('refresh').addEventListener('click', () => withBusy(refresh));
$('build-permission').addEventListener('click', () => withBusy(buildPermission));
$('sign-permission').addEventListener('click', () => withBusy(signPermission));
$('build-governance').addEventListener('click', () => withBusy(buildGovernance));
$('cosign').addEventListener('click', () => withBusy(cosign));
$('broadcast').addEventListener('click', () => withBusy(broadcast));
$('receipt').addEventListener('click', () => withBusy(checkReceipt));
$('discard').addEventListener('click', () => withBusy(discard));
$('permission-reviewed').addEventListener('change', updateButtons);
$('governance-reviewed').addEventListener('change', updateButtons);
init().catch((e) => setStatus('无法读取配置：' + errorText(e), true)).finally(updateButtons);
