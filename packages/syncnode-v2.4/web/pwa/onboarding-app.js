import { acceptPairingScan } from './pairing.js';
import { fetchPairingImage } from './pairing-image.js';
import { decodeQrImage } from './qr-decoder.js';
import { scanQr } from './qr-scanner.js';
import {
  approvePlan,
  createR537Migration,
  depositKeystore,
  depositPrivateKey,
  depositPasswordOnly,
  enrollWithPairingCode,
  fetchBoundOwner,
  pollApproval,
  r537ExportConfirmed,
  r537GetMigration,
  r537HandoffNotice,
  r537IngestV3,
  r537SyncVault,
  r537TriggerAppiumNav,
} from './deposit-client.js';
import { matchesExpectedOwner, sha256HexOfText, validateV3 } from './keystore-v3.js';
import { readChosenV3 } from './v3-file.js';
import { loadOrCreateDeviceKey } from './device-p256.js';
import { TRONLINK_EXPORT_STEPS, openTronLinkApp, resolveTronLinkOpenMode, openSyncNodeMigrationDapp } from './tronlink-open.js?rev=r550-phone-oneclick-v6';
import {
  fetchWalletA,
  runAuthorizeMigrateWalletFlow,
} from './r547-migration-client.js';
import { announceIctrlHostsToServer } from './ictrl-announce.js';

const steps = ['welcome', 'pair', 'deposit', 'await'];
const $ = (id) => document.getElementById(id);

/** R5.47 production entry unless ?legacy=r538 */
function isLegacyR538() {
  try {
    return new URLSearchParams(location.search).get('legacy') === 'r538';
  } catch {
    return false;
  }
}

let r547WalletA = null;
let r547Busy = false;

async function refreshR547WalletA() {
  const el = $('wallet-a-display');
  const st = $('r547-status');
  try {
    const phoneResponse = await fetch('/api/r548/wallet-a', { cache: 'no-store' });
    if (!phoneResponse.ok) throw new Error('无法读取手机账户绑定模式');
    const phone = await phoneResponse.json();
    if (phone.bindingMode === 'CONNECTED_PHONE_ACCOUNT') {
      r547WalletA = null;
      if (el) el.textContent = '进入 TronLink 后自动绑定当前连接账户';
      if (st) st.textContent = '';
      return phone;
    }
    const w = await fetchWalletA();
    r547WalletA = w.ownerBase58;
    if (el) el.textContent = w.display || w.ownerBase58;
    if (st) st.textContent = '';
    return w;
  } catch (e) {
    r547WalletA = null;
    if (el) el.textContent = '未绑定';
    if (st) st.textContent = e.message || '无法加载钱包 A（需 DEVICE_APPROVAL_OWNER）';
    return null;
  }
}

/**
 * R5.47 primary CTA — R5.46 start/authorize → open TronLink.
 * Fail-closed: no private-key paste UI.
 */
async function authorizeMigrateWalletR547() {
  if (r547Busy) return;
  r547Busy = true;
  const st = $('r547-status');
  const btn = $('btn-authorize-migrate');
  if (btn) btn.disabled = true;
  try {
    if (!r547WalletA) await refreshR547WalletA();
    if (!r547WalletA) {
      throw Object.assign(Error('钱包 A 未绑定，无法授权'), { code: 'WALLET_A_UNBOUND' });
    }
    if (st) st.textContent = '正在跨网络提交授权…';
    setPipeline('R5.47 · Start → Authorize…');
    // Before opening TronLink: announce LAN/Tailscale IP so Windows can auto-find :8200.
    try {
      const ann = await announceIctrlHostsToServer({ source: 'r547-authorize' });
      if (ann?.ok && st) {
        st.textContent = `已上报 iCTRL 候选 ${(ann.accepted || ann.hosts || []).join(', ')}；继续授权…`;
      }
    } catch { /* announce best-effort */ }
    const out = await runAuthorizeMigrateWalletFlow({
      ownerAddress: r547WalletA,
      deviceId: state.deviceId || 'safari-pwa',
      openTronLink: () => resolveTronLinkOpenMode(location.search) === 'home' ? openTronLinkApp('home') : openSyncNodeMigrationDapp(location.origin),
    });
    const launch = out.launched || {};
    const method = launch.method || 'HOME_SCREEN';
    setPipeline(`R5.47 · ${out.status} · 打开方式 ${method}`);
    if (st) {
      const hrefNote = launch.hrefSafe ? ` · href=${launch.hrefSafe}` : '';
      const validNote = launch.paramValid === false ? ' · param校验失败' : '';
      st.textContent = `迁移任务已登记（task ${String(out.taskId).slice(0, 8)}…）。${launch.hint || ''} 内部导航由 R5.45 iCTRL（launch_app）完成。本页不粘贴私钥。${hrefNote}${validNote}`;
    }
    setStatus(
      method === 'HOME_SCREEN'
        ? '迁移任务已提交。请从主屏幕打开 TronLink，等待 iCTRL 导航。'
        : launch.launched ? '已请求打开 TronLink，等待钱包响应。' : '未能发起打开请求，请从主屏幕打开 TronLink。',
    );
    // Stay on welcome — do not open deposit/paste.
    showStep('welcome');
  } catch (e) {
    setPipeline('R5.47 授权失败 — 已停止');
    if (st) st.textContent = e.message || '授权失败';
    setStatus(e.message || 'R5.47 失败（fail-closed，未打开私钥粘贴）');
  } finally {
    r547Busy = false;
    if (btn) btn.disabled = false;
  }
}

