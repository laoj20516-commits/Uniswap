import {createWalletModeSwitch,localWalletBusyMessage} from '/wallet-mode-switch.mjs';
// Browser side of the TronLink wallet-transfer page. TronLink holds A's key; its passkey (or password) only unlocks the
// wallet, and this page never calls navigator.credentials. A is whatever account TronLink has selected. Before TronLink
// signs, the page re-reads A through TronLink's own node and re-checks the server's transaction locally (A's plain
// single-key owner permission, A → USDT.transfer(B, amount), default owner permission, time left); any TronLink
// account / node change in between discards the plan. The signed copy must be the same transaction plus one signature.
// A virtual deposit address entered as B is resolved to its mapped receiver, shown, and must be confirmed before preparing;
// the server resolves it the same way and checkBeforeSign refuses a transaction paying anyone but that receiver.
import { appendsOneSignature, chainIdFromGenesisBlockId } from '/gov-core.mjs';
import { parseTokenAmount } from '/native-permission-core.mjs';
import { resolveDepositAddress } from '/virtual-address-core.mjs';
import {
  checkAfterSign,
  checkBeforeSign,
  connectedAccount,
  interpretConnectReply,
  needsPolling,
  receiverConfirmProblems,
  recipientNotice,
  reclaimLine,
  walletChangeAction,
  walletDriftProblems,
} from '/wallet-transfer-page-core.mjs';

const ethers = globalThis.ethers;
const $ = (id) => document.getElementById(id);
/** The server re-checks with a 15 s broadcast margin and reuses an unsigned transfer only with ≥ 30 s left. */
const BEFORE_SIGN_MIN_MS = 30_000;
const AFTER_SIGN_MIN_MS = 20_000;
const POLL_INTERVAL_MS = 4_000;
const POLL_MAX = 15;
const FINAL_CODES = ['SUCCESS', 'CANCELLED', 'EXECUTION_FAILED', 'FAILED', 'MISMATCH'];

const state = { cfg: null, busy: false, epoch: 0, connectedOnce: false, wallet: null, task: null, confirmedReceiver: null };
let modeSwitch = null;
let walletTimer = null;
let refreshTimer = null;
let pollTimer = null;
window.addEventListener('pagehide', () => {
  clearInterval(walletTimer);
  clearTimeout(refreshTimer);
  clearTimeout(pollTimer);
  walletTimer = refreshTimer = pollTimer = null;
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

function updateButtons() {
  modeSwitch?.refreshControls();
  const idle = !state.busy;
  $('connect').disabled = !idle;
  $('transfer').disabled = !idle || !state.wallet || !state.cfg?.broadcastEnabled;
  $('task-status').disabled = !idle || !state.task?.sponsorId;
  $('cancel').disabled = !idle || !state.task?.sponsorId || !state.task?.open;
}
async function withBusy(fn) {
  if (state.busy) return;
  state.busy = true;
  updateButtons();
  try {
    await fn();
  } catch (e) {
    const text = errorText(e);
    const network = /network error|fetch failed|Failed to fetch|NetworkError/i.test(text);
    setStatus(network ? `${text}\n网络连接中断（Nile 节点或本地服务）。可直接再点同一按钮继续同一笔请求：已提交或结果不明的交易只按原 txID 查链，不会另建转账。` : text, true);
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
      if (connectedAccount(tw) || Date.now() - started > timeoutMs) {
        clearInterval(walletTimer);
        walletTimer = null;
        resolve(connectedAccount(tw) ? tw : null);
      }
    };
    clearInterval(walletTimer);
    walletTimer = setInterval(check, 200);
    check();
  });
}

const hex41 = (tw, base58OrHex, label) => {
  const s = String(base58OrHex ?? '').trim();
  let h = '';
  try {
    h = (/^41[0-9a-fA-F]{40}$/.test(s) ? s : tw.address.toHex(s)).toLowerCase();
  } catch {
    h = '';
  }
  if (!/^41[0-9a-f]{40}$/.test(h) || (!/^41/.test(s) && tw.address.fromHex(h) !== s)) throw Error(`${label} 不是有效的 TRON 地址`);
  return h;
};

const resolveRecipient = (tw, text) => resolveDepositAddress(text, (s) => {
  try {
    const h = hex41(tw, s, '收款人 B');
    return { hex41: h, base58: tw.address.fromHex(h) };
  } catch {
    return null;
  }
}, { chainId: state.cfg?.chainId });

