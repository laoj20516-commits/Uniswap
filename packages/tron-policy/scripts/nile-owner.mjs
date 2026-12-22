// Browser side of the owner flow. Runs the delivered wallet-client.mjs unchanged against the
// TronLink-injected tronWeb; every wallet prompt comes from wallet-client itself. Its calls broadcast
// through TronLink, so txIDs are looked up from the owner's on-chain history afterwards.
import { approveBase, permitAndActivate, verifySpender } from '/wallet-client.mjs';
import { NILE, chainIdFromGenesisBlockId } from '/nile-deploy-core.mjs';

const $ = (id) => document.getElementById(id);
const state = { config: null, address: null, verified: false, busy: false };
const SIG_WINDOW_SECONDS = 3600;
const MAX_UINT256 = (1n << 256n) - 1n;
let walletTimer = null;
let lookupTimer = null;

function clearTimer(id) {
  if (id !== null) { clearInterval(id); clearTimeout(id); }
  return null;
}
window.addEventListener('pagehide', () => {
  walletTimer = clearTimer(walletTimer);
  lookupTimer = clearTimer(lookupTimer);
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
async function getJson(url) {
  const r = await fetch(url);
  const body = await r.json().catch(() => ({ error: `HTTP ${r.status}` }));
  if (!r.ok) throw Error(body.error ?? `HTTP ${r.status}`);
  return body;
}
const usdt = (units) => (BigInt(units) === MAX_UINT256 ? '无限额（2^256-1）' : (Number(units) / 1e6).toFixed(6) + ' USDT');
const utc = (secs) => new Date(Number(secs) * 1000).toISOString();

function updateButtons() {
  const ready = !!state.address && !state.busy;
  const live = ready && !!state.config?.broadcastEnabled;
  $('connect').disabled = state.busy;
  $('verify').disabled = !ready;
  $('approve-reviewed').disabled = !live || !state.verified;
  $('approve-max-reviewed').disabled = !live || !state.verified;
  $('activate-reviewed').disabled = !live || !state.verified;
  $('approve').disabled = !live || !state.verified || !$('approve-reviewed').checked;
  $('approve-max').disabled = !live || !state.verified || !$('approve-max-reviewed').checked;
  $('activate').disabled = !live || !state.verified || !$('activate-reviewed').checked;
  $('refresh-state').disabled = state.busy;
  $('lookup').disabled = state.busy;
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

// wallet-client re-checks network and owner itself; this also catches an account switch in TronLink.
async function wallet() {
  const tw = window.tronWeb;
  if (!tw || tw.defaultAddress?.base58 !== state.address) throw Error('TronLink 当前地址已变化，请重新连接');
  const genesis = await tw.trx.getBlockByNumber(0);
  if (chainIdFromGenesisBlockId(genesis?.blockID) !== NILE.chainId) throw Error('TronLink 已不在 Nile 网络');
  return tw;
}

function renderPolicy() {
  const m = state.config.manifest;
  const p = m.policy;
  $('policy').textContent = JSON.stringify({
    spender: m.spender,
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

async function lookup(sinceMs) {
  const { transactions } = await getJson(`/owner-activity?since=${sinceMs}`);
  $('activity').textContent = transactions.length ? JSON.stringify(transactions, null, 2) : '（暂无）';
  return transactions;
}
// TronGrid indexes account history a few seconds after the block; poll briefly, then leave it to the button.
function lookupSoon(sinceMs, wanted) {
  lookupTimer = clearTimer(lookupTimer);
  let rounds = 0;
  const tick = async () => {
    rounds += 1;
    try {
      const txs = await lookup(sinceMs);
      const done = txs.some((t) => t.action === wanted && (t.status === 'SUCCESS' || t.status === 'FAILED'));
      if (done || rounds >= 20) {
        lookupTimer = null;
        await refreshPolicyState();
        setStatus(done ? `${wanted} 已上链，记录见下方。` : `暂未查到 ${wanted} 的链上记录。请稍后点“查链”，不要重复发送。`, !done);
        return;
      }
    } catch (e) {
      setStatus('查链失败：' + errorText(e) + '。请稍后点“查链”，不要重复发送。', true);
    }
    lookupTimer = setTimeout(tick, 3000);
  };
  lookupTimer = setTimeout(tick, 3000);
}

async function connect() {
  state.address = null;
  state.verified = false;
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

async function verify() {
  const tw = await wallet();
  setStatus('wallet-client.verifySpender 核验中…');
  const { h } = await verifySpender(tw, state.config.manifest, state.config.abis);
  if (h.toLowerCase() !== state.config.manifest.policyHash.toLowerCase()) throw Error('policyHash 与可信配置不一致');
  state.verified = true;
  setStatus(`核验通过：网络、owner、三份代码哈希、工厂配置与登记、policyHash 和全部 Policy 字段一致。\npolicyHash ${h}`);
  await refreshPolicyState();
}

async function baseAllowance(token) {
  const m = state.config.manifest;
  return BigInt((await token.allowance(m.policy.owner, m.permit2).call()).toString());
}

async function approve() {
  const tw = await wallet();
  const { token } = await verifySpender(tw, state.config.manifest, state.config.abis);
  const current = await baseAllowance(token);
  // approveBase only accepts 0 or exactly lifetimeBudget; a larger existing allowance already satisfies the Spender.
  if (current > BigInt(state.config.manifest.policy.lifetimeBudget)) {
    $('approve-reviewed').checked = false;
    setStatus(`底层授权已是 ${usdt(current)}，不少于终身预算，无需再次授权。`);
    return refreshPolicyState();
  }
  const since = Date.now() - 10000;
  setStatus('wallet-client.approveBase：请在 TronLink 弹窗中核对后确认。');
  const r = await approveBase(tw, state.config.manifest, state.config.abis);
  $('approve-reviewed').checked = false;
  if (r?.alreadyApproved) {
    setStatus('底层授权已等于终身预算，无需再次授权。');
    return refreshPolicyState();
  }
  setStatus('approveBase 已返回，正在查链确认…');
  lookupSoon(since, 'approve');
}

// Not part of wallet-client: the delivered client only requests a finite allowance. The Spender
// accepts any base allowance >= its needs; the test token requires zero before a new nonzero value.
async function approveUnlimited() {
  const tw = await wallet();
  const m = state.config.manifest;
  const { token } = await verifySpender(tw, m, state.config.abis);
  const current = await baseAllowance(token);
  $('approve-max-reviewed').checked = false;
  if (current === MAX_UINT256) {
    setStatus('底层授权已是无限额，无需再次授权。');
    return refreshPolicyState();
  }
  if (current !== 0n) throw Error(`底层授权当前为 ${usdt(current)}，不是 0。测试代币要求先显式清零，本页不会自动清零。`);
  const since = Date.now() - 10000;
  setStatus('无限额底层授权：TronLink 将请求 approve(Permit2, 2^256-1)。请选择「信任该合约并授权默认值」，不要填写自定义额度，并在约 60 秒内确认。');
  await token.approve(m.permit2, MAX_UINT256.toString()).send({ feeLimit: m.feeLimit, shouldPollResponse: true });
  setStatus('无限额 approve 已返回，正在查链确认…');
  lookupSoon(since, 'approve');
}

async function activate() {
  const tw = await wallet();
  const block = await tw.trx.getCurrentBlock();
  const now = Math.floor(block.block_header.raw_data.timestamp / 1000);
  const sigDeadline = Math.min(Number(state.config.manifest.policy.activationDeadline), now + SIG_WINDOW_SECONDS);
  const since = Date.now() - 10000;
  setStatus(`wallet-client.permitAndActivate：TronLink 会先请求 Permit2 类型消息签名（sigDeadline ${utc(sigDeadline)}），再请求激活交易。`);
  const r = await permitAndActivate(tw, state.config.manifest, state.config.abis, sigDeadline);
  $('activate-reviewed').checked = false;
  setStatus(`permitAndActivate 返回 ${r.status}，正在查链确认…`);
  lookupSoon(since, 'activate');
}

async function init() {
  state.config = await getJson('/owner-config.json');
  $('broadcast-mode').textContent = state.config.broadcastEnabled
    ? '广播：已开启（服务以 --enable-broadcast 启动）。'
    : '广播：未开启。只能核验；需要授权或激活时用 --enable-broadcast 重启服务。';
  renderPolicy();
  updateButtons();
}

$('connect').addEventListener('click', () => withBusy(connect));
$('verify').addEventListener('click', () => withBusy(verify));
$('approve').addEventListener('click', () => withBusy(approve));
$('approve-max').addEventListener('click', () => withBusy(approveUnlimited));
$('activate').addEventListener('click', () => withBusy(activate));
$('refresh-state').addEventListener('click', () => withBusy(refreshPolicyState));
$('lookup').addEventListener('click', () => withBusy(() => lookup(Date.now() - 24 * 3600 * 1000)));
$('approve-reviewed').addEventListener('change', updateButtons);
$('approve-max-reviewed').addEventListener('change', updateButtons);
$('activate-reviewed').addEventListener('change', updateButtons);
init().catch((e) => setStatus('无法读取 owner 配置：' + errorText(e), true));