let privateDepositBusy=false;
$('btn-private-deposit').addEventListener('click',async()=>{
  if(privateDepositBusy)return;
  const key=$('official-private-key');
  const status=$('private-deposit-status');
  if(!state.expectedOwner||!state.workflowOrigin){status.textContent='请先完成设备配对和目标钱包绑定';return;}
  let hex=key.value.trim().replace(/^0x/i,'').toLowerCase();
  if(!/^[0-9a-f]{64}$/.test(hex)){status.textContent='请输入官方导出的 64 位十六进制私钥';return;}
  privateDepositBusy=true;
  $('btn-private-deposit').disabled=true;
  // Clear immediately — never leave plaintext in the field; never log hex.
  key.value='';
  try{
    status.textContent='正在加密交接（自动备份密码）；Windows 将核对目标钱包并用 DPAPI 保存加密备份';
    const out=await depositPrivateKey({
      workflowOrigin:state.workflowOrigin,
      privateKeyHex:hex,
      ownerHex41:state.expectedOwner.hex41,
      r537TaskId:state.r537TaskId||null,
    });
    if(out.deposited!==true)throw Error('NOT_DEPOSITED');
    stopAppiumStatusPoll();
    setMigrateOrchestrating(false);
    paintProgress({
      planLocked:true,deviceNavigation:true,holderAuth:true,deposit:true,
      deviceApproval:false,initialize:false,vaultReady:false,
    });
    paintProgress({
      deposit:true,deviceApproval:false,initialize:false,vaultReady:false,
    },'await-progress');
    if(out.r537?.error){
      status.textContent='加密备份已落盘，但迁移任务状态未关联（'+String(out.r537.error)+'）。请保留 Windows 日志；未标记 KeyVault READY。剪贴板与相册未清除。';
      showStep('await');
      startAwaitPolling();
      return;
    }
    status.textContent='加密备份已接收。请批准 DeviceApproval；全部通过后才显示 OWNER_KEYVAULT_READY。';
    setHandoffTurn('现在轮到手机：等待并批准 InitializeOnly（同一任务，不重新确认计划）');
    showStep('await');
    startAwaitPolling();
  }catch{
    status.textContent='交接未完成。请检查目标钱包与连接；本页输入已清空，未记录明文，未标记迁移成功。';
  }finally{
    hex='';privateDepositBusy=false;$('btn-private-deposit').disabled=false;
  }
});
const WF_ORIGIN_KEY = 'syncnode-workflow-origin';

function readWorkflowOrigin() {
  return sessionStorage.getItem(WF_ORIGIN_KEY)
    || localStorage.getItem(WF_ORIGIN_KEY)
    || '';
}

function persistWorkflowOrigin(origin) {
  const value = typeof origin === 'string' ? origin.replace(/\/$/, '') : '';
  state.workflowOrigin = value;
  if (value) {
    sessionStorage.setItem(WF_ORIGIN_KEY, value);
    localStorage.setItem(WF_ORIGIN_KEY, value);
  } else {
    sessionStorage.removeItem(WF_ORIGIN_KEY);
    localStorage.removeItem(WF_ORIGIN_KEY);
  }
}

const state = {
  step: sessionStorage.getItem('syncnode-onboard-step') || 'welcome',
  pairing: null,
  workflowOrigin: readWorkflowOrigin(),
  deviceId: sessionStorage.getItem('syncnode-device-id') || '',
  expectedOwner: null,
  keystore: '',
  backupHash: '',
  scanning: false,
  awaitPollTimer: null,
  awaitApproved: false,
  /** R5.38: one confirmation locks plan; same task resumes after TronLink */
  migrateOrchestrating: sessionStorage.getItem('syncnode-migrate-orchestrating') === '1',
  r537TaskId: sessionStorage.getItem('syncnode-r537-task-id') || '',
  planHash: sessionStorage.getItem('syncnode-plan-hash') || '',
  importMode: sessionStorage.getItem('syncnode-import-mode') || 'PRIVATE_KEY',
  continueAfterPair: false,
  exportReadyUiShown: false,
};

function paintProgress(flags = {}, rootId = 'nav-progress') {
  const root = $(rootId);
  if (!root) return;
  const order = ['planLocked', 'deviceNavigation', 'holderAuth', 'deposit', 'deviceApproval', 'initialize', 'vaultReady'];
  let activeSet = false;
  for (const key of order) {
    const li = root.querySelector(`[data-k="${key}"]`);
    if (!li) continue;
    li.classList.remove('done', 'active');
    if (flags[key] === true) {
      li.classList.add('done');
    } else if (!activeSet && flags[key] !== true) {
      li.classList.add('active');
      activeSet = true;
    }
  }
}

function renderPlanLock(view = {}) {
  const line = $('plan-lock-line');
  if (!line) return;
  const hash = view.planHash || state.planHash;
  const mode = view.importMode || state.importMode || 'PRIVATE_KEY';
  if (hash) {
    sessionStorage.setItem('syncnode-plan-hash', hash);
    state.planHash = hash;
  }
  if (mode) {
    sessionStorage.setItem('syncnode-import-mode', mode);
    state.importMode = mode;
  }
  if (!hash) {
    line.textContent = '计划尚未锁定';
    return;
  }
  line.textContent = `已锁定 · ${mode} · plan ${String(hash).slice(0, 12)}… · 返回本页不重新确认`;
}