/** Any edit to B (or a wallet re-read) clears the confirmation, so it always refers to the receiver now on screen. */
function renderRecipient() {
  state.confirmedReceiver = null;
  $('confirm-resolved').checked = false;
  const text = $('recipient').value.trim();
  const tw = window.tronWeb;
  const resolution = text && tw?.address ? resolveRecipient(tw, text) : null;
  $('confirm-resolved-row').hidden = !resolution?.virtual;
  $('recipient-resolved').textContent = !text ? ''
    : !tw?.address ? '连接 TronLink 后显示实际链上接收地址'
    : resolution ? recipientNotice(resolution) : '收款人 B 不是有效的 TRON 地址';
}

function onConfirmReceiver() {
  const tw = window.tronWeb;
  const resolution = tw?.address ? resolveRecipient(tw, $('recipient').value.trim()) : null;
  state.confirmedReceiver = $('confirm-resolved').checked && resolution?.virtual ? resolution.receiver.hex41 : null;
}

/** A as TronLink's node reports it, with every permission key as hex41 (the core helpers compare hex41). */
async function accountViaWallet(tw, ownerHex41) {
  const account = await tw.trx.getAccount(tw.address.fromHex(ownerHex41));
  if (!account?.address) throw Error('TronLink 的节点读不到 A（未激活？）');
  const fix = (p) => (p ? { ...p, keys: (p.keys ?? []).map((k) => ({ ...k, address: hex41(tw, k.address, 'permission key') })) } : p);
  return {
    ...account,
    address: hex41(tw, account.address, 'A'),
    owner_permission: fix(account.owner_permission),
    active_permission: account.active_permission?.map(fix),
    witness_permission: fix(account.witness_permission),
  };
}

// ------------------------------------------------------------------ one stable request per A + B + amount (survives refresh)

const storageKey = (address) => `wallet-transfer:${state.cfg.chainId}:${address}`;
function loadRequest(address) {
  try {
    return JSON.parse(sessionStorage.getItem(storageKey(address)) ?? 'null');
  } catch {
    return null;
  }
}
const saveRequest = (address, value) => sessionStorage.setItem(storageKey(address), JSON.stringify(value));
const forgetRequest = (address) => sessionStorage.removeItem(storageKey(address));

function requestIdFor(address, terms) {
  const key = JSON.stringify(terms);
  const known = loadRequest(address);
  if (known?.key === key) return known.requestId;
  const requestId = `wallet-${crypto.getRandomValues(new Uint32Array(3)).join('')}`.slice(0, 100);
  saveRequest(address, { key, requestId, sponsorId: null });
  return requestId;
}

// ------------------------------------------------------------------ wallet

function clearWallet(reason) {
  state.wallet = null;
  $('network').textContent = reason ?? '未连接';
  $('owner').textContent = '未连接';
  $('trx').textContent = '-';
  $('usdt').textContent = '-';
  $('plain-wallet').textContent = '';
}

async function currentWallet() {
  const tw = window.tronWeb;
  const address = connectedAccount(tw);
  const chainId = address ? chainIdFromGenesisBlockId((await tw.trx.getBlockByNumber(0))?.blockID) : null;
  return { tw, address, chainId, epoch: state.epoch };
}

function requireNoDrift(current, when) {
  if (!state.wallet) throw Error('请先连接 TronLink');
  const problems = walletDriftProblems({ planned: state.wallet, current });
  if (problems.length) {
    clearWallet('已变化，请重新连接');
    throw Error(`${when}：${problems.join('；')}。已清除待签计划，请重新连接后再准备`);
  }
}

