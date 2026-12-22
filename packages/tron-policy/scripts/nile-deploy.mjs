// Browser side of the Nile signer. The only wallet prompts are tronLink account access and trx.sign
// for a transaction this page has checked itself: deployments against the local artifact, execute()
// against its own encoding of the amount for the verified Spender.
import {
  KINDS,
  MIN_REMAINING_MS,
  NILE,
  chainIdFromGenesisBlockId,
  checkCallTx,
  checkDeployTx,
  expectedCreationCode,
  factoryConstructorArgs,
} from './nile-deploy-core.mjs';

const ethers = window.ethers;
const EXECUTE = new ethers.Interface(['function execute(uint160 amount)']);
const $ = (id) => document.getElementById(id);
const state = { config: null, wallet: null, built: null, busy: false, last: null };
let walletTimer = null;
let countdownTimer = null;
let receiptTimer = null;

function clearTimer(id) {
  if (id !== null) clearInterval(id);
  return null;
}
function stopTimers() {
  walletTimer = clearTimer(walletTimer);
  countdownTimer = clearTimer(countdownTimer);
  receiptTimer = clearTimer(receiptTimer);
}
window.addEventListener('pagehide', stopTimers);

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
function hexToUtf8(hex) {
  try { return ethers.toUtf8String('0x' + String(hex).replace(/^0x/, '')); } catch { return String(hex); }
}
const MAX_UINT256 = (1n << 256n) - 1n;
const usdt = (units) => (BigInt(units) === MAX_UINT256 ? '无限额（2^256-1）' : (Number(units) / 1e6).toFixed(6) + ' USDT');