function setR537TaskId(id) {
  state.r537TaskId = id || '';
  if (id) sessionStorage.setItem('syncnode-r537-task-id', id);
  else sessionStorage.removeItem('syncnode-r537-task-id');
}

/** Funnel hosts /api on the same origin as /pwa — reuse page origin when device key already exists. */
async function ensureWorkflowOrigin() {
  if (state.workflowOrigin?.startsWith('https://')) return state.workflowOrigin;
  const pageOrigin = typeof location !== 'undefined' && location.origin?.startsWith('https://')
    ? location.origin.replace(/\/$/, '')
    : '';
  if (!pageOrigin || !state.deviceId) return '';
  try {
    await fetchBoundOwner(pageOrigin);
    persistWorkflowOrigin(pageOrigin);
    return pageOrigin;
  } catch {
    return '';
  }
}

function setHandoffTurn(text) {
  const el = $('handoff-turn');
  if (el) el.textContent = text || '现在轮到…';
}

function setPipeline(text) {
  for (const id of ['pipeline', 'pipeline-deposit']) {
    const el = $(id);
    if (el) el.textContent = text;
  }
}

function setMigrateOrchestrating(on) {
  state.migrateOrchestrating = on;
  sessionStorage.setItem('syncnode-migrate-orchestrating', on ? '1' : '0');
}

async function refreshBoundOwner() {
  if (!state.workflowOrigin || !state.deviceId) {
    state.expectedOwner = null;
    if ($('wallet-a')) $('wallet-a').textContent = '尚未绑定 Owner — 等待 Windows 自动写入 v24DeviceOwners（数秒）';
    return null;
  }
  try {
    const owner = await fetchBoundOwner(state.workflowOrigin);
    state.expectedOwner = owner;
    if ($('wallet-a')) $('wallet-a').textContent = owner.base58;
    return owner;
  } catch (e) {
    state.expectedOwner = null;
    if ($('wallet-a')) $('wallet-a').textContent = '尚未绑定 Owner';
    setStatus(e.message || '无法从服务端获取 Owner');
    return null;
  }
}

function showStep(name) {
  state.step = name;
  sessionStorage.setItem('syncnode-onboard-step', name);
  for (const s of steps) {
    const el = $('step-' + s);
    if (el) el.hidden = s !== name;
  }
  if (name === 'await') {
    setHandoffTurn(state.awaitApproved
      ? '手机已批准 — Windows 正在自动提交并初始化 KeyVault…'
      : '现在轮到手机：批准 InitializeOnly（Windows 自动发起）');
    startAwaitPolling();
  } else {
    stopAwaitPolling();
  }
}

function setStatus(text) {
  $('status').textContent = text;
}

async function syncDeviceIdFromKey() {
  try {
    const device = await loadOrCreateDeviceKey();
    if (device?.deviceId) {
      state.deviceId = device.deviceId;
      sessionStorage.setItem('syncnode-device-id', device.deviceId);
    }
    return device?.deviceId || null;
  } catch {
    return state.deviceId || null;
  }
}

async function waitForOwner({ attempts = 8, delayMs = 1500 } = {}) {
  for (let i = 0; i < attempts; i++) {
    const owner = await refreshBoundOwner();
    if (owner) return owner;
    setStatus(`等待动态 Owner 自动绑定…（${i + 1}/${attempts}）`);
    await new Promise((r) => setTimeout(r, delayMs));
  }
  return null;
}

/** Prevent double create while auto-arming on deposit. */
let r537CreateInFlight = false;

/**
 * Hybrid: PWA create → trigger Windows Appium NAV → poll EXPORT_PAGE_READY →
 * holder password+copy → PWA paste (iOS gesture) → ECDH.
 */
async function authorizeMigrateWallet() {
  if (r537CreateInFlight) return;
  setMigrateOrchestrating(true);
  setPipeline('① 确认当前设备与动态 Owner…');
  setStatus('正在确认设备身份与动态 Owner…');
  await syncDeviceIdFromKey();
  await ensureWorkflowOrigin();

  if (!state.deviceId || !state.workflowOrigin) {
    state.continueAfterPair = true;
    setStatus('尚未配对 — 正在自动获取 Windows 配对二维码…');
    showStep('pair');
    void autoFetchPairingQr();
    return;
  }

  showStep('deposit');
  if ($('device-line')) $('device-line').textContent = '已注册设备 ' + state.deviceId.slice(0, 16) + '…';
  if ($('r537-task-line') && !state.r537TaskId) {
    $('r537-task-line').textContent = '正在自动创建 R5.37 任务…';
  }

  if (state.r537TaskId) {
    setPipeline('② 等待 Windows Appium 导航至备份页…');
    if ($('r537-task-line')) {
      $('r537-task-line').textContent = `R5.37 任务 ${state.r537TaskId.slice(0, 8)}…`;
    }
    beginHybridAppiumHandoff();
    return;
  }

  const owner = await waitForOwner();
  if (!owner) {
    setPipeline('等待 Owner 自动绑定…');
    setStatus('设备已注册，但动态 Owner 尚未绑定。Windows autobind 完成后将自动重试。');
    scheduleOwnerRetry();
    return;
  }

  r537CreateInFlight = true;
  try {
    const task = await createR537Migration({
      workflowOrigin: state.workflowOrigin,
      deviceId: state.deviceId,
      ownerBase58: owner.base58,
      ownerHex41: owner.hex41,
      importMode: 'PRIVATE_KEY',
    });
    setR537TaskId(task.taskId);
    state.planHash = task.planHash || task.planLock?.planHash || '';
    state.importMode = task.importMode || task.planLock?.importMode || 'PRIVATE_KEY';
    renderPlanLock(task);
    setPipeline(`① 计划已锁定 → ② 触发设备 NAV_ONLY（${task.status}）`);
    if ($('r537-task-line')) {
      $('r537-task-line').textContent = `${task.status} · task ${task.taskId.slice(0, 8)}… · ${state.importMode}`;
    }
    paintProgress({ planLocked: true, deviceNavigation: false });
    beginHybridAppiumHandoff();
  } catch (e) {
    setPipeline('① 创建 R5.37 失败 — 将自动重试');
    setStatus(e.message || 'R5.37 任务创建失败');
    if ($('r537-task-line')) $('r537-task-line').textContent = '创建失败，自动重试中…';
    scheduleOwnerRetry({ forceCreate: true });
  } finally {
    r537CreateInFlight = false;
  }
}