/** Read A and the network from TronLink, then let the server check the network and A on its own node. */
async function readWallet() {
  const epoch = state.epoch;
  clearWallet('读取中…');
  const current = await currentWallet();
  if (!current.address) {
    clearWallet('未连接');
    throw Error(interpretConnectReply('').message);
  }
  $('owner').textContent = current.address;
  if (current.chainId !== state.cfg.chainId) {
    clearWallet(`不是 Nile（chainId ${current.chainId ?? '未知'}）`);
    throw Error('TronLink 当前网络不是 Nile：请在 TronLink 中切换到 Nile 后重新连接');
  }
  const s = await postJson('/wallet-transfer/status', { owner: current.address, chainId: current.chainId });
  if (epoch !== state.epoch) throw Error('读取期间 TronLink 的账户或网络发生变化；请重新连接');
  state.wallet = { address: current.address, hex41: hex41(current.tw, current.address, 'A'), chainId: current.chainId, epoch };
  $('network').textContent = `${s.network}（chainId ${s.chainId}，服务端节点已核对）`;
  $('owner').textContent = s.owner;
  $('trx').textContent = s.trxBalanceSun === undefined ? '-' : `${ethers.formatUnits(s.trxBalanceSun, 6)} TRX`;
  $('usdt').textContent = s.usdtBalance ?? '-';
  $('plain-wallet').textContent = s.plainWallet.ok
    ? '普通单签钱包：owner 权限只有 A 自己的密钥，可在 TronLink 中直接确认转账。'
    : `不能使用本入口：${s.plainWallet.problems.join('；')}`;
  if (!s.plainWallet.ok) state.wallet = null;

  const stored = loadRequest(current.address);
  state.task = stored?.sponsorId ? { sponsorId: stored.sponsorId, open: true } : null;
  setTransferState(null);
  if (stored?.sponsorId) {
    try {
      const r = await refreshTask('页面恢复：');
      if (needsPolling(r)) schedulePoll(0);
    } catch (e) {
      forgetRequest(current.address);
      state.task = null;
      setStatus(`之前记录的任务无法恢复（${errorText(e)}），已忘记该记录。`, true);
    }
  }
  return s;
}

async function connect() {
  const hasTronLink = !!(window.tronLink || window.tronWeb);
  let reply = hasTronLink ? { code: 200 } : undefined;
  if (typeof window.tronLink?.request === 'function') {
    reply = await window.tronLink.request({ method: 'tron_requestAccounts' }).catch((e) => e ?? '');
  }
  const verdict = interpretConnectReply(reply, { hasTronLink });
  if (verdict.state !== 'CONNECTED') throw Error(verdict.message);
  if (!(await waitForTronWeb(10_000))) throw Error(interpretConnectReply('').message);
  state.connectedOnce = true;
  const s = await readWallet();
  renderRecipient();
  if (state.wallet && !state.task) setStatus(`已连接 A ${s.owner}。填写收款人与金额后点「准备并签名转账」。`);
}

/** TronLink account / node / lock changes: discard anything prepared for the old wallet, then re-read (no new connect prompt). */
window.addEventListener('message', (e) => {
  if (e.source !== window) return;
  const action = walletChangeAction(e.data);
  if (!action || !state.connectedOnce) return;
  state.epoch += 1;
  clearWallet('已变化，正在重新读取…');
  setStatus(`TronLink 账户或网络已变化（${action}）：已清除待签计划，正在重新读取。`);
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => {
    refreshTimer = null;
    withBusy(async () => {
      const s = await readWallet();
      renderRecipient();
      if (state.wallet && !state.task) setStatus(`已重新读取：A ${s.owner}（Nile）。之前准备的转账不会被签名或提交；请重新点「准备并签名转账」。`);
    });
  }, 500);
});

// ------------------------------------------------------------------ transfer

function setTransferState(label) {
  $('transfer-state').textContent = label ?? '（无）';
}

function showTask(r) {
  const address = state.wallet?.address;
  if (r?.sponsorId) {
    state.task = { sponsorId: r.sponsorId, open: r.open };
    const stored = address ? loadRequest(address) : null;
    if (stored) saveRequest(address, { ...stored, sponsorId: r.sponsorId });
  }
  if (r?.transferStatus) setTransferState(`${r.transferStatus.label}${r.transferStatus.txID ? `（txID ${r.transferStatus.txID}）` : ''}`);
  $('task').textContent = JSON.stringify(r, null, 2);
  const code = r?.transferStatus?.code;
  if (address && (r?.done || r?.needNewRequest || FINAL_CODES.includes(code))) {
    const stored = loadRequest(address);
    if (stored) saveRequest(address, { key: null, requestId: null, sponsorId: stored.sponsorId });
  }
}