function remainingMs() {
  return state.built ? state.built.tx.raw_data.expiration - Date.now() : 0;
}
function updateButtons() {
  const connected = !!state.wallet;
  const policy = state.config?.policy;
  $('connect').disabled = state.busy;
  $('build-token').disabled = state.busy || !connected;
  $('build-factory').disabled = state.busy || !connected;
  $('build-execute').disabled = state.busy || !connected || !policy || state.wallet?.address !== policy.operator;
  $('refresh-state').disabled = state.busy || !policy;
  const signable = !!state.built && !state.built.blocked && !state.built.signed && remainingMs() > MIN_REMAINING_MS;
  $('reviewed').disabled = state.busy || !signable;
  if (!signable) $('reviewed').checked = false;
  $('sign').disabled = state.busy || !signable || !$('reviewed').checked || !state.config?.broadcastEnabled;
  $('check').disabled = state.busy || !state.last;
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

async function assertWalletUnchanged(tw) {
  if (!tw || tw.defaultAddress?.base58 !== state.wallet.address) throw Error('TronLink 当前地址已变化，请重新连接');
  const genesis = await tw.trx.getBlockByNumber(0);
  if (chainIdFromGenesisBlockId(genesis?.blockID) !== NILE.chainId) throw Error('TronLink 已不在 Nile 网络');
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

async function loadAttempts() {
  const { deployments, executions } = await getJson('/attempts');
  $('attempts').textContent = deployments.length || executions.length ? JSON.stringify({ deployments, executions }, null, 2) : '（无）';
  const latest = [...deployments.map((e) => ({ ...e, type: 'deploy' })), ...executions.map((e) => ({ ...e, type: 'execute' }))]
    .sort((a, b) => a.at.localeCompare(b.at)).at(-1);
  if (latest) state.last = { txID: latest.txID, type: latest.type, kind: latest.kind };
  const lastToken = deployments.filter((a) => a.kind === 'token').at(-1);
  if (lastToken && !$('token').value) $('token').value = lastToken.expectedContract;
}

function renderPolicy() {
  const p = state.config?.policy;
  if (!p) return;
  $('policy').textContent = JSON.stringify({
    spender: p.spender,
    operator: p.operator,
    owner: p.owner,
    treasury: p.treasury,
    token: p.token,
    maxPerOperation: usdt(p.maxPerOperation),
    maxPerDayUtc: usdt(p.maxPerDay),
    lifetimeBudget: usdt(p.lifetimeBudget),
    validAfterUtc: new Date(Number(p.validAfter) * 1000).toISOString(),
    expirationUtc: new Date(Number(p.expiration) * 1000).toISOString(),
  }, null, 2);
  if (!$('amount').value) $('amount').value = p.executeAmount;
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
  state.wallet = null;
  state.built = null;
  renderSummary();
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
  if (tw.address.toHex(NILE.permit2).toLowerCase() !== NILE.permit2Hex) throw Error('地址编码自检失败');
  const address = tw.defaultAddress.base58;
  const [balanceSun, resources] = await Promise.all([tw.trx.getBalance(address), tw.trx.getAccountResources(address)]);
  state.wallet = { address, hex41: tw.address.toHex(address).toLowerCase() };
  const policy = state.config?.policy;
  const role = policy && address === policy.operator ? 'operator' : policy && address === policy.owner ? 'owner/deployer' : '其他';
  $('wallet').textContent = JSON.stringify({
    network: 'Nile',
    address,
    role,
    trx: Number(balanceSun) / 1e6,
    energyAvailable: (resources.EnergyLimit ?? 0) - (resources.EnergyUsed ?? 0),
    freeBandwidthAvailable: (resources.freeNetLimit ?? 0) - (resources.freeNetUsed ?? 0),
  }, null, 2);
  setStatus(role === 'operator' ? '已连接 operator。可以构建 execute。' : '已连接 Nile。');
}

function renderSummary() {
  const b = state.built;
  if (!b) {
    $('summary').textContent = '尚未构建。';
    return;
  }
  const secs = Math.max(0, Math.floor(remainingMs() / 1000));
  const common = { txID: b.summary.txID, feeLimitTrx: b.summary.feeLimitSun / 1e6 + '（上限，按实际能量扣费）', expiresInSeconds: secs, pageChecks: b.problems.length ? b.problems : 'all passed' };
  $('summary').textContent = JSON.stringify(b.type === 'deploy'
    ? { action: '部署合约', contract: b.summary.name, deployer: b.summary.owner, expectedContract: b.summary.expectedContract, tokenArgument: b.summary.token, creationCodeBytes: b.summary.creationCodeBytes, creationCodeKeccak: b.summary.creationCodeKeccak, ...common }
    : { action: 'Policy execute 扣款', signer: b.summary.operator, spender: b.summary.spender, amount: usdt(b.summary.amount), recipientTreasury: b.summary.treasury, simulatedEnergy: b.summary.simulatedEnergy, calldata: b.data, ...common }, null, 2);
}
function startCountdown() {
  countdownTimer = clearTimer(countdownTimer);
  countdownTimer = setInterval(() => {
    renderSummary();
    updateButtons();
    if (remainingMs() <= MIN_REMAINING_MS) {
      countdownTimer = clearTimer(countdownTimer);
      if (state.built && !state.built.blocked && !state.built.signed) setStatus('交易即将过期，请重新构建。', true);
    }
  }, 1000);
}
function finishBuild(built) {
  state.built = built;
  renderSummary();
  if (built.problems.length) {
    setStatus('页面核对未通过，不能签名：\n' + built.problems.join('\n'), true);
    return;
  }
  setStatus(state.config.broadcastEnabled
    ? '核对通过。请检查第 4 步内容，勾选确认后签名。'
    : '核对通过，但广播未开启（服务需以 --enable-broadcast 启动），签名按钮保持禁用。');
  startCountdown();
}

async function buildDeploy(kind) {
  state.built = null;
  renderSummary();
  const tw = window.tronWeb;
  await assertWalletUnchanged(tw);
  const token = kind === 'factory' ? $('token').value.trim() : '';
  if (kind === 'factory' && !tw.isAddress(token)) throw Error('请填写已部署的测试代币地址');
  setStatus('本地服务正在构建并核对交易…');
  const query = new URLSearchParams({ kind, owner: state.wallet.address });
  if (token) query.set('token', token);
  const { tx, summary } = await getJson('/build?' + query.toString());
  const artifact = await getJson('/artifact/' + KINDS[kind]);
  let args = [];
  if (kind === 'factory') {
    const reproduction = await getJson('/reproduction.json');
    args = factoryConstructorArgs(ethers, { tokenHex41: tw.address.toHex(token).toLowerCase(), permit2Hex41: NILE.permit2Hex, permit2RuntimeHash: reproduction.onChainRuntimeHash });
  }
  const creationCode = expectedCreationCode(ethers, artifact, args);
  const { problems, summary: pageSummary } = checkDeployTx(ethers, tx, { kind, ownerHex41: state.wallet.hex41, creationCode, nowMs: Date.now() });
  if (!problems.length && (pageSummary.txID !== summary.txID || pageSummary.expectedContractHex41 !== summary.expectedContractHex41)) problems.push('Server summary differs from page check');
  finishBuild({ type: 'deploy', kind, tx, summary, creationCode, problems, blocked: problems.length > 0, signed: false });
}

async function buildExecute() {
  state.built = null;
  renderSummary();
  const policy = state.config?.policy;
  if (!policy) throw Error('没有已验证的 Spender 配置');
  const tw = window.tronWeb;
  await assertWalletUnchanged(tw);
  if (state.wallet.address !== policy.operator) throw Error(`TronLink 当前地址不是 operator ${policy.operator}；请在 TronLink 切换账户后重新连接`);
  const amount = $('amount').value.trim();
  if (!/^[1-9][0-9]{0,30}$/.test(amount)) throw Error('金额必须是正整数（最小单位）');
  if (BigInt(amount) > BigInt(policy.maxPerOperation)) throw Error(`超过单笔上限 ${usdt(policy.maxPerOperation)}`);
  setStatus('本地服务正在模拟并构建 execute…');
  const { tx, summary } = await getJson('/build-execute?' + new URLSearchParams({ operator: state.wallet.address, amount }).toString());
  const data = EXECUTE.encodeFunctionData('execute', [BigInt(amount)]);
  const targetHex41 = tw.address.toHex(policy.spender).toLowerCase();
  const problems = checkCallTx(ethers, tx, { ownerHex41: state.wallet.hex41, contractHex41: targetHex41, data, feeLimit: policy.feeLimit, nowMs: Date.now() });
  if (!problems.length && (summary.txID !== tx.txID || summary.amount !== amount || summary.spender !== policy.spender)) problems.push('Server summary differs from page check');
  finishBuild({ type: 'execute', tx, summary: { ...summary, feeLimitSun: policy.feeLimit }, data, targetHex41, problems, blocked: problems.length > 0, signed: false });
}

function recordBody(stage, built, response) {
  if (built.type === 'deploy') {
    return { stage, kind: built.kind, ownerHex41: state.wallet.hex41, txID: built.summary.txID, expectedContractHex41: built.summary.expectedContractHex41, expiration: built.tx.raw_data.expiration, response };
  }
  return { stage, kind: 'execute', ownerHex41: state.wallet.hex41, targetHex41: built.targetHex41, txID: built.summary.txID, expiration: built.tx.raw_data.expiration, response };
}
async function record(stage, built, response) {
  await getJson('/record', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(recordBody(stage, built, response)) });
}

async function signAndBroadcast() {
  const built = state.built;
  if (!built || built.blocked || built.signed || !state.config.broadcastEnabled || !$('reviewed').checked) return;
  const tw = window.tronWeb;
  await assertWalletUnchanged(tw);
  const recheck = built.type === 'deploy'
    ? checkDeployTx(ethers, built.tx, { kind: built.kind, ownerHex41: state.wallet.hex41, creationCode: built.creationCode, nowMs: Date.now() }).problems
    : checkCallTx(ethers, built.tx, { ownerHex41: state.wallet.hex41, contractHex41: built.targetHex41, data: built.data, feeLimit: state.config.policy.feeLimit, nowMs: Date.now() });
  if (recheck.length) throw Error('签名前复核失败：' + recheck.join('; '));
  setStatus(built.type === 'deploy'
    ? '请在 TronLink 弹窗中核对：合约创建、部署者 ' + state.wallet.address + '、fee_limit 1000 TRX 上限。'
    : `请在 TronLink 弹窗中核对：调用合约 ${built.summary.spender}、execute ${usdt(built.summary.amount)}、签名者 ${state.wallet.address}。`);
  const signed = await tw.trx.sign(structuredClone(built.tx));
  if (signed?.txID !== built.tx.txID || signed.raw_data_hex !== built.tx.raw_data_hex || !Array.isArray(signed.signature) || signed.signature.length !== 1) {
    throw Error('TronLink 返回的签名交易与核对的交易不一致，未广播');
  }
  built.signed = true;
  countdownTimer = clearTimer(countdownTimer);
  await record('signed', built);
  state.last = { txID: built.summary.txID, type: built.type, kind: built.kind };
  setStatus('已签名并记录 txID ' + built.summary.txID + '，正在广播…');
  let response;
  try {
    const r = await tw.trx.sendRawTransaction(signed);
    response = { result: r?.result === true, code: r?.code ?? null, message: r?.message ? hexToUtf8(r.message) : null, txid: r?.txid ?? r?.transaction?.txID ?? null };
  } catch (e) {
    await record('broadcast', built, { error: errorText(e) });
    setStatus('广播结果不明（' + errorText(e) + '）。txID 已记录：' + built.summary.txID + '。请点“查链”，不要重复发送。', true);
    startReceiptPolling();
    return;
  }
  await record('broadcast', built, response);
  if (response.result) {
    setStatus('节点已接受 txID ' + built.summary.txID + '，等待上链回执…（广播被接受不等于成功）');
  } else {
    setStatus('节点拒绝：' + (response.code ?? '') + ' ' + (response.message ?? '') + '\n记录码并停止，不自动修改参数重试。仍会查链确认。', true);
  }
  startReceiptPolling();
}

async function checkReceipt() {
  const last = state.last;
  if (!last) return 'NONE';
  const s = await getJson('/receipt?txID=' + last.txID);
  const cost = `能量 ${s.energyUsageTotal}，总费用 ${(s.feeSun ?? 0) / 1e6} TRX`;
  if (s.status === 'SUCCESS') {
    if (last.type === 'deploy') {
      setStatus(`部署成功：${s.contractAddress}\n区块 ${s.blockNumber}，${cost}。`);
      if (last.kind === 'token' && s.contractAddress) $('token').value = s.contractAddress;
    } else {
      setStatus(`execute 成功：区块 ${s.blockNumber}，${cost}。已刷新 Policy 状态。`);
      await refreshPolicyState();
    }
  } else if (s.status === 'FAILED') {
    setStatus(`上链但执行失败：${s.receiptResult} ${s.resMessage ?? ''}\n${cost}。记录并停止。`, true);
    if (last.type === 'execute') await refreshPolicyState();
  } else {
    setStatus(`txID ${last.txID}：${s.status === 'PENDING' ? '节点已收到，尚未进块' : '链上暂未找到'}。继续查链，不重复发送。`);
  }
  await loadAttempts();
  return s.status;
}
function startReceiptPolling() {
  receiptTimer = clearTimer(receiptTimer);
  let rounds = 0;
  const tick = async () => {
    rounds += 1;
    try {
      const status = await checkReceipt();
      if (status === 'SUCCESS' || status === 'FAILED' || rounds >= 60) receiptTimer = clearTimer(receiptTimer);
    } catch (e) {
      setStatus('查链出错：' + errorText(e) + '（稍后再点“查链”）', true);
      receiptTimer = clearTimer(receiptTimer);
    }
  };
  receiptTimer = setInterval(() => { void tick(); }, 3000);
}

$('connect').addEventListener('click', () => { void withBusy(connect); });
$('build-token').addEventListener('click', () => { void withBusy(() => buildDeploy('token')); });
$('build-factory').addEventListener('click', () => { void withBusy(() => buildDeploy('factory')); });
$('build-execute').addEventListener('click', () => { void withBusy(buildExecute); });
$('refresh-state').addEventListener('click', () => { void withBusy(refreshPolicyState); });
$('reviewed').addEventListener('change', updateButtons);
$('sign').addEventListener('click', () => { void withBusy(signAndBroadcast); });
$('check').addEventListener('click', () => { void withBusy(checkReceipt); });

void (async () => {
  try {
    state.config = await getJson('/config.json');
    $('broadcast-mode').textContent = state.config.broadcastEnabled
      ? '广播：已开启（服务以 --enable-broadcast 启动）。'
      : '广播：未开启。只能构建和核对；需要签名时用 --enable-broadcast 重启服务。';
    renderPolicy();
    await loadAttempts();
  } catch (e) {
    setStatus('无法读取本地服务配置：' + errorText(e), true);
  }
  updateButtons();
})();