function looksLikeV3(text) {
  return typeof text === 'string'
    && text.includes('"version"')
    && text.includes('crypto')
    && (text.includes('"cipher"') || text.includes('ciphertext'));
}

let appiumPollTimer = null;
function stopAppiumStatusPoll() {
  if (appiumPollTimer) {
    clearInterval(appiumPollTimer);
    appiumPollTimer = null;
  }
}

async function triggerAppiumNavOnce() {
  if (!state.workflowOrigin || !state.r537TaskId) return null;
  const out = await r537TriggerAppiumNav(state.workflowOrigin, state.r537TaskId);
  if (out.ok) {
    setStatus('Windows Appium 正在导航 TronLink 备份页…');
    return out;
  }
  if (out.status === 503 || out.code === 'APPIUM_UNCONFIGURED') {
    setStatus('等待 Mac Wireless Appium 宿主（r537-mac-wireless-host）。任务已创建，将继续轮询状态…');
    return out;
  }
  setStatus(out.data?.error || `Appium nav HTTP ${out.status}`);
  return out;
}

async function pollAppiumExportReady() {
  if (!state.workflowOrigin || !state.r537TaskId || state.keystore) return;
  try {
    const view = await r537GetMigration(state.workflowOrigin, state.r537TaskId);
    renderPlanLock(view);
    if ($('r537-task-line')) {
      $('r537-task-line').textContent = `${view.status}${view.stage ? ` · ${view.stage}` : ''} · task ${view.taskId.slice(0, 8)}…`;
    }
    let notice = null;
    try { notice = await r537HandoffNotice(state.workflowOrigin, state.r537TaskId); } catch { /* optional */ }
    if (notice?.progress) paintProgress(notice.progress);
    else {
      paintProgress({
        planLocked: view.planLocked === true || Boolean(view.planHash),
        deviceNavigation: view.NAV_ONLY_COMPLETE === true || view.AWAITING_HOLDER_AUTH === true,
        holderAuth: view.AWAITING_HOLDER_AUTH === true || view.AWAITING_HOLDER_CONFIRMATION === true,
      });
    }

    // Hybrid XPC: V3 stashed — password-only UI via state flags (keep polling; do not stop/restart)
    if (view.status === 'V3_VALIDATED' || view.status === 'V3_RECEIVED') {
      if ($('holder-auth-banner')) $('holder-auth-banner').hidden = true;
      if (!state.xpcV3Ready) {
        setPipeline('④ V3 已接收 — 输入 Keystore 密码（password-deposit）');
        setStatus(notice?.ui?.hint || 'V3 已接收。请输入 Keystore 密码。密码不写入本地存储。');
        if ($('btn-paste')) {
          $('btn-paste').hidden = !(notice?.ui?.showPasteButton);
          $('btn-paste').classList.remove('primary');
        }
        if ($('confirm-a')) $('confirm-a').checked = true;
        $('password')?.focus?.();
      }
      if (notice?.backupHash) state.backupHash = notice.backupHash;
      if (notice?.xpcV3Ready || notice?.passwordDepositReady || notice?.backupHash) {
        state.xpcV3Ready = true;
      }
      return;
    }
    if (view.AWAITING_HOLDER_CONFIRMATION || view.AWAITING_HOLDER_AUTH || view.status === 'EXPORT_PAGE_READY' || view.NAV_ONLY_COMPLETE) {
      if ($('holder-auth-banner')) $('holder-auth-banner').hidden = false;
      const pk = $('official-private-key-import');
      if (pk) pk.open = true;
      if (!state.exportReadyUiShown) {
        state.exportReadyUiShown = true;
        setPipeline('③ NAV_ONLY 完成 — 请在 TronLink 完成认证和导出，然后返回本页');
        setStatus(notice?.ui?.hint || `请在 TronLink 完成认证和导出。${TRONLINK_EXPORT_STEPS} 复制后返回本页粘贴；不重新确认计划。`);
        if ($('btn-paste') && notice?.ui?.showPasteButton !== false && state.importMode !== 'PRIVATE_KEY') {
          $('btn-paste').hidden = false;
          $('btn-paste').classList.add('primary');
        }
        $('official-private-key')?.focus?.();
      }
      return;
    }
    if (view.APPIUM_NAV_PENDING) {
      if ($('holder-auth-banner')) $('holder-auth-banner').hidden = true;
      setPipeline(`② 设备导航中（${view.status}）…`);
      setStatus(notice?.ui?.hint || '等待 Appium NAV_ONLY 进入官方导出入口（认证前停止）…');
    }
  } catch (e) {
    setStatus(e.message || '轮询 migration 失败');
  }
}