function report(r, prefix = '') {
  const code = r?.transferStatus?.code;
  const txID = r?.transferStatus?.txID ?? r?.txID;
  const reclaim = reclaimLine(r);
  if (code === 'SUCCESS') {
    const t = r.transfer;
    return setStatus(`${prefix}转账成功${t ? `：${t.from} → ${t.to}${t.virtualTo ? `（由虚拟收款地址 ${t.virtualTo} 解析）` : ''} ${t.amountText}，Transfer 事件${t.transferEventVerified ? '已核对' : '未核对'}` : ''}（txID ${txID}）${reclaim}${r.reclaimNote ? `\n${r.reclaimNote}` : ''}`);
  }
  if (code === 'SUBMITTED') return setStatus(`${prefix}已提交，等待确认（txID ${txID}）。页面只按该 txID 查询结果，不会为这笔请求生成新的转账。`);
  if (code === 'UNCONFIRMED') return setStatus(`${prefix}结果待核对（txID ${txID}）：只按该 txID 查链；在确认它未上链且已过期之前，不会生成第二笔转账。`, true);
  if (code === 'EXECUTION_FAILED') return setStatus(`${prefix}执行失败（txID ${txID}）：${r.receipt?.message ?? r.error ?? '链上执行失败'}${reclaim}`, true);
  if (code === 'MISMATCH' || code === 'FAILED') return setStatus(`${prefix}${r.transferStatus.label}：${r.message ?? r.error ?? ''}${reclaim}`, true);
  if (code === 'CANCELLED') return setStatus(`${prefix}已取消：这笔 USDT 转账没有提交。${reclaim}`, r?.reclaimStatus?.code === 'PENDING');
  if (r?.needResign || code === 'EXPIRED') {
    return setStatus(`${prefix}已过期：${r.message ?? '交易在提交前过期，未上链'}。原交易未提交；再点「准备并签名转账」会为同一笔请求准备一笔新交易，需重新签名。`, true);
  }
  if (r?.message) return setStatus(`${prefix}${r.message}`, !!(r.needNewRequest || r.conflict || r.refused || r.waitingCapacity));
  return setStatus(`${prefix}${r?.transferStatus?.label ?? r?.stage ?? r?.approvalState ?? '处理中'}`);
}

async function transfer() {
  clearTimeout(pollTimer);
  pollTimer = null;
  let current = await currentWallet();
  requireNoDrift(current, '准备前核对失败');
  const planned = state.wallet;
  const tw = current.tw;
  const decimals = state.cfg.usdt.decimals;
  const recipient = $('recipient').value.trim();
  const amountInput = $('amount').value.trim();
  const resolution = resolveRecipient(tw, recipient);
  const unconfirmed = receiverConfirmProblems(resolution, state.confirmedReceiver);
  if (unconfirmed.length) throw Error(unconfirmed.join('；'));
  const toHex41 = resolution.receiver.hex41;
  if (toHex41 === planned.hex41) throw Error('收款人 B 不能是 A 自己');
  const amount = parseTokenAmount(amountInput, decimals);
  if (amount === null) throw Error(`金额必须是大于 0、最多 ${decimals} 位小数的数字`);

  const requestId = requestIdFor(planned.address, [toHex41, amount.toString()]);
  const r = await postJson('/wallet-transfer/prepare', { requestId, chainId: planned.chainId, owner: planned.address, recipient, amount: amountInput });
  if (r.conflict) {
    if (r.conflict.mode === 'WALLET_USDT_TRANSFER') state.task = { sponsorId: r.conflict.sponsorId, open: r.conflict.open };
    $('task').textContent = JSON.stringify(r, null, 2);
    return setStatus(r.message, true);
  }
  showTask(r);
  if (r.done || !r.next) return report(r);
  const next = r.next;

  const problems = checkBeforeSign(ethers, {
    next, account: await accountViaWallet(tw, planned.hex41), ownerHex41: planned.hex41, ownerBase58: planned.address,
    tokenHex41: state.cfg.usdt.hex41, toHex41, amount, feeLimit: state.cfg.feeLimit, windowMs: state.cfg.windowMs,
    nowMs: Date.now(), minRemainingMs: BEFORE_SIGN_MIN_MS,
  });
  if (problems.length) throw Error('本地核对失败，未签名：' + problems.join('；'));
  current = await currentWallet();
  requireNoDrift(current, '签名前核对失败');

  setTransferState('等待钱包签名');
  setStatus([
    '请在 TronLink 中核对并确认：',
    `从 A　${planned.address}`,
    `到 B　${tw.address.fromHex(toHex41)}${resolution.virtual ? `（实际链上接收地址；你输入的 ${resolution.entered.base58} 是虚拟收款地址）` : ''}`,
    `代币　${state.cfg.usdt.symbol}（${state.cfg.usdt.address}）`,
    `金额　${ethers.formatUnits(amount, decimals)} ${state.cfg.usdt.symbol}`,
    '',
    next.signerNote,
    '在钱包中拒绝则不会上链。',
  ].join('\n'));

  let signed;
  try {
    signed = await tw.trx.sign(structuredClone(next.tx));
  } catch (e) {
    setTransferState('等待钱包签名（未签名）');
    return setStatus(`TronLink 未签名（${errorText(e)}）；没有提交任何交易。可再点「准备并签名转账」继续同一笔，或点「取消未提交的转账」。`, true);
  }
  current = await currentWallet();
  const drift = walletDriftProblems({ planned, current });
  const after = checkAfterSign({ prepared: next.tx, signed, nowMs: Date.now(), minRemainingMs: AFTER_SIGN_MIN_MS });
  if (drift.length || after.length || !appendsOneSignature(next.tx, signed)) {
    if (drift.length) clearWallet('已变化，请重新连接');
    throw Error(`签名后核对失败，已丢弃该签名、未提交：${[...drift, ...after].join('；')}`);
  }

  const out = await postJson('/wallet-transfer/broadcast', { sponsorId: r.sponsorId, operationId: next.operationId, signed });
  showTask(out);
  report(out);
  if (needsPolling(out)) schedulePoll(0);
}

