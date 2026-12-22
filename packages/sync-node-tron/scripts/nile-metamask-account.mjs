// Browser side of the Nile MetaMask account page. MetaMask (Tron Snap, through the TRON wallet adapter) only signs
// the transaction the local server built; the server checks it and, when broadcasting is enabled, sends it.
import { MetaMaskAdapter } from '/vendor/metamask-tron-adapter.mjs';

const NILE_CHAIN_ID_HEX = '0xcd8690dc';
const $ = (id) => document.getElementById(id);
const state = { cfg: null, busy: false, adapter: null, address: null, plan: null, signed: false, lastPlanId: null };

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

/** The plan to re-check: the one sent from this page, else the latest recorded execution (after a reload). */
function recheckTarget() {
  const executions = state.cfg?.executions ?? [];
  return executions.find((x) => x.planId === state.lastPlanId)?.planId ?? executions[executions.length - 1]?.planId ?? null;
}

function updateButtons() {
  const idle = !state.busy && !!state.cfg;
  const sent = !!state.cfg?.executions?.find((x) => x.planId === state.plan?.planId);
  $('connect').disabled = !idle;
  $('plan').disabled = !idle || !state.address;
  $('sign').disabled = !idle || !state.plan || state.signed || sent;
  $('broadcast').disabled = !idle || !state.cfg.broadcastEnabled || !state.signed || sent;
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
    网络: `Nile（chainId ${state.cfg.chainId}）`, 工厂: state.cfg.factory, USDT: state.cfg.token, Permit2: state.cfg.permit2, 节点: state.cfg.node,
    额度策略: `USDT → Permit2：无限（uint256 max）；Permit2 → 节点：${state.cfg.amount}，${state.cfg.permit2ExpirationHours} 小时后到期`,
    已记录的执行: state.cfg.executions.length ? state.cfg.executions : '无',
  });
  $('mode').textContent = state.cfg.broadcastEnabled
    ? '本地服务已开启广播（--enable-broadcast）：点“广播”会把 MetaMask 签好的交易真实发送到 Nile。'
    : '本地服务未开启广播：可以申请计划、在 MetaMask 里签名并由服务端核对，不会发送任何交易。';
}

async function refreshFacts() {
  show('facts', await call('/facts' + (state.address ? `?owner=${encodeURIComponent(state.address)}` : '')));
}

async function currentNile() {
  const network = await state.adapter.network();
  if (network.chainId !== NILE_CHAIN_ID_HEX) throw Error(`MetaMask 当前不在 Nile（chainId ${network.chainId}），请重新连接`);
  if (state.adapter.address !== state.address) throw Error('MetaMask 当前地址已变化，请重新连接');
}

async function connect() {
  await loadConfig();
  state.plan = null;
  state.signed = false;
  state.address = null;
  if (!state.adapter) {
    state.adapter = new MetaMaskAdapter();
    state.adapter.on('accountsChanged', () => {
      state.address = null;
      state.plan = null;
      state.signed = false;
      show('wallet', '（MetaMask 账户已变化，请重新连接）');
      updateButtons();
    });
  }
  setStatus('请在 MetaMask 里批准连接…');
  await state.adapter.connect();
  if (!state.adapter.address) throw Error('MetaMask 没有返回 Tron 地址：请在 MetaMask 里启用 Tron 账户并批准本页');
  setStatus('请在 MetaMask 里批准切换到 Nile…');
  await state.adapter.switchChain(NILE_CHAIN_ID_HEX);
  state.address = state.adapter.address;
  await currentNile();
  show('wallet', { 地址: state.address, 网络: 'Nile（0xcd8690dc）', 钱包: 'MetaMask（Tron Snap）' });
  setStatus(`已连接 ${state.address}（Nile）。`);
  await refreshFacts();
}

async function requestPlan() {
  state.plan = null;
  state.signed = false;
  await currentNile();
  state.plan = await call('/plan', { owner: state.address });
  state.lastPlanId = state.plan.planId;
  show('detail', { 计划: state.plan.summary });
  setStatus(`计划 ${state.plan.planId} 已生成，交易 ${state.plan.summary.签名有效期至} 前有效。核对后点“MetaMask 签名”。`);
}

async function sign() {
  const p = state.plan;
  await currentNile();
  if (state.address !== p.owner) throw Error(`MetaMask 当前地址不是计划发送人 ${p.owner}`);
  setStatus('请在 MetaMask 里核对后签名…');
  const signedTx = await state.adapter.signTransaction(p.transaction);
  const out = await call('/signed', { planId: p.planId, signed: signedTx });
  state.signed = true;
  show('detail', { 计划: p.summary, 服务端核对: out });
  setStatus(`MetaMask 返回的交易与构建的一致，签名还原为 ${out.recovered}。${out.broadcastEnabled ? '可以广播。' : '服务未开启广播，不会发送。'}`);
}

async function broadcast() {
  const out = await call('/broadcast', { planId: state.plan.planId });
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
  state.signed = false;
});
$('connect').addEventListener('click', () => withBusy(connect));
$('plan').addEventListener('click', () => withBusy(requestPlan));
$('sign').addEventListener('click', () => withBusy(sign));
$('broadcast').addEventListener('click', () => withBusy(broadcast));
$('recheck').addEventListener('click', () => withBusy(recheck));
$('refresh').addEventListener('click', () => withBusy(refreshFacts));

(async () => {
  try {
    await loadConfig();
    await refreshFacts();
    setStatus('已读取。先连接 MetaMask。');
  } catch (e) {
    setStatus(errorText(e), true);
  }
  updateButtons();
})();