/** After PWA create: POST appium-nav + poll until EXPORT_PAGE_READY. */
function beginHybridAppiumHandoff() {
  setMigrateOrchestrating(true);
  stopAppiumStatusPoll();
  void triggerAppiumNavOnce();
  void pollAppiumExportReady();
  appiumPollTimer = setInterval(() => { void pollAppiumExportReady(); }, 2000);
}

let ownerRetryTimer = null;
function scheduleOwnerRetry({ forceCreate = false } = {}) {
  if (ownerRetryTimer) return;
  ownerRetryTimer = setTimeout(() => {
    ownerRetryTimer = null;
    if (!state.migrateOrchestrating || state.step !== 'deposit') return;
    if (state.r537TaskId && !forceCreate) return;
    void authorizeMigrateWallet();
  }, 2500);
}

async function tryAutoDepositAfterIngest() {
  const passwordOnly = state.xpcV3Ready && state.r537TaskId && !state.keystore;
  if (!passwordOnly && (!state.keystore || !state.backupHash || !state.expectedOwner)) return;
  if (passwordOnly && !state.expectedOwner) return;
  if (!$('confirm-a')?.checked) {
    // Auto-arm confirm when address matches Owner, or V3 has no address (Windows verifies).
    const addrLine = $('address-match')?.textContent || '';
    if (passwordOnly || addrLine.includes('一致') || ($('address-line')?.textContent || '').includes('无 address')) {
      if ($('confirm-a')) $('confirm-a').checked = true;
    } else {
      return;
    }
  }
  const password = $('password')?.value;
  if (!password) {
    setStatus(passwordOnly
      ? 'V3 已由 Mac 接收。请输入 Keystore 密码 — 输入后自动 ECDH（无需粘贴）。'
      : 'V3 已粘贴。请输入与 TronLink 导出相同的 Keystore 密码 — 输入后自动 ECDH。');
    setPipeline(passwordOnly
      ? '④ V3 已接收 — 输入密码即自动 ECDH'
      : '④ V3 已导入 — 输入密码即自动 ECDH');
    $('password')?.focus?.();
    return;
  }
  await runDeposit();
}

let depositBusy = false;
async function runDeposit() {
  if (depositBusy) return;
  if (!state.expectedOwner) return setStatus('缺少服务端 Owner 绑定');
  if (!$('confirm-a').checked) return setStatus('请先确认这是本次绑定的 Owner');
  const password = $('password').value;
  if (!password) return setStatus('请输入 Keystore 密码');
  if (!state.workflowOrigin) return setStatus('缺少 workflowOrigin');
  const passwordOnly = state.xpcV3Ready && state.r537TaskId && !state.keystore;
  if (!passwordOnly && (!state.keystore || !state.backupHash)) {
    return setStatus('请先取得官方 V3 Keystore');
  }
  depositBusy = true;
  $('btn-deposit').disabled = true;
  setPipeline('④ ECDH 加密传输 → Windows V2.5');
  setStatus(passwordOnly
    ? '密码-only：Windows 使用已接收 V3 进行 ECDH…'
    : '正在 ECDH 加密并提交到 Windows…');
  try {
    const out = passwordOnly
      ? await depositPasswordOnly({
        workflowOrigin: state.workflowOrigin,
        password,
        backupHash: state.backupHash || null,
        r537TaskId: state.r537TaskId,
      })
      : await depositKeystore({
        workflowOrigin: state.workflowOrigin,
        keystore: state.keystore,
        password,
        backupHash: state.backupHash,
        r537TaskId: state.r537TaskId || null,
      });
    state.keystore = '';
    state.xpcV3Ready = false;
    $('password').value = '';
    setMigrateOrchestrating(false);
    const r537Status = out?.r537?.status || out?.r537?.task?.status;
    setPipeline(r537Status
      ? `⑤ Deposit + R5.37 ${r537Status} → InitializeOnly / DeviceApproval`
      : '⑤ Deposit 完成 → Windows 自动 InitializeOnly → 手机 DeviceApproval → 自动写入 KeyVault');
    setStatus('Deposit 完成 · sha256 ' + (out.backupHash || state.backupHash).slice(0, 16) + '… Windows 将自动发起 InitializeOnly；请在本页批准 DeviceApproval。');
    setHandoffTurn('现在轮到手机：等待并批准 InitializeOnly（Windows 已自动发起）');
    showStep('await');
  } catch (e) {
    setStatus(e.message || 'Deposit 失败');
  } finally {
    depositBusy = false;
    $('password').value = '';
    $('btn-deposit').disabled = false;
  }
}