async function refreshTask(prefix = '') {
  const r = await postJson('/wallet-transfer/task-status', { sponsorId: state.task.sponsorId });
  showTask(r);
  report(r, prefix);
  return r;
}

/** Sequential status polling after a submit: one request at a time, stops on a final state, a page leave or POLL_MAX. */
function schedulePoll(round) {
  clearTimeout(pollTimer);
  if (round >= POLL_MAX) return;
  pollTimer = setTimeout(() => {
    pollTimer = null;
    if (state.busy) return schedulePoll(round);
    withBusy(async () => {
      const r = await refreshTask();
      if (needsPolling(r)) schedulePoll(round + 1);
    });
  }, POLL_INTERVAL_MS);
}

async function cancelTask() {
  clearTimeout(pollTimer);
  pollTimer = null;
  const r = await postJson('/wallet-transfer/cancel', { sponsorId: state.task.sponsorId, reason: 'cancelled on the wallet-transfer page' });
  showTask(r);
  report(r);
  if (needsPolling(r)) schedulePoll(0);
}

async function init() {
  state.cfg = await getJson('/wallet-transfer/config.json');
  const bandwidth = state.cfg.bandwidthMode === 'FREE_OR_STAKED'
    ? '带宽：A 的免费带宽足够时会使用 A 的免费带宽，不足时由 R 委托'
    : '带宽：由 R 补足 A 的质押带宽池';
  $('mode').textContent = `网络 ${state.cfg.network}；服务方 R ${state.cfg.relayer}；USDT ${state.cfg.usdt.address}；${bandwidth}；能量不足部分由 R 委托；委托在交易完成后回收；`
    + (state.cfg.broadcastEnabled ? '服务端提交已启用（只提交一次，结果不明时按 txID 查链）' : '服务端未启用提交：只能查询，不会发送任何交易');
  $('connect').onclick = () => withBusy(connect);
  $('transfer').onclick = () => withBusy(transfer);
  $('task-status').onclick = () => withBusy(() => refreshTask());
  $('cancel').onclick = () => withBusy(cancelTask);
  $('recipient').addEventListener('input', renderRecipient);
  $('confirm-resolved').addEventListener('change', onConfirmReceiver);
  updateButtons();
}
modeSwitch = createWalletModeSwitch({
  officialPanel:$('official-wallet-panel'),localPanel:$('local-wallet-panel'),frame:$('local-wallet-frame'),
  officialButton:$('official-mode'),localButton:$('local-mode'),label:$('signing-mode'),
  canSwitch:()=>!state.busy&&!state.task?.open,
  onBlocked:()=>setStatus('请先完成或取消当前操作，再切换签名模式。',true),
});
window.addEventListener('message',event=>{
  const busy=localWalletBusyMessage(event,window.location.origin,$('local-wallet-frame').contentWindow);
  if(busy!==null)modeSwitch.setLocalBusy(busy);
});
init().catch((e) => setStatus(errorText(e), true));
