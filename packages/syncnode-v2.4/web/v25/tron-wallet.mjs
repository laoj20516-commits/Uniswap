import { isWalletScopeRejection, walletConnectionEvidence } from './wallet-connection-status.mjs';
import {
  buildWalletConnectDiagnosticReport,
  classifyWalletConnectFailure,
  createDiagnosticRecorder,
} from './walletconnect-diagnostics.mjs';
import {
  NETWORK_REGISTRY,
  NETWORK_STATUS,
  applyWalletEvent,
  resolveNetworkStatus,
} from './network-identity.mjs';
import { collectNetworkEvidence } from './network-evidence.mjs';

const $ = id => document.getElementById(id);
const saveKey = 'syncnode-rc2-tron-pair';
const draftKey = 'syncnode-rc2-tron-transfer';
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
let pair = null;
let config;
let wallet;
let draft;
let preparing = false;
let refreshing;
let previewing = false;

function setStatus(message) { $('status').textContent = message; }

function showConnectionEvidence(network, state) {
  const evidence = walletConnectionEvidence(network, state);
  const chain = {CHAIN_COMPATIBLE:'会话已批准此网络', SCOPE_REJECTED:'钱包拒绝网络或请求权限'};
  $('connection-evidence').textContent = network + ' · App 打开未核验 · ' +
    (chain[evidence.chain] || '网络兼容性未核验') + ' · ' +
    (evidence.approval === 'SESSION_APPROVED' ? '钱包已批准' : '批准未核验') + ' · ' +
    (evidence.session === 'SESSION_CONNECTED' ? '会话已连接' : '无已验证会话');
}