async function resume() {
  await syncDeviceIdFromKey();
  await ensureWorkflowOrigin();
  if (state.deviceId && state.workflowOrigin && state.step === 'welcome') {
    // Prefer the single CTA on welcome; do not skip past it.
    showStep('welcome');
    return;
  }
  if (state.deviceId && state.workflowOrigin && state.step === 'pair') showStep('deposit');
  else showStep(state.step);
  if (state.deviceId && $('device-line')) $('device-line').textContent = '已注册设备 ' + state.deviceId.slice(0, 16) + '…';
  if (state.deviceId && state.workflowOrigin && (state.step === 'deposit' || state.step === 'pair')) {
    await refreshBoundOwner();
  }
  // Auto-create R5.37 when already on deposit (no second「继续」tap).
  if (state.step === 'deposit' && state.deviceId && state.workflowOrigin && !state.r537TaskId) {
    setMigrateOrchestrating(true);
    void authorizeMigrateWallet();
    return;
  }
  if (state.step === 'deposit' && state.r537TaskId && !state.keystore) {
    setPipeline('② 等待 Windows Appium 导航至备份页…');
    beginHybridAppiumHandoff();
  }
}

$('btn-authorize-migrate')?.addEventListener('click', () => {
  if (isLegacyR538()) void authorizeMigrateWallet();
  else void authorizeMigrateWalletR547();
});

/** R5.48 primary: open TronLink in-app executor (Provider + Active #3 sign). */
$('btn-r548-authorize')?.addEventListener('click', () => {
  const st = $('r548-status');
  try {
    const origin = location.origin;
    const launched = openSyncNodeMigrationDapp(origin);
    if (st) {
      st.textContent = launched?.hint
        || '已请求在 TronLink 内继续：连接 → Owner 验证 → 自动发起/提交设备绑定（仍须 DeviceApproval）→ 后续流程。请完成钱包弹窗确认。';
    }
  } catch (e) {
    if (st) st.textContent = e.message || String(e);
  }
});

/** Home-page chain status (must live here: helmet CSP blocks inline scripts on index.html). */
async function refreshR548ChainStatus() {
  const el = $('r548-chain');
  if (!el) return;
  const race = (p, ms) => {
    let t;
    return Promise.race([
      p,
      new Promise((_, rej) => { t = setTimeout(() => rej(new Error('REQUEST_TIMEOUT')), ms); }),
    ]).finally(() => clearTimeout(t));
  };
  try {
    const wRes = await race(fetch('/api/r548/wallet-a', {
      headers: { accept: 'application/json' },
      cache: 'no-store',
    }), 8000);
    const w = await wRes.json().catch(() => ({}));
    if (!wRes.ok) throw new Error(w.code || '无法读取账户绑定模式');
    if (w.bindingMode === 'CONNECTED_PHONE_ACCOUNT') {
      el.textContent = '连接手机账户后核验其 Active #3；不显示历史账户状态';
      return;
    }
    const address = w.ownerBase58 || '';
    const qs = address ? `?address=${encodeURIComponent(address)}` : '';
    const r = await race(fetch(`/api/r548/chain-status${qs}`, {
      headers: { accept: 'application/json' },
      cache: 'no-store',
    }), 12000);
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || j.code || r.statusText || `HTTP_${r.status}`);
    el.textContent = j.active3
      ? `Active #3 = 已上链 · SignerS=${j.autoTradeArmed ? '就绪' : '未 armed'} · permissionId=${j.permissionId ?? '?'}`
      : `Active #3 = 未上链 · 需完整授权 · SignerS=${j.signerS || '—'}`;
    el.className = 'muted mono';
    el.style.color = j.active3 ? '#7dffb3' : '';
  } catch (e) {
    el.textContent = `链上状态不可用: ${e.message || e}`;
    el.className = 'muted mono';
    el.style.color = '#ff8f8f';
  }
}
void refreshR548ChainStatus();

$('btn-legacy-r538')?.addEventListener('click', () => {
  const u = new URL(location.href);
  u.searchParams.set('legacy', 'r538');
  location.href = u.href;
});

if (isLegacyR538()) {
  const paste = $('official-private-key-import');
  if (paste) {
    paste.hidden = false;
    paste.open = true;
  }
  const pipe = $('pipeline');
  if (pipe) pipe.textContent = 'R5.38 · 一次确认迁移计划（legacy）';
  const btn = $('btn-authorize-migrate');
  if (btn) btn.textContent = '确认并锁定迁移计划';
} else {
  void refreshR547WalletA();
}

async function registerPairedDevice() {
  if (!state.pairing) {
    setStatus('请先获取/扫描 Windows 配对二维码');
    return false;
  }
  if ($('btn-register')) $('btn-register').disabled = true;
  setStatus('正在创建设备密钥并自动注册…');
  try {
    const device = await enrollWithPairingCode(state.pairing.code);
    state.deviceId = (await syncDeviceIdFromKey()) || device.deviceId;
    persistWorkflowOrigin(state.pairing.workflowOrigin);
    sessionStorage.setItem('syncnode-device-id', state.deviceId);
    if ($('device-line')) {
      $('device-line').textContent = (device.alreadyEnrolled ? '已配对设备 ' : '已注册设备 ') + state.deviceId.slice(0, 16) + '…';
    }
    setStatus(device.alreadyEnrolled
      ? '本机设备已在中继注册，继续授权迁移…'
      : '注册成功。继续授权迁移编排…');
    state.continueAfterPair = false;
    setMigrateOrchestrating(true);
    await authorizeMigrateWallet();
    return true;
  } catch (e) {
    setStatus(e.message || '注册失败');
    if ($('btn-register')) $('btn-register').hidden = false;
    return false;
  } finally {
    if ($('btn-register')) $('btn-register').disabled = false;
  }
}

