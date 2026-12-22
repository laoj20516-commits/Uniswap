// Browser side of the Nile wallet-signer page. The wallet only signs the TIP-712 Execute the local server
// prepared; this page never calls trx.sign, sendRawTransaction or contract().send().
import { NILE, chainIdFromGenesisBlockId } from './gov-core.mjs';

const $ = (id) => document.getElementById(id);
const state = { cfg: null, busy: false, wallet: null, plan: null, signed: false, lastPlanId: null, pollTimer: null };

const errorText = (e) => (typeof e === 'string' ? e : e?.message ?? JSON.stringify(e));
const show = (id, value) => {
  $(id).textContent = typeof value === 'string' ? value : JSON.stringify(value, null, 2);
};
function setStatus(text, isError = false) {
  $('status').textContent = text;
  $('status').className = isError ? 'error' : '';
  if (isError) $('status').scrollIntoView({ block: 'center' });
}

async function call(pathname, body) {
  const r = await fetch(pathname, body === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const out = await r.json().catch(() => ({ error: `HTTP ${r.status}` }));
  if (!r.ok) throw Error(out.error ?? `HTTP ${r.status}`);
  return out;
}

function stopPolling() {
  if (state.pollTimer !== null) {
    clearInterval(state.pollTimer);
    state.pollTimer = null;
  }
}

function waitForTronWeb(timeoutMs) {
  return new Promise((resolve) => {
    const started = Date.now();
    const check = () => {
      const tw = window.tronWeb;
      if (tw && tw.ready && tw.defaultAddress && tw.defaultAddress.base58) {
        stopPolling();
        resolve(tw);
      } else if (Date.now() - started > timeoutMs) {
        stopPolling();
        resolve(null);
      }
    };
    stopPolling();
    state.pollTimer = setInterval(check, 200);
    check();
  });
}

/** The plan to re-check: the one relayed from this page, else the latest recorded execution (after a reload). */
function recheckTarget() {
  const executions = state.cfg?.executions ?? [];
  return executions.find((x) => x.planId === state.lastPlanId)?.planId ?? executions[executions.length - 1]?.planId ?? null;
}

function updateButtons() {
  const idle = !state.busy && !!state.cfg;
  const executed = !!state.cfg?.executions?.find((x) => x.planId === state.plan?.planId);
  $('connect').disabled = !idle;
  $('plan').disabled = !idle || !state.wallet;
  $('sign').disabled = !idle || !state.plan || state.signed || executed;
  $('relay').disabled = !idle || !state.cfg.broadcastEnabled || !state.signed || executed;
  $('recheck').disabled = !idle || !recheckTarget();
  $('refresh').disabled = !idle;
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

async function loadConfig() {
  state.cfg = await call('/config.json');
  show('config', {
    网络: `Nile（chainId ${state.cfg.chainId}）`, 账户: state.cfg.account,
    ...(state.cfg.newAccount ? { 新账户: `唯一签名人 ${state.cfg.newAccount.signer}，门槛 ${state.cfg.newAccount.threshold}；未部署时首笔执行由工厂一并部署` } : {}),
    工厂: state.cfg.factory, USDT: state.cfg.token,
    Permit2: state.cfg.permit2, 节点: state.cfg.node, 中继账户: state.cfg.relayer, 计划额度: state.cfg.amount,
    已记录的执行: state.cfg.executions.length ? state.cfg.executions : '无',
  });
  $('mode').textContent = state.cfg.broadcastEnabled
    ? '本地服务已开启广播（--enable-broadcast）：点“中继广播”会由中继账户真实发送到 Nile。'
    : '本地服务未开启广播：可以申请计划、钱包签名并在 Nile 模拟，不会发送任何交易。';
}

async function refreshFacts() {
  show('facts', await call('/facts'));
}

/** Right after the connect prompt the wallet may still be switching its node, so the first read can fail once. */
async function readGenesis(tw) {
  try {
    return await tw.trx.getBlockByNumber(0);
  } catch {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    return tw.trx.getBlockByNumber(0).catch((e) => {
      throw Error(`通过钱包读取网络失败（${errorText(e)}）。请确认钱包已解锁并选中 Nile，再点一次“连接钱包”`);
    });
  }
}

async function connect() {
  await loadConfig();
  state.wallet = null;
  state.plan = null;
  state.signed = false;
  if (window.tronLink && typeof window.tronLink.request === 'function') {
    await window.tronLink.request({ method: 'tron_requestAccounts' }).catch(() => null);
  }
  setStatus('等待钱包注入 tronWeb（最多 10 秒）…');
  const tw = await waitForTronWeb(10000);
  if (!tw) throw Error('钱包没有提供可用的 tronWeb：请在 imToken 的 TRON 钱包里打开本页，或在装有 TronLink 的浏览器里解锁并授权本页');
  const chainId = chainIdFromGenesisBlockId((await readGenesis(tw))?.blockID);
  const signFn = typeof tw.trx.signTypedData === 'function' ? 'signTypedData' : typeof tw.trx._signTypedData === 'function' ? '_signTypedData' : null;
  state.wallet = { address: tw.defaultAddress.base58, chainId, signFn };
  show('wallet', { 地址: state.wallet.address, 网络: chainId === NILE.chainId ? 'Nile' : `不是 Nile（chainId ${chainId}）`, TIP712方法: signFn ?? '无' });
  if (chainId !== NILE.chainId) {
    state.wallet = null;
    throw Error('钱包当前不在 Nile，请在钱包里切换到 Nile 测试网后重新连接');
  }
  if (!signFn) {
    state.wallet = null;
    throw Error('钱包没有 TIP-712 签名方法（trx.signTypedData / trx._signTypedData）');
  }
  setStatus(`已连接 ${state.wallet.address}（Nile）。`);
}

async function requestPlan() {
  state.plan = null;
  state.signed = false;
  const tw = window.tronWeb;
  if (!tw || tw.defaultAddress?.base58 !== state.wallet.address) throw Error('钱包当前地址已变化，请重新连接');
  state.plan = await call('/plan', { controller: state.wallet.address });
  state.lastPlanId = state.plan.planId;
  show('detail', { 计划: state.plan.summary, 钱包将显示的签名数据: state.plan.typedData });
  setStatus(`计划 ${state.plan.planId} 已生成，${state.plan.summary.截止} 前有效。核对后点“钱包签名”。`);
}

async function sign() {
  const tw = window.tronWeb;
  const p = state.plan;
  if (!tw || tw.defaultAddress?.base58 !== p.controller) throw Error(`钱包当前地址不是计划签名人 ${p.controller}，请切回该地址`);
  const t = p.typedData;
  setStatus('请在钱包里逐项核对后签名…');
  const signature = await tw.trx[state.wallet.signFn](t.domain, t.types, t.message);
  if (typeof signature !== 'string') throw Error('钱包返回的不是字符串签名');
  const out = await call('/signature', { planId: p.planId, signature });
  state.signed = true;
  await loadConfig();
  show('detail', { 计划: p.summary, 签名: signature, 服务端验证与模拟: out });
  setStatus(`签名还原为 ${out.recovered}，${out.verification}，${out.method} 在 Nile 模拟成功（Energy ${out.energy}）。${state.cfg.broadcastEnabled ? '可以中继广播。' : '服务未开启广播，不会发送。'}`);
}

async function relay() {
  const out = await call('/relay', { planId: state.plan.planId });
  state.signed = false;
  await loadConfig();
  show('detail', out);
  await refreshFacts();
  const failed = out.status !== 'SUCCESS' || (out.evidence ?? []).some((c) => !c.pass);
  setStatus(`执行：${out.status}，txID ${out.txID}，Energy ${out.energy}${failed ? '（有检查未通过，见下方）' : '，全部核对通过'}`, failed);
}

async function recheck() {
  const out = await call('/recheck', { planId: recheckTarget() });
  await loadConfig();
  show('detail', out);
  setStatus(`链上 ${out.chain}（txID ${out.txID}），记录状态 ${out.status}`);
}

window.addEventListener('pagehide', () => {
  stopPolling();
  state.signed = false;
});
$('connect').addEventListener('click', () => withBusy(connect));
$('plan').addEventListener('click', () => withBusy(requestPlan));
$('sign').addEventListener('click', () => withBusy(sign));
$('relay').addEventListener('click', () => withBusy(relay));
$('recheck').addEventListener('click', () => withBusy(recheck));
$('refresh').addEventListener('click', () => withBusy(refreshFacts));

(async () => {
  try {
    await loadConfig();
    await refreshFacts();
    setStatus('已读取。先连接钱包。');
  } catch (e) {
    setStatus(errorText(e), true);
  }
  updateButtons();
})();