async function api(route, { method = 'GET', body, session = pair } = {}) {
  const query = session ? '?network=' + encodeURIComponent(session.network) : '';
  const response = await fetch('/api/rc2/tron' + route + query, {
    method, cache: 'no-store',
    headers: {
      ...(session ? { 'x-syncnode-wallet-pair': session.id } : {}),
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(Error(result.error || 'HTTP ' + response.status), { status: response.status });
  return result;
}

function save(session) {
  try {
    if (session) sessionStorage.setItem(saveKey, JSON.stringify(session));
    else sessionStorage.removeItem(saveKey);
  } catch { /* in-tab connection remains available */ }
}

function reset(message) {
  pair = null;
  wallet = null;
  setDraft(null);
  save(null);
  $('qr').removeAttribute('src');
  $('copy-link').onclick = null;
  $('wallet').hidden = $('pairing').hidden = $('review').hidden = $('receipt').hidden = true;
  $('guide').hidden = false;
  $('connect').disabled = !config?.enabled;
  $('network').disabled = false;
  $('account').textContent = $('outcome').textContent = '';
  $('account-history').replaceChildren();
  $('token-history').replaceChildren();
  $('authorities').replaceChildren();
  $('trx').textContent = $('usdt').textContent = '—';
  showConnectionEvidence($('network').value);
  setStatus(message);
}

function formatUnits(value) {
  const raw = String(value ?? '');
  if (!/^\d+$/.test(raw)) return '—';
  const padded = raw.padStart(7, '0');
  const fraction = padded.slice(-6).replace(/0+$/, '');
  return padded.slice(0, -6) + (fraction ? '.' + fraction : '');
}

function historyList(id, result, render) {
  const list = $(id);
  list.replaceChildren();
  const rows = result?.available ? result.items : [];
  for (const text of rows.length ? rows.map(render) : [result?.available ? '暂无记录' : '此类记录暂不可用']) {
    const li = document.createElement('li');
    li.textContent = text;
    list.append(li);
  }
}

async function refresh(session = pair) {
  if (!session || !wallet || refreshing === session) return;
  refreshing = session;
  $('refresh').disabled = true;
  const [assets, history, authority] = await Promise.allSettled([
    api('/assets', { session }), api('/history', { session }), api('/authority', { session }),
  ]);
  if (refreshing === session) {
    refreshing = null;
    $('refresh').disabled = false;
  }
  if (session !== pair) return;
  if (assets.status === 'fulfilled') {
    $('trx').textContent = formatUnits(assets.value.trxSun);
    $('usdt').textContent = formatUnits(assets.value.usdtBaseUnits);
  } else {
    const message = assets.reason.status === 429 ? '限流，稍后重试' : '暂不可用';
    $('trx').textContent = $('usdt').textContent = message;
  }
  historyList('account-history', history.value?.account, row => [row.type, row.status, row.id].filter(Boolean).join(' · '));
  historyList('token-history', history.value?.trc20, row => [formatUnits(row.amount) + ' USDT', row.from + ' → ' + row.to, row.id].join(' · '));
  const list = $('authorities');
  list.replaceChildren();
  const permissions = authority.value?.permissions || [];
  const labels = permissions.map(item => '权限 #' + item.id + ' ' + item.name + ' · 阈值 ' + item.threshold +
    ' · ' + item.keys.map(key => key.address + '（权重 ' + key.weight + '）').join('、'));
  for (const label of labels.length ? labels : [authority.status === 'rejected' ? '权限暂不可用' : '账户尚未激活']) {
    const li = document.createElement('li');
    li.textContent = label;
    list.append(li);
  }
  const errors = [assets, history, authority].filter(result => result.status === 'rejected').map(result => result.reason.message);
  setStatus(errors.length ? errors.join(' · ') : '钱包已连接 · ' + session.network);
}

function renderSessionApproval(state) {
  const approval = state.sessionApproval;
  $('session-approval').textContent = approval
    ? '批准网络 ' + approval.chain + ' · 方法 ' + (approval.methods.join('、') || '无') +
      ' · 账户 ' + (approval.address || state.address) + ' · 事件 ' + (approval.events.join('、') || '无') + ' · 有效期 ' +
      new Date(approval.expiresAt).toLocaleString() + ' · 独立签名未验证'
    : '会话权限信息暂不可用';
}

function enterWallet(session, state) {
  wallet = state;
  showConnectionEvidence(session.network, state);
  renderSessionApproval(state);
  $('pairing').hidden = $('guide').hidden = true;
  $('qr').removeAttribute('src');
  $('copy-link').onclick = null;
  $('wallet').hidden = false;
  $('account').textContent = session.network + ' · ' + state.address;
  $('prepare').disabled = session.network !== 'Nile' || !state.permissions.requestTransactionSignature;
  $('workflow').disabled = session.network !== 'Nile' || !state.permissions.requestMessageSignature;
  const relay = config.relayDeviceRegistryConfigured ? 'V2.4 设备注册已配置' : 'V2.4 设备注册未配置';
  const ledger = config.relaySessionLedgerConfigured ? '已配置共享会话审计' : '未配置共享会话审计';
  $('integration').textContent = relay + ' · ' + ledger + ' · ' + (session.network === 'Nile'
    ? '连接已批准。V2.5 Owner 授权需要钱包再签名。' : 'Mainnet 只读 · 交易执行和广播已关闭。');
  $('wallet-title').focus();
  void refresh(session);
}

async function watch(session) {
  let misses = 0;
  while (pair === session) {
    try {
      const state = await api('/pair', { session });
      if (pair !== session) return;
      if (state.status === 'connected' && walletConnectionEvidence(session.network, state).session !== 'SESSION_CONNECTED') {
        reset('无法验证会话的网络、账户或有效期。');
        return;
      }
      if (state.status === 'connected' && !wallet) enterWallet(session, state);
      if (state.status === 'connected' && wallet) {
        wallet = state;
        showConnectionEvidence(session.network, state);
        renderSessionApproval(state);
        $('workflow').disabled = session.network !== 'Nile' || !state.permissions.requestMessageSignature;
        if (!draft?.phase && !preparing) $('prepare').disabled = session.network !== 'Nile' || !state.permissions.requestTransactionSignature;
      }
      if (!['connected', 'pairing'].includes(state.status)) {
        const reasons = {
          UNSUPPORTED_SCOPE: '钱包拒绝了请求的网络或会话权限，请核对钱包中的 TRON 网络。',
          REJECTED: '钱包拒绝了连接请求。',
          TIMEOUT: '等待钱包批准超时。若手机显示网络不支持，请记录钱包版本及所选网络。',
          APPROVAL_FAILED: '未能建立钱包会话，请核对手机和桌面的提示。',
        };
        reset(reasons[state.failureReason] || '钱包会话已失效');
        showConnectionEvidence(session.network, state);
        return;
      }
      misses = 0;
    } catch (error) {
      if (pair !== session) return;
      if (error.status === 404) return reset(error.message);
      if (++misses >= 3) {
        $('prepare').disabled = true;
        $('workflow').disabled = true;
        setStatus('钱包会话暂时无法验证 · ' + error.message);
      }
    }
    await sleep(wallet ? 8_000 : 1_400);
  }
}

async function disconnect() {
  const session = pair;
  if (!session) return;
  try {
    await api('/pair', { method: 'DELETE', session });
    if (pair === session) reset('钱包已断开');
  } catch (error) {
    if (pair !== session) return;
    if (error.status === 404) reset(error.message);
    else setStatus(error.message);
  }
}

function showPairing(result, walletName, network) {
  showConnectionEvidence(network);
  $('pairing').hidden = false;
  $('pairing-label').textContent = '请用 ' + walletName + ' 扫码并批准 ' + network;
  $('qr').src = result.qr;
  $('copy-link').onclick = () => navigator.clipboard.writeText(result.uri)
    .then(() => setStatus('已复制连接链接'), error => setStatus('复制失败 · ' + error.message));
  setStatus('等待手机批准钱包连接');
}

$('connect').onclick = async () => {
  if (previewing) return;
  const network = $('network').value;
  const walletName = document.querySelector('[name=wallet]:checked').value;
  $('connect').disabled = $('network').disabled = true;
  setStatus('正在请求 WalletConnect Relay 生成连接…');
  try {
    const result = await api('/pair', { method: 'POST', body: { network }, session: null });
    const session = { id: result.pairId, network, walletName };
    pair = session;
    save(session);
    showPairing(result, walletName, network);
    void watch(session);
  } catch (error) { reset('连接失败 · ' + error.message); }
};
$('network').addEventListener('change', () => showConnectionEvidence($('network').value));
$('cancel').onclick = $('disconnect').onclick = disconnect;
$('refresh').onclick = () => refresh();
window.addEventListener('syncnode-system-session-changed', () => { if (wallet) void refresh(); });
$('receive').onclick = async () => {
  try {
    if (!wallet) return;
    await navigator.clipboard.writeText(wallet.address);
    setStatus('已复制 ' + pair.network + ' 收款地址');
  } catch (error) { setStatus('复制失败 · ' + error.message); }
};

function setDraft(data) {
  draft = data;
  $('review').hidden = !data || Boolean(data.phase);
  $('receipt').hidden = data?.phase !== 'pending';
  $('prepare').disabled = pair?.network !== 'Nile' || Boolean(data?.phase) || !wallet?.permissions.requestTransactionSignature;
  try {
    if (data?.phase) sessionStorage.setItem(draftKey, JSON.stringify({ pairId: pair.id, draftId: data.draftId, txid: data.txid }));
    else sessionStorage.removeItem(draftKey);
  } catch { /* storage may be unavailable */ }
}

$('transfer').onsubmit = async event => {
  event.preventDefault();
  if (pair?.network !== 'Nile' || draft?.phase || $('prepare').disabled) return;
  const session = pair;
  const body = { recipient: $('recipient').value.trim(), amount: $('amount').value.trim(), asset: $('asset').value };
  setDraft(null);
  preparing = true;
  $('prepare').disabled = true;
  try {
    const data = await api('/transfer', { method: 'POST', body, session });
    if (session !== pair) return;
    setDraft(data);
    $('outcome').textContent = '';
    $('terms').textContent = [session.network, formatUnits(data.amount) + ' ' + data.asset, '收款 ' + data.recipient,
      data.feeLimitSun === null ? '网络费用按链上规则收取' : '费用上限 ' + formatUnits(data.feeLimitSun) + ' TRX',
      '交易 ID ' + data.txid].join(' · ');
    $('broadcast').hidden = !data.broadcastEnabled;
  } catch (error) { if (session === pair) $('outcome').textContent = error.message; }
  finally {
    preparing = false;
    if (session === pair) $('prepare').disabled = session.network !== 'Nile' || !wallet.permissions.requestTransactionSignature;
  }
};

async function checkReceipt() {
  const current = draft;
  const session = pair;
  if (current?.phase !== 'pending') return;
  try {
    const route = '/transfer/' + current.draftId;
    const status = await api(route, { session });
    if (current !== draft || session !== pair || status.status === 'running') return;
    if (['prepared', 'verified', 'rejected'].includes(status.status)) {
      $('outcome').textContent = '当前交易没有待确认的广播 · ' + current.txid;
      setDraft(null);
      return;
    }
    const result = await api(route + '/receipt', { session });
    if (current !== draft || session !== pair) return;
    if (result.status === 'pending') return;
    $('outcome').textContent = (result.status === 'confirmed' ? '链上回执已验证' : '链上交易失败或转账事件不匹配') +
      ' · 区块 ' + result.blockNumber + ' · ' + result.txid;
    setDraft(null);
    await refresh(session);
  } catch (error) {
    if (current !== draft || session !== pair) return;
    $('outcome').textContent = '回执查询失败 · ' + error.message + ' · ' + current.txid;
    if (error.status === 404) setDraft(null);
  }
}
$('receipt').onclick = checkReceipt;

async function sign(broadcast) {
  const current = draft;
  const session = pair;
  if (!current || current.phase) return;
  current.phase = 'signing';
  setDraft(current);
  $('outcome').textContent = '请在手机钱包核对并批准交易签名…';
  try {
    const result = await api('/transfer/' + current.draftId + '/sign', { method: 'POST', body: { broadcast }, session });
    if (current !== draft || session !== pair) return;
    if (result.status === 'submitted' || result.status === 'unknown') {
      current.phase = 'pending';
      setDraft(current);
      $('outcome').textContent = (result.status === 'submitted' ? '节点已接受，等待固化回执' : '提交结果未知，请按交易 ID 核对，避免重复发送') + ' · ' + result.txid;
      for (let index = 0; index < 20 && draft === current && pair === session; index++) {
        await sleep(5_000);
        if (draft === current && pair === session) await checkReceipt();
      }
    } else {
      $('outcome').textContent = (result.status === 'verified' ? '已校验签名及链上权限' : '节点拒绝交易 · ' + (result.code || '未知原因')) + ' · ' + result.txid;
      setDraft(null);
    }
  } catch (error) {
    if (current !== draft || session !== pair) return;
    $('outcome').textContent = error.message + ' · 交易 ID ' + current.txid;
    if (broadcast) {
      current.phase = 'pending';
      setDraft(current);
      await checkReceipt();
    } else setDraft(null);
  }
}
$('verify').onclick = () => sign(false);
$('broadcast').onclick = () => sign(true);

$('workflow').onclick = async () => {
  const session = pair;
  $('workflow').disabled = true;
  setStatus('请在手机钱包签署 V2.5 Owner 登录挑战');
  try {
    const result = await api('/workflow-session', { method: 'POST', session });
    if (session !== pair) return;
    sessionStorage.setItem('syncnode-v25-session', JSON.stringify(result));
    sessionStorage.removeItem('syncnode-v25-wallet-logout');
    location.assign('./');
  } catch (error) {
    if (session === pair) {
      $('workflow').disabled = false;
      setStatus(error.message);
    }
  }
};

async function init() {
  try {
    config = await api('/config', { session: null });
    let saved;
    try { saved = JSON.parse(sessionStorage.getItem(saveKey) || 'null'); } catch { /* unavailable */ }
    if (saved?.id && config.networks.includes(saved.network)) {
      const state = await api('/pair', { session: saved }).catch(error => {
        if (error.status === 404) return null;
        throw error;
      });
      if (walletConnectionEvidence(saved.network, state).session === 'SESSION_CONNECTED') {
        pair = saved;
        $('network').value = saved.network;
        enterWallet(saved, state);
        let pending;
        try { pending = JSON.parse(sessionStorage.getItem(draftKey) || 'null'); } catch { /* unavailable */ }
        if (pending?.pairId === saved.id) {
          setDraft({ ...pending, phase: 'pending' });
          $('outcome').textContent = '正在核对上次交易 · ' + pending.txid;
          void checkReceipt();
        }
        void watch(saved);
        return;
      }
      if (state?.status === 'pairing') {
        const result = await api('/pair/qr', { session: saved });
        pair = saved;
        $('network').value = saved.network;
        $('connect').disabled = $('network').disabled = true;
        showPairing(result, saved.walletName || '钱包', saved.network);
        void watch(saved);
        return;
      }
    }
    reset(config.enabled ? '选择网络并连接 TRON 钱包' : 'WalletConnect 项目配置无效');
  } catch (error) { setStatus(error.message); }
}

async function showWalletDirectory() {
  try {
    const directory = await api('/wallet-directory');
    const labels = {live:'在线目录', cached:'缓存目录', stale:'上次获取的目录',
      disabled:'本机条目', unavailable:'在线目录暂不可用'};
    $('wallet-directory-status').textContent = labels[directory.status] || '';
    $('wallet-directory').replaceChildren(...directory.wallets.map(item => {
      const row = document.createElement('li');
      const chains = ['Mainnet', 'Nile'].map((name,index) => {
        const chain = ['tron:0x2b6653dc','tron:0xcd8690dc'][index];
        return name + (item.chains?.includes(chain) ? ' 目录已声明' : ' 目录未确认');
      });
      row.textContent = item.name + ' · ' + chains.join(' · ') + ' · 实际兼容性待验收';
      return row;
    }));
  } catch {
    $('wallet-directory-status').textContent = '在线目录暂不可用';
  }
}

void init();
void showWalletDirectory();

$('imtoken-browser').addEventListener('click', async event => {
  const button = event.currentTarget;
  const result = $('imtoken-status');
  result.textContent = '';
  if (!window.imToken || !window.tronWeb) {
    result.textContent = '请在 imToken 内置浏览器打开当前页面，或使用上方 WalletConnect 扫码。';
    return;
  }
  button.disabled = true;
  let adapter;
  try {
    const { ImTokenAdapter } = await import('./vendor/imtoken-adapter.bundle.mjs');
    adapter = new ImTokenAdapter();
    adapter.on('error', () => {});
    await adapter.connect();
    if (!adapter.address) throw Error('Missing account');
    result.textContent = 'imToken 当前账户 · ' + adapter.address;
  } catch {
    result.textContent = '无法读取 imToken 账户。请确认钱包已解锁并选中 TRON 账户。';
  } finally {
    try { await adapter?.disconnect(); } finally { button.disabled = false; }
  }
});

async function previewMainnet(event) {
  const useAppKit = event.currentTarget.id === 'appkit-mainnet';
  const buttons = [$('appkit-mainnet'), $('reown-connect')];
  const status = $('reown-status');
  const qr = $('reown-qr');
  const copy = $('reown-copy');
  let adapter;
  let waitNotice;
  let active = true;
  let receivedUri = false;
  // Diagnostic-only state (D01–D12); never alters connect behaviour.
  const recorder = createDiagnosticRecorder();
  const stages = {};
  const visibility = {hiddenObserved: false, visibleAfterHiddenObserved: false};
  let diagStage = 'config';
  let diagConfig = null;
  let diagOutcome = 'UNKNOWN';
  let diagFailure = null;
  let diagError = null;
  let diagSession = null;
  const onVisibility = () => {
    if (document.visibilityState === 'hidden') {
      visibility.hiddenObserved = true;
      recorder.mark('page_hidden');
    } else if (visibility.hiddenObserved) {
      visibility.visibleAfterHiddenObserved = true;
      recorder.mark('page_visible_again');
    }
  };
  if (previewing || pair || $('connect').disabled) {
    if (!previewing) status.textContent = '请先结束当前扫码连接。';
    return;
  }
  // N01: the preview follows the network the user selected; there is no hidden default.
  const requestedNetwork = $('network').value;
  if (!Object.hasOwn(NETWORK_REGISTRY, requestedNetwork)) {
    status.textContent = '所选网络不受支持，未发起连接。';
    return;
  }
  let netStatus = resolveNetworkStatus({requested: requestedNetwork});
  let walletState = {network: requestedNetwork, address: null};
  let netEvidence = [];
  previewing = true;
  document.addEventListener('visibilitychange', onVisibility);
  const diagnosticBox = $('reown-diagnostic-box');
  if (diagnosticBox) diagnosticBox.hidden = true;
  for (const button of buttons) button.disabled = true;
  status.textContent = '正在加载 WalletConnect SDK…';
  try {
    recorder.mark('config_fetch_start');
    const response = await fetch('/api/walletconnect/config', {cache: 'no-store', signal: AbortSignal.timeout(8000)});
    if (!response.ok) throw Error('Configuration unavailable');
    const fullConfig = await response.json();
    const {enabled, projectId, metadata, relayUrl} = fullConfig;
    diagConfig = fullConfig;
    recorder.mark('config_fetched');
    if (!enabled || !/^[a-f0-9]{32}$/i.test(projectId)) {
      status.textContent = 'WalletConnect 项目配置不可用。';
      diagOutcome = 'CONFIG_UNAVAILABLE';
      return;
    }
    diagStage = 'sdk_import';
    const {WalletConnectAdapter, renderPairingQr} = await import('./vendor/walletconnect-adapter.bundle.js');
    stages.sdkLoaded = true;
    recorder.mark('sdk_loaded');
    diagStage = 'adapter_init';
    adapter = new WalletConnectAdapter({
      network: requestedNetwork,
      options: {projectId, relayUrl, metadata: {...metadata, description: 'SyncNode TRON ' + requestedNetwork + ' account preview'}},
      enableAnalytics: false,
      allWallets: 'SHOW',
      experimental_preferUniversalLinks: true,
    });
    adapter.on('error', () => {});
    // N07–N09: lifecycle events are evaluated, never ignored. The official adapter emits
    // accountsChanged/disconnect/stateChanged; it exposes no chain id (see N02 note below).
    const onWalletEvent = event => {
      try {
        const next = applyWalletEvent(walletState, event);
        recorder.mark('wallet_event_' + event.type, next.blocked ? next.status : 'ACTIVE');
        if (next.blocked) {
          netStatus = {...netStatus, status: next.status, allowed: [], reasons: [next.reason]};
          status.textContent = '钱包状态已变化（' + next.status + '），已作废当前网络核验，需重新连接。';
        }
      } catch { /* lifecycle diagnostics must not affect the flow */ }
    };
    adapter.on('accountsChanged', accounts => onWalletEvent({type: 'accountsChanged', accounts}));
    adapter.on('disconnect', () => onWalletEvent({type: 'disconnect'}));
    stages.adapterCreated = true;
    recorder.mark('adapter_created');
    diagStage = 'connect';
    // N02/N06/N10: with the pinned official adapter the session chain is not readable
    // (getConnectionStatus returns only {address}); whatever it does report is evaluated, and a
    // missing chain stays UNKNOWN — it is never assumed to equal the requested network.
    const evaluateNetwork = async () => {
      const session = await adapter.getConnectionStatus();
      if (!adapter.connected || !session?.address || session.address !== adapter.address) throw Error('Missing account');
      // DN02/DN05: wallet-session network and node genesis are collected separately; the node check
      // never stands in for the session, and unreadable evidence stays UNKNOWN.
      const collected = await collectNetworkEvidence({requested: requestedNetwork, adapter});
      netEvidence = collected.evidence;
      walletState = {network: requestedNetwork, address: session.address, expiresAt: collected.expiresAt};
      netStatus = resolveNetworkStatus({requested: requestedNetwork, ...collected.input});
      // DN07: an already-expired session never keeps a verdict.
      const lifecycle = applyWalletEvent(walletState, {type: 'check'});
      if (lifecycle.blocked) netStatus = {...netStatus, status: lifecycle.status, allowed: [], reasons: [lifecycle.reason]};
      diagSession = {
        status: 'CONNECTED',
        hasAddress: true,
        approvalChain: netStatus.observed[0]?.chainId,
      };
      recorder.mark('network_evaluated', netStatus.status);
      return session;
    };
    const networkNote = () => netStatus.status === NETWORK_STATUS.UNKNOWN
      ? '会话网络未核验（适配器未返回链信息，不视为已验证）'
      : netStatus.status === NETWORK_STATUS.NETWORK_MISMATCH || netStatus.status === NETWORK_STATUS.UNSUPPORTED_NETWORK
      ? '钱包网络与所选网络不一致或不受支持（' + netStatus.status + '），已拒绝'
      : netStatus.status === NETWORK_STATUS.VERIFIED
      ? '会话网络与节点均与所选一致'
      : '会话网络与所选一致，节点未核验';
    const networkSettled = () =>
      netStatus.status === NETWORK_STATUS.VERIFIED || netStatus.status === NETWORK_STATUS.SESSION_MATCH_NODE_UNVERIFIED;
    if (useAppKit) {
      status.textContent = '请在 AppKit 中选择钱包，并按系统提示确认打开及批准会话。';
      recorder.mark('appkit_connect_start');
      await adapter.connect();
      recorder.mark('appkit_connect_returned');
      const session = await evaluateNetwork();
      diagOutcome = networkSettled() ? 'CONNECTED' : 'CONNECTED_NETWORK_' + netStatus.status;
      status.textContent = requestedNetwork + ' 钱包已连接兼容性预览 · ' + session.address + ' · ' + networkNote() + ' · 预览会话将关闭。';
      return;
    }
    status.textContent = 'SDK 已加载，正在等待中继和配对链接…';
    waitNotice = setTimeout(() => {
      if (!receivedUri) status.textContent = '尚未收到配对链接，中继握手未确认。可使用上方服务端扫码入口。';
    }, 15000);
    await adapter.connect({onUri: async uri => {
      if (!active || typeof uri !== 'string' || !/^wc:[0-9a-f]{64}@2\?/.test(uri) || uri.length > 2048) return;
      receivedUri = true;
      stages.uriReceived = true;
      recorder.mark('pairing_uri_received');
      clearTimeout(waitNotice);
      status.textContent = '已收到配对链接，正在生成二维码…';
      copy.hidden = false;
      copy.onclick = async () => {
        try {
          await navigator.clipboard.writeText(uri);
          status.textContent = '配对链接已复制，等待钱包批准。';
        } catch {
          status.textContent = '无法访问剪贴板，请扫描二维码。';
        }
      };
      try {
        const image = await renderPairingQr(uri, {width: 260, margin: 4});
        if (!active) return;
        qr.src = image;
        qr.hidden = false;
        status.textContent = '二维码已就绪，等待 ' + requestedNetwork + ' 钱包批准。';
      } catch {
        if (active) status.textContent = '二维码渲染失败，可复制配对链接。';
      }
    }});
    if (!adapter.address) throw Error('Missing account');
    await evaluateNetwork();
    diagOutcome = networkSettled() ? 'CONNECTED' : 'CONNECTED_NETWORK_' + netStatus.status;
    status.textContent = requestedNetwork + ' 公开账户 · ' + adapter.address + ' · ' + networkNote();
  } catch (error) {
    diagError = error;
    diagOutcome = 'FAILED';
    diagFailure = classifyWalletConnectFailure(error, {stage: diagStage});
    recorder.mark('failure', diagFailure.category);
    const fallback = useAppKit
      ? 'AppKit 预览未完成，未收到可验证的会话。'
      : receivedUri
      ? '收到配对链接后连接未完成，请检查钱包批准状态。'
      : '连接结束前未收到配对链接。可使用上方服务端扫码入口。';
    // Keep the historic wording when the cause is unclassified; otherwise name the observed/heuristic category.
    status.textContent = isWalletScopeRejection(error)
      ? '钱包拒绝了 Mainnet 网络或请求权限，未建立有效会话。'
      : diagFailure.category === 'UNKNOWN'
      ? fallback + ' [诊断 UNKNOWN]'
      : diagFailure.text + ' [诊断 ' + diagFailure.category + (diagFailure.basis === 'ERROR_MESSAGE_HEURISTIC' ? ' · 推断' : '') + ']';
  } finally {
    active = false;
    clearTimeout(waitNotice);
    document.removeEventListener('visibilitychange', onVisibility);
    stages.elapsedMs = recorder.elapsed();
    try {
      const report = buildWalletConnectDiagnosticReport({
        outcome: diagOutcome,
        failure: diagFailure,
        entry: useAppKit ? 'APPKIT' : 'BROWSER_SDK_QR',
        network: requestedNetwork,
        networkStatus: netStatus,
        networkEvidence: netEvidence,
        config: diagConfig,
        stages,
        events: recorder.events(),
        visibility,
        session: diagSession,
        error: diagError,
        origin: location.origin,
        client: navigator.userAgent,
      });
      const box = $('reown-diagnostic-box');
      const out = $('reown-diagnostic');
      if (box && out) {
        out.textContent = JSON.stringify(report, null, 2);
        box.hidden = false;
      }
    } catch { /* diagnostics must never affect the connection flow */ }
    qr.hidden = copy.hidden = true;
    qr.removeAttribute('src');
    copy.onclick = null;
    try { await adapter?.disconnect(); } catch { /* the SDK may have no active session */ }
    previewing = false;
    for (const button of buttons) button.disabled = false;
  }
}
$('reown-connect').addEventListener('click', previewMainnet);
$('appkit-mainnet').addEventListener('click', previewMainnet);