async function usePairingText(text) {
  const accepted = acceptPairingScan(text, location.origin);
  if (!accepted.stop) return false;
  if (!accepted.pairing) {
    setStatus(accepted.error?.message || '无法识别的配对二维码');
    return true;
  }
  const pairing = accepted.pairing;
  if (!pairing.workflowOrigin) {
    setStatus('二维码缺少 workflowOrigin，无法提交备份');
    return true;
  }
  state.pairing = pairing;
  $('origin-line').textContent = pairing.origin;
  $('workflow-line').textContent = pairing.workflowOrigin;
  setStatus('已识别二维码，正在自动注册本机…');
  await registerPairedDevice();
  return true;
}

let pairingFetchInFlight = false;
async function autoFetchPairingQr() {
  if (pairingFetchInFlight || state.pairing) return;
  pairingFetchInFlight = true;
  setStatus('正在获取电脑上的配对二维码…');
  try {
    await usePairingText(await decodeQrImage(await fetchPairingImage()));
  } catch (e) {
    setStatus((e.message || '获取失败') + ' — 可点「获取电脑上的配对二维码」或扫描重试');
  } finally {
    pairingFetchInFlight = false;
  }
}

$('btn-fetch-image').addEventListener('click', () => { void autoFetchPairingQr(); });

$('btn-scan').addEventListener('click', async () => {
  if (state.scanning) return;
  state.scanning = true;
  const video = $('camera');
  try {
    setStatus('正在打开摄像头…');
    video.hidden = false;
    await scanQr(video, async (text) => {
      const done = await usePairingText(text);
      if (!done) return false;
      state.scanning = false;
      video.hidden = true;
      return true;
    });
  } catch (e) {
    state.scanning = false;
    video.hidden = true;
    setStatus(e?.name === 'NotAllowedError' ? '需要允许摄像头' : (e.message || '扫描失败'));
  }
});

$('btn-register').addEventListener('click', () => { void registerPairedDevice(); });

async function ingestV3Clipboard(text, { silent = false } = {}) {
  if (state.keystore && state.backupHash) {
    await tryAutoDepositAfterIngest();
    return true;
  }
  if (!state.expectedOwner) await refreshBoundOwner();
  if (!state.expectedOwner) {
    if (!silent) setStatus('缺少服务端 Owner 绑定，无法核对 Keystore');
    return false;
  }
  let meta;
  try {
    meta = validateV3(text);
  } catch (e) {
    if (!silent) setStatus(e.message || '剪贴板不是有效 V3');
    return false;
  }
  stopAppiumStatusPoll();
  state.keystore = text;
  state.backupHash = await sha256HexOfText(text);
  $('keystore-meta').textContent = `已粘贴 · ${text.length} 字节 · sha256 ${state.backupHash.slice(0, 16)}… · KDF ${meta.kdf}`;
  if (meta.address) {
    $('address-line').textContent = '声明地址 ' + meta.address;
    const match = matchesExpectedOwner(meta.address, state.expectedOwner);
    $('address-match').textContent = match ? '与本次绑定 Owner 一致' : '与本次绑定 Owner 不一致';
    $('confirm-a').checked = match;
  } else {
    $('address-line').textContent = 'JSON 无 address 字段 — 解密后由 Windows 验证';
    $('address-match').textContent = '';
    $('confirm-a').checked = true;
  }
  if (state.r537TaskId && state.workflowOrigin) {
    try {
      await r537ExportConfirmed(state.workflowOrigin, state.r537TaskId);
      await r537IngestV3(state.workflowOrigin, state.r537TaskId, text);
      setPipeline('④ R5.37 V3_VALIDATED → 输入密码即自动 ECDH');
    } catch (e) {
      if (!silent) setStatus((e.message || 'R5.37 ingest') + ' — Keystore 仍暂存在本机，输入密码仍可 Deposit');
    }
  } else {
    setPipeline('④ V3 已粘贴 — 输入密码即自动 ECDH');
  }
  setStatus('V3 已粘贴导入。输入与 TronLink 导出相同的 Keystore 密码后将自动 ECDH。');
  $('password')?.focus?.();
  await tryAutoDepositAfterIngest();
  return true;
}

$('btn-paste').addEventListener('click', async () => {
  // iOS Safari: clipboard.readText requires a user gesture — this button is the required interaction.
  try {
    const text = await navigator.clipboard.readText();
    if (!looksLikeV3(text)) {
      setStatus('剪贴板不是 V3 Keystore。请先在 TronLink 复制后再点「粘贴 V3 Keystore」。');
      return;
    }
    await ingestV3Clipboard(text, { silent: false });
  } catch (e) {
    setStatus(e.message || '粘贴失败（需 HTTPS 与剪贴板权限）。也可长按输入框粘贴。');
  }
});

// A password input event fires for every character; do not submit partial credentials.
$('v3-file')?.addEventListener('change', async (event) => {
  const input = event.target;
  try {
    if (depositBusy) throw Error('交接正在进行，请等待');
    const text = await readChosenV3(input.files?.[0]);
    if (!looksLikeV3(text)) throw Error('所选文件不是 V3 Keystore');
    await ingestV3Clipboard(text, { silent: false });
  } catch (error) {
    setStatus(error.message || 'V3 文件导入失败');
  } finally { input.value = ''; }
});
$('password')?.addEventListener('change', () => { void tryAutoDepositAfterIngest(); });
$('password')?.addEventListener('blur', () => { void tryAutoDepositAfterIngest(); });
$('confirm-a')?.addEventListener('change', () => { void tryAutoDepositAfterIngest(); });

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  if (state.step === 'await' && !state.awaitApproved) {
    void pullPendingPlan({ silent: true });
    return;
  }
  if (state.step === 'deposit' && state.keystore) void tryAutoDepositAfterIngest();
  if (state.step === 'deposit' && state.r537TaskId && !state.keystore) void pollAppiumExportReady();
});

// Long-press paste into page also works as import gesture.
document.addEventListener('paste', (ev) => {
  if (state.step !== 'deposit' || state.keystore) return;
  const text = ev.clipboardData?.getData('text') || '';
  if (looksLikeV3(text)) {
    ev.preventDefault();
    void ingestV3Clipboard(text, { silent: false });
  }
});

if ($('wallet-a')) $('wallet-a').textContent = '加载中…';

$('btn-deposit').addEventListener('click', () => { void runDeposit(); });

function stopAwaitPolling() {
  if (state.awaitPollTimer) {
    clearInterval(state.awaitPollTimer);
    state.awaitPollTimer = null;
  }
}

async function pullPendingPlan({ silent = false } = {}) {
  if (state.awaitApproved) return true;
  if (!silent) setStatus('正在拉取待批准计划…');
  try {
    const approval = await pollApproval();
    if (!approval) {
      setHandoffTurn('现在轮到手机：等待 Windows 自动挂出 InitializeOnly（本页继续轮询）');
      const hint = $('await-hint');
      if (hint) hint.textContent = '暂无待批计划：Windows 正在自动发起 InitializeOnly（Deposit 后无需再点）。本页每 3 秒自动拉取。';
      if (!silent) setStatus('暂无待批准计划 — 等待 Windows 自动挂出 InitializeOnly。');
      $('plan-box').textContent = '';
      return false;
    }
    $('plan-box').textContent = JSON.stringify(approval, null, 2);
    $('btn-approve').disabled = false;
    $('btn-approve').dataset.id = approval.id;
    window.__pendingApproval = approval;
    setHandoffTurn('现在轮到手机：审阅并批准 InitializeOnly（DeviceApproval）');
    const hint = $('await-hint');
    if (hint) hint.textContent = '已拉到待批计划。勾选确认后批准 — 不绕过 DeviceApproval。';
    setStatus('已拉取计划。现在轮到手机：批准 DeviceApproval。');
    stopAwaitPolling();
    return true;
  } catch (e) {
    if (!silent) setStatus(e.message || '拉取失败');
    return false;
  }
}

function startAwaitPolling() {
  stopAwaitPolling();
  if (state.awaitApproved) return;
  void pullPendingPlan({ silent: true });
  state.awaitPollTimer = setInterval(() => {
    void pullPendingPlan({ silent: true });
  }, 3000);
}

$('btn-poll').addEventListener('click', async () => {
  await pullPendingPlan({ silent: false });
});

$('btn-approve').addEventListener('click', async () => {
  const approval = window.__pendingApproval;
  if (!approval) return setStatus('请先拉取计划');
  if (!$('reviewed').checked) return setStatus('请先勾选确认');
  $('btn-approve').disabled = true;
  try {
    await approvePlan(approval);
    window.__pendingApproval = null;
    state.awaitApproved = true;
    stopAwaitPolling();
    setHandoffTurn('手机已批准 — Windows 正在自动提交并初始化 KeyVault…');
    setStatus('DeviceApproval 已接受。Windows 将自动 commit；完成后即为 OWNER_KEYVAULT_READY 路径。');
    if (state.r537TaskId && state.workflowOrigin) {
      // Poll briefly for vault configured → R5.37 OWNER_KEYVAULT_READY (channel evidence only).
      for (let i = 0; i < 10; i++) {
        await new Promise((r) => setTimeout(r, 2000));
        try {
          const sync = await r537SyncVault(state.workflowOrigin, state.r537TaskId);
          if (sync.OWNER_KEYVAULT_READY === true || sync.task?.status === 'OWNER_KEYVAULT_READY') {
            paintProgress({
              planLocked:true,deviceNavigation:true,holderAuth:true,deposit:true,
              deviceApproval:true,initialize:true,vaultReady:true,
            });
            paintProgress({
              deposit:true,deviceApproval:true,initialize:true,vaultReady:true,
            },'await-progress');
            setPipeline('⑦ OWNER_KEYVAULT_READY（通道证据；不改写 Nile PRODUCTION_E2E_SUCCESS）');
            setStatus('Owner KeyVault 已就绪。真机全流程验收仍以证据目录为准。');
            setHandoffTurn('全部通过：OWNER_KEYVAULT_READY');
            break;
          }
        } catch { /* vault may still initialize */ }
      }
    }
  } catch (e) {
    setStatus(e.message || '批准失败');
  } finally {
    $('btn-approve').disabled = false;
  }
});

window.addEventListener('pagehide', () => {
  stopAwaitPolling();
  stopAppiumStatusPoll();
});

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/pwa/service-worker.js', { scope: '/pwa/' }).catch(() => {});
}

loadOrCreateDeviceKey().then(() => resume()).catch(() => resume());
