/**
 * R5.48 TronLink executor page controller (ES module).
 * Loaded by classic r548-executor-boot.js after READY paint.
 * Only a fresh homepage launch auto-connects; direct loads stay manual.
 */
import {
  discoverTronLinkProvider,
  probeFlags,
  runR548AuthorizeFlow,
  classifyProviderError,
  attachWalletGuards,
  assertWalletA,
} from './r548-task-runner.js?rev=r556-disclosure-clarify';
import {
  runDiagnostics,
  attachDiagnostics,
  safeSerialize,
  providerDiscoverySnapshot,
} from './r548-diagnostics.js?rev=r556-disclosure-clarify';
import {
  summarizeDeviceBindingStatus,
  describeLocalPairing,
  rememberCandidateDeviceId,
  clearCandidateDeviceId,
  discardUnpairedCandidateDeviceId,
  pickBindCandidateFromInventory,
  describeNoEligibleBindCandidateZh,
  formatVaultStatusZh,
  redactSecretsForDisplay,
  buildDeviceStatusDiagnosis,
  buildDeviceTrustChecks,
  fetchDeviceBindingDiagnostics,
  fetchLabHostDevice,
  describeDeviceFreshness,
  preflightDeviceBinding,
  startDeviceBinding,
  commitDeviceBinding,
  runAutoDeviceBindFlow,
  describeAutoBindFailure,
  runAutoAccountVaultInitFlow,
  runAccountV3DepositFlow,
  ensureBrowserDeviceBoundForDeposit,
  startDeviceUnbind,
  commitDeviceUnbind,
  refreshHandoffStatus,
  createBrowserFetchApi,
  DEVICE_ID_RE,
} from './device-binding-ui.js?rev=r548-v1.5.2';

import { approvalEvidence, approvalJournal, pendingValid, sameRelease, withPageLock } from './interaction.js?rev=r548-v1.5.2';
window.__r548ModuleReady = true;
import { consumePhoneLaunch } from './phone-launch.js?rev=r556-disclosure-clarify';
window.__r548Booted = true;

/** FIELD01 / DEP06 — must appear in every JSON dump so Safari load can be proven. */
const PWA_REV = 'r548-v1.5.2';
window.__r548PwaRev = PWA_REV;

const TARGET_FALLBACK = null;
const $ = (id) => document.getElementById(id);

/** Per-step journal: start | ok | fail | timeout */
const stepLog = {};
function markStep(key, state, detail) {
  stepLog[key] = {
    state,
    at: new Date().toISOString(),
    ...(detail ? { detail: String(detail).slice(0, 240) } : {}),
  };
}

function raceTimeout(promise, ms, label) {
  let timer;
  return Promise.race([
    Promise.resolve(promise),
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`${label || 'request'}:TIMEOUT`)), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

async function getJson(url, ms = 10000) {
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const abortTimer = setTimeout(() => {
    try { ctrl?.abort(); } catch { /* ignore */ }
  }, ms);
  try {
    const r = await raceTimeout(
      fetch(url, {
        headers: { accept: 'application/json' },
        cache: 'no-store',
        signal: ctrl?.signal,
      }),
      ms + 500,
      'FETCH',
    );
    const body = await r.json().catch(() => ({}));
    return { ok: r.ok, status: r.status, body, error: r.ok ? null : (body.error || body.code || r.statusText) };
  } catch (e) {
    const msg = String(e?.message || e);
    return { ok: false, error: /TIMEOUT|AbortError/i.test(msg) ? 'REQUEST_TIMEOUT' : msg, body: {} };
  } finally {
    clearTimeout(abortTimer);
  }
}

function paint(id, text, cls) {
  const el = $(id);
  if (!el) return;
  el.textContent = text;
  if (cls) el.className = cls;
}

/** Ignore stale async paints when a newer generation started. */
function paintIfCurrent(gen, id, text, cls) {
  if (gen !== window.__r548UiGen) return false;
  paint(id, text, cls);
  return true;
}

/**
 * @param {object} steps
 * @param {string|null} failedKey
 * @param {string|null} activeKey
 * @param {{ blockedKey?: string|null }} [opts] — probed but not approved / binding required
 */
function setProgress(steps = {}, failedKey = null, activeKey = null, opts = {}) {
  const blockedKey = opts.blockedKey || null;
  for (const li of document.querySelectorAll('#progress li')) {
    const k = li.getAttribute('data-k');
    li.classList.remove('done', 'fail', 'blocked');
    const base = li.textContent.replace(/^[○✓×⚠…]+\s*/, '');
    if (failedKey && k === failedKey) {
      li.classList.add('fail');
      li.textContent = `× ${base}`;
      continue;
    }
    if (blockedKey && k === blockedKey) {
      li.classList.add('blocked');
      li.textContent = `⚠ ${base}`;
      continue;
    }
    if (steps[k]) {
      li.classList.add('done');
      li.textContent = `✓ ${base}`;
    } else if (activeKey && k === activeKey) {
      li.textContent = `… ${base}`;
    } else {
      li.textContent = `○ ${base}`;
    }
  }
}

function show(obj) {
  // Provider / tronWeb graphs are cyclic — never raw JSON.stringify.
  // Tokens / secrets are redacted for on-screen diagnostics (UI04).
  // pwaRev first so FIELD/DEP logs prove which bundle Safari actually ran.
  $('out').textContent = safeSerialize({
    pwaRev: PWA_REV,
    LOADED_PWA_REV_VERIFIED: versionVerified,
    ...redactSecretsForDisplay(obj),
    lifecycle: journal.snapshot(),
    stepLog,
  });
}

function looksLikeTronLinkShell() {
  const ua = navigator.userAgent || '';
  return /TronLink|TokenPocket|imToken/i.test(ua)
    || Boolean(window.tron?.isTronLink)
    || Boolean(window.tronLink)
    || Boolean(window.tronWeb && window.tronWeb !== false);
}

let walletA = window.__r548TargetWalletA || TARGET_FALLBACK;
let autoBindOwner = true;
let previousBindingId = null;
let launchRequested = false;
try {
  launchRequested = consumePhoneLaunch({
    href: location.href,
    storage: sessionStorage,
    replaceUrl: url => history.replaceState(null, '', url),
  });
} catch { /* Storage unavailable: retain manual action instead of repeated wallet prompts. */ }
let busy = false;
let detachGuards = () => {};
let flowGen = 0;
/** Last Owner session from a completed probe — required for G3 bind/unbind APIs. */
let lastOwnerSession = null;
let pendingBinding = null;
const evidence = approvalEvidence()
function renderEvidence(event) {
  const view=evidence.observe(event)
  paint('approval-evidence', view.summary, 'muted')
}
const journal = approvalJournal(message => paint('approval-live', message, 'muted'));
// A tab-local marker is historical only. Never persist credentials or approval.
const marker = 'syncnode.r548.interrupted';
try {
  if (sessionStorage.getItem(marker)) {
    launchRequested = false;
    journal.note('RESTORED');
  }
} catch { /* storage unavailable */ }
function guarded(action) {
  return withPageLock(navigator.locks, async () => {
    try { sessionStorage.setItem(marker, '1'); } catch {}
    try { await action(); }
    finally {
      if (!pendingBinding) {
        try { sessionStorage.removeItem(marker); } catch {}
      }
    }
  }, () => journal.note('OTHER_TAB')).catch(() => journal.note('UNKNOWN'));
}
window.addEventListener('pageshow', event => {
  if (event.persisted) location.replace(location.pathname + '?autorun=0');
});
let auxiliaryBusy = false;
let expiryTimer;
function setPending(request) {
  clearTimeout(expiryTimer);
  pendingBinding = request;
  if (!request) {
    $('g3-commit-bind').disabled = true;
    try { if (!busy && !auxiliaryBusy) sessionStorage.removeItem(marker); } catch {}
    paint('g3-pending', '当前页面没有待提交的绑定。', 'muted');
    return;
  }
  if (!pendingValid(request)) {
    pendingBinding = null;
    journal.note('UNKNOWN');
    return;
  }
  journal.note('HOLDER_APPROVAL_WAIT');
  $('g3-commit-bind').disabled = false;
  expiryTimer = setTimeout(() => {
      if (pendingBinding !== request) return;
      setPending(null);
      journal.note('CLIENT_WAIT_ELAPSED');
      paint('g3-msg', '本地等待已结束，请刷新服务端状态。', 'muted');
  }, Number(request.expiresAt) - Date.now());
}
function exclusive(id, action) {
  $(id)?.addEventListener('click', async () => {
    if (!versionVerified || busy || auxiliaryBusy) return;
    auxiliaryBusy = true;
    try {
      if (['g3-refresh','g4-run-diag','g5-run-trust','g3-vault-crypto-probe'].includes(id)) await action();
      else await guarded(action);
    }
    catch { journal.note('UNKNOWN'); }
    finally { auxiliaryBusy = false; }
  });
}
const fetchApi = createBrowserFetchApi('');
$('reload-version')?.addEventListener('click', () => location.reload());
const releaseCheck = Promise.resolve().then(() => fetch('/pwa/release.json', {cache: 'no-store', signal: AbortSignal.timeout(8000)}))
  .then(res => res.ok ? res.json() : null)
  .then(data => sameRelease(PWA_REV, data?.revision, window.__executorBootRev, $('btn-run')?.dataset.revision))
  .catch(() => false);
let versionVerified = false;
void releaseCheck.then(ok => {
  versionVerified = ok;
  if (!ok) {
    $('btn-run').disabled = true;
    if ($('reload-version')) $('reload-version').hidden = false;
    else paint('status', '页面版本过旧，请强制刷新。', 'bad');
    paint('approval-live', '版本冲突或无法核验，请联网刷新。', 'bad');
  }
});
const overview = $('combined-state');
const stages = ['g3-binding-status', 'g4-summary', 'g5-summary'].map($);
if (overview && stages.every(Boolean)) {
  const update = () => {
    overview.textContent = stages.map((el, i) => 'G' + (3+i) + ' · ' + (el.hidden ? '待核验' : el.textContent)).join(' / ');
  };
  const observer = new MutationObserver(update);
  stages.forEach(el => observer.observe(el, {attributes:true, childList:true, subtree:true}));
  update();
}

function setLayer(id, on, text) {
  const el = $(id);
  if (!el) return;
  el.className = on ? 'on' : 'off';
  el.textContent = text;
}

function showAccountDepositPanel(show) {
  const el = $('g3-account-deposit');
  if (el) el.hidden = !show;
}

function paintG3(summary, message, opts = {}) {
  const panel = $('g3-device-binding');
  if (!panel) return;
  panel.hidden = false;
  if (summary.DEVICE_TRUST_STATUS === 'REVOKED') {
    setPending(null);
    clearCandidateDeviceId();
    $('g3-device-id').value = '';
    $('g5-device-pick')?.replaceChildren();
    journal.note('DEVICE_APPROVAL_REVOKED');
    for (const id of ['g4-checks','g5-checks']) $(id)?.replaceChildren();
    for (const id of ['g4-summary','g5-summary','g3-binding-status','g3-msg','g3-pair-status']) {
      if ($(id)) $(id).hidden = false;
      paint(id, '设备已撤销，请重新核验。', 'bad');
    }
    for (const id of ['g3-layer-wallet','g3-layer-device','g3-layer-trade','g3-deposit-status','g3-vault-status','g3-address']) {
      paint(id, '待重新核验', 'muted');
    }
    $('g3-unbind').disabled = true;
    $('g3-v3-consent').checked = false;
    showAccountDepositPanel(false);
    return;
  }
  const vaultZh = formatVaultStatusZh(summary);
  let pairing = describeLocalPairing();
  const needDeposit = summary.bindingRequired !== true
    && summary.vaultConfigured !== true
    && summary.depositReady !== true;
  showAccountDepositPanel(needDeposit || opts.forceDeposit === true);
  paint('g3-address', summary.address || '—', 'mono');
  paint(
    'g3-binding-status',
    `绑定状态：${summary.deviceBindingStatus} · turn=${summary.turn || '—'} · 已绑定设备数=${summary.boundDeviceCount}`,
    summary.bindingRequired ? 'bad' : 'ok',
  );
  paint('g3-vault-status', vaultZh.vaultLine, vaultZh.vaultOk ? 'ok' : 'muted');
  paint('g3-deposit-status', vaultZh.depositLine, 'muted');
  setLayer('g3-layer-wallet', summary.layers.walletConnected, `钱包连接：${summary.layers.walletConnected ? '已连接（地址已验证会话）' : '未连接'}`);
  setLayer('g3-layer-device', summary.layers.deviceBound, `设备绑定：${summary.layers.deviceBound ? '已绑定批准设备' : '未绑定（DEVICE_BINDING_REQUIRED）'}`);
  setLayer('g3-layer-trade', false, '交易授权：未进入（须先完成设备绑定与 DeviceApproval）');
  if (message) paint('g3-msg', message, summary.bindingRequired ? 'bad' : 'muted');
  const input = $('g3-device-id');
  if (input && !input.value) {
    if (pairing.deviceId) input.value = pairing.deviceId;
    else if (summary.suggestedDeviceId && DEVICE_ID_RE.test(summary.suggestedDeviceId)) {
      input.value = summary.suggestedDeviceId;
      rememberCandidateDeviceId(summary.suggestedDeviceId);
      pairing = describeLocalPairing();
    }
  }
  // Paint pair-status after optional autofill so it cannot disagree with G4-01.
  paint('g3-pair-status', pairing.label, pairing.pairedLocally ? 'ok' : 'bad');
  if ($('g3-commit-bind')) $('g3-commit-bind').disabled = !pendingBinding?.bindingId;
  // UI05: unbind only when this account already has a bound device
  if ($('g3-unbind')) $('g3-unbind').disabled = !summary.layers.deviceBound;
  if ($('g3-pending')) {
    paint(
      'g3-pending',
      pendingBinding
        ? '已有绑定请求，等待配对设备持有人确认。'
        : '尚无进行中的绑定请求（不是审批失败，而是尚未发起）',
      'muted',
    );
  }
  // Local/handoff G4 preview; full server merge via「G4 设备状态诊断」
  if (opts.skipG4 !== true) {
    $('g5-checks')?.replaceChildren();
    paint('g5-summary', '快照已更新，需重新核验 G5。', 'muted');
    paintG4Checks(buildDeviceStatusDiagnosis({
      local: pairing,
      handoff: {
        pairedDeviceCount: summary.pairedDeviceCount,
        boundDeviceCount: summary.boundDeviceCount,
        serverPairedButNotBoundToSession: summary.serverPairedButNotBoundToSession,
      },
    }));
  }
}

function paintCheckList(listId, summaryId, diagnosis, okWhen) {
  const list = $(listId);
  const summaryEl = $(summaryId);
  if (!list || !summaryEl) return;
  list.hidden = false;
  summaryEl.hidden = false;
  list.replaceChildren();
  for (const c of diagnosis.checks || []) {
    const li = document.createElement('li');
    const mark = c.status === 'pass' ? '✓' : c.status === 'fail' ? '×' : c.status === 'warn' ? '⚠' : '·';
    li.className = c.status === 'pass' ? 'on' : c.status === 'fail' || c.status === 'warn' ? 'off' : '';
    li.textContent = `${mark} ${c.id} ${c.title}：${c.detail}`;
    list.appendChild(li);
  }
  paint(summaryId, diagnosis.summaryZh, okWhen(diagnosis) ? 'ok' : 'bad');
}

function paintG4Checks(diagnosis) {
  paintCheckList('g4-checks', 'g4-summary', diagnosis, (d) => d.boundDeviceCount > 0);
}

function paintG5Checks(trust) {
  paintCheckList('g5-checks', 'g5-summary', trust, (d) => d.DEVICE_BINDING_VERIFIED === true);
}

/** Keep G3 pair-status / G4-01 in sync after sessionStorage or input changes. */
function refreshLocalPairingUi() {
  const pairing = describeLocalPairing();
  paint('g3-pair-status', pairing.label, pairing.pairedLocally ? 'ok' : 'bad');
  return pairing;
}

function applyCandidateDeviceId(deviceId, { reason } = {}) {
  if (!DEVICE_ID_RE.test(deviceId || '')) return false;
  const id = deviceId.toLowerCase();
  const input = $('g3-device-id');
  if (input) input.value = id;
  rememberCandidateDeviceId(id);
  const pick = $('g5-device-pick');
  if (pick && [...pick.options].some((o) => o.value === id)) pick.value = id;
  // Avoid stale「本机未记录」while G4-01 already sees the stored id.
  refreshLocalPairingUi();
  if (reason) paint('g3-msg', reason, 'muted');
  return true;
}

/**
 * @param {Array} inventory
 * @param {{ autoFillEmptyInput?: boolean }} [opts]
 *   autoFillEmptyInput=false after stale discard (AUTO_REPLACE_CANDIDATE=false).
 */
function fillDevicePicker(inventory, opts = {}) {
  const autoFillEmptyInput = opts.autoFillEmptyInput !== false;
  const pick = $('g5-device-pick');
  if (!pick) return;
  const previous = pick.value;
  pick.replaceChildren();
  const placeholder = document.createElement('option');
  placeholder.value = '';
  placeholder.textContent = inventory?.length
    ? `— 共 ${inventory.length} 台已配对（选择后填入下方；≠ 批准）—`
    : '— 无已配对设备 —';
  pick.appendChild(placeholder);
  for (const row of inventory || []) {
    const opt = document.createElement('option');
    opt.value = row.deviceId;
    const flags = [
      row.deviceType || '?',
      row.hasPublicKey ? 'pubkey(非持有证明)' : 'no-key',
      row.boundToThisOwner ? '已绑本账户' : '未绑本账户',
      // Boolean only — never show other Owner identities
      row.hasAnyOwnerBinding ? '有归属(身份不公开)' : '无归属',
      describeDeviceFreshness(row).labelZh,
    ].join(' · ');
    opt.textContent = `${row.deviceIdPreview} · ${flags}`;
    pick.appendChild(opt);
  }
  if (previous && inventory?.some((r) => r.deviceId === previous)) {
    pick.value = previous;
    return;
  }
  // Prefer eligible unbound/no-other-owner P-256 for dropdown hint only when auto-fill allowed.
  const candidate = pickBindCandidateFromInventory(inventory);
  if (!candidate) return;
  pick.value = candidate;
  if (!autoFillEmptyInput) return;
  const input = $('g3-device-id');
  if (input && !input.value) {
    applyCandidateDeviceId(candidate, {
      reason: `已自动填入无归属且未绑本账户候选（${candidate.slice(0, 8)}…${candidate.slice(-6)}）。标识 ≠ 批准；请点「发起绑定」。`,
    });
  }
}

/**
 * G5 security probe: inventory + forged-id reject evidence. Never creates a binding / never skips approval.
 * @param {{ quiet?: boolean }} [opts]
 */
async function runG5TrustVerification(opts = {}) {
  if (!lastOwnerSession?.token) {
    if (!opts.quiet) paint('g3-msg', '请先完成 Owner 登录，再跑 G5 信任核验。', 'bad');
    return null;
  }
  let deviceId = ($('g3-device-id')?.value || '').trim().toLowerCase();
  if (!opts.quiet) paint('g3-msg', 'G5：拉取清单 + KeyVault 隔离 + 未授权预检（不创建绑定）…', 'muted');
  const server = await fetchDeviceBindingDiagnostics({
    fetchApi,
    token: lastOwnerSession.token,
    deviceId: DEVICE_ID_RE.test(deviceId) ? deviceId : undefined,
  });
  // P01: discard proven-unpaired session candidate only (AUTO_REPLACE_CANDIDATE=false).
  // After discard: refresh picker for display, do NOT auto-fill / auto-bind another device.
  let discardedStale = false;
  if (DEVICE_ID_RE.test(deviceId)) {
    const drop = discardUnpairedCandidateDeviceId({
      deviceId,
      pairedOnRelay: server?.candidate?.pairedOnRelay,
      inventory: server?.inventory,
    });
    if (drop.discarded) {
      discardedStale = true;
      const input = $('g3-device-id');
      if (input && input.value.trim().toLowerCase() === deviceId) input.value = '';
      deviceId = '';
      if (!opts.quiet) {
        paint(
          'g3-msg',
          `已丢弃未配对本机会话候选（${drop.deviceId.slice(0, 8)}…）。请从清单手动选择后重试；≠ 自动换绑、≠ 跳过 DeviceApproval。`,
          'muted',
        );
      }
    }
  }
  fillDevicePicker(server.inventory || [], { autoFillEmptyInput: !discardedStale });
  const pairingAfterFill = refreshLocalPairingUi();
  const filledId = ($('g3-device-id')?.value || '').trim().toLowerCase();
  const forged = await preflightDeviceBinding({
    fetchApi,
    token: lastOwnerSession.token,
    deviceId: '00'.repeat(32),
  });
  let preflight = null;
  if (DEVICE_ID_RE.test(filledId || deviceId)) {
    preflight = await preflightDeviceBinding({
      fetchApi,
      token: lastOwnerSession.token,
      deviceId: filledId || deviceId,
    });
  }
  // FIX01: same-time P02 handoff snapshot for G4/G5 (do not invent INCONSISTENT vs TRUST_VERIFIED).
  const handoff = await refreshHandoffStatus({ fetchApi, token: lastOwnerSession.token }).catch(() => null);
  const cand = filledId || deviceId || null;
  const trust = buildDeviceTrustChecks({
    server,
    preflight,
    preflightUnauthorized: forged,
    handoff,
    candidateDeviceId: cand,
  });
  paintG5Checks(trust);
  paintG4Checks(buildDeviceStatusDiagnosis({
    local: pairingAfterFill,
    server,
    handoff,
    candidateDeviceId: cand,
  }));
  const msg = `${trust.summaryZh} · 伪造 id 预检 code=${forged.code || 'null'} · G5_SECURITY_VERIFIED=false`;
  paint('g3-msg', msg, 'bad');
  show({
    g5: trust,
    preflight,
    preflightUnauthorized: forged,
    inventoryCount: server.inventory?.length ?? 0,
    G5_SECURITY_VERIFIED: false,
    PRODUCTION_E2E_SUCCESS: false,
    DEVICE_BINDING_VERIFIED: false,
  });
  return { server, trust, forged, preflight };
}

function hideG3() {
  const panel = $('g3-device-binding');
  if (panel) panel.hidden = true;
}

async function refreshBackend(gen) {
  markStep('health', 'start');
  markStep('walletA', 'start');
  const [w, h] = await Promise.all([
    getJson('/api/r548/wallet-a', 8000),
    getJson('/api/r548/health', 8000),
  ]);
  if (gen !== window.__r548UiGen) return { stale: true };

  if (w.ok && w.body?.bindingMode === 'CONNECTED_PHONE_ACCOUNT') {
    autoBindOwner = true;
    walletA = null;
    markStep('walletA', 'ok', '手机连接后自动绑定');
    paintIfCurrent(gen, 'wallet-a', '连接手机钱包后自动绑定本次账户', 'mono');
  } else if (w.ok && w.body?.ownerBase58) {
    autoBindOwner = false;
    walletA = w.body.ownerBase58;
    markStep('walletA', 'ok', walletA);
    paintIfCurrent(gen, 'wallet-a', w.body.display || walletA, 'mono');
  } else {
    markStep('walletA', w.error === 'REQUEST_TIMEOUT' ? 'timeout' : 'fail', w.error || w.status);
    paintIfCurrent(
      gen,
      'wallet-a',
      `等待手机账户绑定（接口: ${w.error || w.status || 'fail'}）`,
      'mono bad',
    );
    walletA = TARGET_FALLBACK;
  }

  if (h.ok && h.body) {
    markStep('health', 'ok', `${h.body.prepareMode} · pwaRev=${PWA_REV}`);
    paintIfCurrent(
      gen,
      'health',
      `prepare=${h.body.prepareMode} · signer=${h.body.signerConfigured} · chainBuild=${h.body.chainBuildConfigured} · broadcast=${h.body.broadcastEnabled} · pwaRev=${PWA_REV}`,
      'muted',
    );
  } else {
    markStep('health', h.error === 'REQUEST_TIMEOUT' ? 'timeout' : 'fail', h.error || h.status);
    paintIfCurrent(gen, 'health', `健康检查失败: ${h.error || (`HTTP ${h.status}`)}`, 'bad');
  }

  if (!walletA) {
    markStep('chain', 'skipped', '自动绑定模式：连接账户后再查询 Active #3');
    return { w, h, c: null };
  }
  markStep('chain', 'start');
  const chainUrl = `/api/r548/chain-status?address=${encodeURIComponent(walletA)}`;
  const c = await getJson(chainUrl, 12000);
  if (gen !== window.__r548UiGen) return { stale: true };
  if (c.ok && c.body) {
    markStep('chain', 'ok', `active3=${c.body.active3}`);
  } else {
    markStep('chain', c.error === 'REQUEST_TIMEOUT' ? 'timeout' : 'fail', c.error || c.status);
  }
  window.__r548Early = { wallet: w, health: h, chain: c, owner: walletA };
  return { w, h, c };
}

async function boot() {
  const gen = ++window.__r548UiGen;
  window.__r548Gen = gen;

  try {
    attachDiagnostics({
      buttonId: 'r548-run-diagnostics',
      outputId: 'r548-diagnostics-output',
    });
    $('r548-diagnostics-output').hidden = false;
  } catch (e) {
    show({ diagnosticsAttachError: String(e?.message || e) });
  }

  const inShell = looksLikeTronLinkShell();
  if (!inShell) {
    $('env-warn').innerHTML = '当前更像 <strong>Safari</strong>。请从首页进入 <strong>TronLink</strong>，选择要授权的 Nile 账户后再连接。';
  }

  // Diagnostic node requests must not delay the requested wallet connection.
  void runDiagnostics().then((diag) => {
    if (gen === window.__r548UiGen) {
      $('r548-diagnostics-output').textContent = safeSerialize({
        pwaRev: PWA_REV,
        LOADED_PWA_REV_VERIFIED: versionVerified,
        diag,
        stepLog,
      });
    }
  }).catch(() => {});
  const [early, discovered] = await Promise.all([
    refreshBackend(gen),
    discoverTronLinkProvider({ timeoutMs: launchRequested ? 4000 : 1600 }),
  ]);
  if (gen !== window.__r548UiGen) return;

  show({
    ready: true,
    autoConnectDisabled: !launchRequested,
    inTronLinkShell: inShell,
    discovered: providerDiscoverySnapshot(discovered),
    walletA,
    early: early?.stale ? { stale: true } : window.__r548Early,
  });

  if (busy || auxiliaryBusy || lastOwnerSession) return;
  if (discovered.provider) {
    markStep('provider', 'ok', discovered.source);
    setProgress({ provider: true });
  } else {
    markStep('provider', 'fail', 'NOT_FOUND');
  }

  const chainOk = early?.c?.ok && early.c.body?.active3;
  paintIfCurrent(
    gen,
    'status',
    chainOk
      ? 'READY · 链上已有 Active #3。确认 TronLink 选中钱包 A 后点蓝色按钮（仅验证，可跳过签名）。'
      : discovered.provider
        ? `READY · 已检测到 Provider（${discovered.source}）。请确认当前账户后手动点击蓝色按钮。`
        : inShell
          ? 'READY · 尚未检测到 Provider。可点「检查连接与脚本」或稍后点蓝色按钮重试。'
          : 'READY · 请从首页 Deep Link 进入 TronLink 后再授权。',
    'ok',
  );
  if (launchRequested && discovered.provider && autoBindOwner) {
    launchRequested = false;
    await runFullFlow();
  }
}

function runFullFlow() { return guarded(runCurrentFlow); }
async function runCurrentFlow() {
  if (!await releaseCheck || busy || auxiliaryBusy) return;
  if (pendingValid(pendingBinding)) return journal.note('HOLDER_APPROVAL_WAIT');
  setPending(null);
  renderEvidence({state:'reset'});
  journal.note('START');
  launchRequested = false;
  busy = true;
  flowGen += 1;
  const myFlow = flowGen;
  $('btn-run').disabled = true;
  paint('status', '连接手机钱包并绑定本次账户…', 'muted');
  setProgress({}, null, 'provider');
  try {
    if (!walletA) walletA = TARGET_FALLBACK;
    const result = await runR548AuthorizeFlow({
      walletA,
      autoBindOwner,
      previousBindingId,
      discoverTimeoutMs: 2500,
      requireOwnerSession: true,
      onStep: (ev) => {
        if (myFlow !== flowGen) return;
        if (ev.phase === 'bound') {
          walletA = ev.address;
          previousBindingId = ev.bindingId;
          paint('wallet-a', walletA, 'mono');
        }
        const activeKey = ({
          connect: 'connected',
          'owner-session': 'ownerSession',
          'device-approval': 'deviceApprovalHandoff',
        })[ev.phase] || null;
        const blockedKey = ev.state === 'blocked' ? 'deviceApprovalHandoff' : null;
        setProgress(ev.steps || {}, null, blockedKey ? null : activeKey, { blockedKey });
        paint('status', ev.message || '', ev.state === 'blocked' ? 'bad' : 'muted');
        if (ev.phase) markStep(ev.phase, ev.state || 'ok', ev.message);
        if (ev.prepared || ev.uploaded || ev.chain || ev.discovered || ev.address || ev.deviceApproval) show(ev);
      },
    });
    if (myFlow !== flowGen) return;
    detachGuards();
    if (result.address) {
      assertWalletA(result.address, walletA);
      const d = await discoverTronLinkProvider({ timeoutMs: 400 });
      if (d.provider) {
        detachGuards = attachWalletGuards(d.provider, (reason) => {
          flowGen++;
          lastOwnerSession = null;
          setPending(null);
          clearCandidateDeviceId();
          // Drop the entire previous account view and prevent launch replay.
          document.body.replaceChildren(document.createTextNode('账户或网络已变化，正在重新核验…'));
          location.replace(location.pathname + '?autorun=0');
          paint('status', `连接状态已改变：${reason} — 已停止后续步骤`, 'bad');
        });
      }
    }
    const bindingBlocked = result.path === 'OWNER_SESSION_VERIFIED_DEVICE_BINDING_REQUIRED';
    setProgress(result.steps, null, null, {
      blockedKey: bindingBlocked ? 'deviceApprovalHandoff' : null,
    });
    if (lastOwnerSession && result.address !== lastOwnerSession.address) {
      lastOwnerSession = null;
      setPending(null);
      hideG3();
      clearCandidateDeviceId();
      $('g3-device-id').value = '';
      $('g5-device-pick')?.replaceChildren();
    }
    if (result.ownerSession?.token) {
      lastOwnerSession = {
        token: result.ownerSession.token,
        address: result.address,
        expiresAt: result.ownerSession.expiresAt,
      };
    }
    /** After bind (or when already bound): refresh G4/G5 + auto account KeyVault InitializeOnly. */
    async function continueAccountVaultAfterBind(bindOut = null) {
      if (!lastOwnerSession?.token || myFlow !== flowGen) return null;
      let handoff = await refreshHandoffStatus({ fetchApi, token: lastOwnerSession.token });
      let summary = summarizeDeviceBindingStatus(handoff, {
        address: result.address,
        readyForDeviceApproval: result.deviceApproval?.readyForDeviceApproval === true,
        r52Enabled: true,
      });
      paintG3(summary, '绑定后刷新权威 handoff；接着自动检查本账户 KeyVault…');
      try {
        await runG5TrustVerification({ quiet: true });
      } catch (e) {
        paint('g3-msg', `G5 绑定后复测失败：${e.code || e.message}`, 'bad');
      }
      if (summary.bindingRequired) {
        paint('status', '自动绑定未解除 DEVICE_BINDING_REQUIRED。', 'bad');
        show({ autoBind: bindOut, g3: summary, handoff, PRODUCTION_E2E_SUCCESS: false });
        return { handoff, summary, vault: null };
      }
      if (summary.vaultConfigured && summary.vaultOwnerMatchesSession) {
        paint(
          'status',
          '设备已绑定且本账户 KeyVault 已就绪。可再点主按钮继续 DeviceApproval / Active #3。',
          'ok',
        );
        paintG3(summary, 'P01+P02 报告就绪（生产门禁仍 false）。');
        show({ autoBind: bindOut, g3: summary, handoff, PRODUCTION_E2E_SUCCESS: false });
        return { handoff, summary, vault: { ok: true, alreadyConfigured: true } };
      }

      const deviceId = ($('g3-device-id')?.value || '').trim().toLowerCase()
        || (summary.suggestedDeviceId || '').toLowerCase();
      if (!DEVICE_ID_RE.test(deviceId)) {
        paint('status', 'P02：无可用 deviceId，无法自动 InitializeOnly。', 'bad');
        show({ autoBind: bindOut, g3: summary, handoff, PRODUCTION_E2E_SUCCESS: false });
        return { handoff, summary, vault: null };
      }

      markStep('account-vault', 'start', '自动账户 KeyVault InitializeOnly…');
      const vaultOut = await runAutoAccountVaultInitFlow({
        fetchApi,
        token: lastOwnerSession.token,
        deviceId,
        waitMs: 120_000,
        onStatus: (ev) => {
          if (myFlow !== flowGen) return;
          paint('status', ev.message || '', ev.state === 'ok' ? 'ok' : ev.state === 'blocked' ? 'bad' : 'muted');
          paint('g3-msg', ev.message || '', 'muted');
          if (ev.phase) markStep(ev.phase, ev.state || 'ok', ev.message);
        },
      });
      handoff = await refreshHandoffStatus({ fetchApi, token: lastOwnerSession.token });
      summary = summarizeDeviceBindingStatus(handoff, {
        address: result.address,
        r52Enabled: true,
      });
      try {
        await runG5TrustVerification({ quiet: true });
      } catch (e) {
        paint('g3-msg', `G5 KeyVault 后复测失败：${e.code || e.message}`, 'bad');
      }

      if (vaultOut?.code === 'ACCOUNT_V3_DEPOSIT_REQUIRED') {
        markStep('account-vault', 'blocked', 'ACCOUNT_V3_DEPOSIT_REQUIRED');
        paint(
          'status',
          'P02：正在自动配对/绑定本浏览器 Deposit 设备（无需手扫 QR）…完成后请选本账户 V3 + 密码并点存入。',
          'muted',
        );
        paintG3(
          summary,
          '设备已绑定；自动准备浏览器 Deposit 设备 → 选 V3 存入 → InitializeOnly。',
          { forceDeposit: true },
        );
        let depositDevice = null;
        try {
          markStep('deposit-enroll', 'start', 'auto pairing-image enroll');
          depositDevice = await ensureBrowserDeviceBoundForDeposit({
            fetchApi,
            token: lastOwnerSession.token,
            onStatus: (ev) => {
              if (myFlow !== flowGen) return;
              paint('status', ev.message || '', ev.state === 'ok' ? 'ok' : 'muted');
              paint('g3-msg', ev.message || '', 'muted');
              if (ev.phase) markStep(ev.phase, ev.state || 'ok', ev.message);
            },
          });
          markStep('deposit-enroll', 'ok', depositDevice.deviceId?.slice(0, 8));
          // Handoff snapshot before bind still had boundDeviceCount=1; refresh authoritative count.
          handoff = await refreshHandoffStatus({ fetchApi, token: lastOwnerSession.token });
          summary = summarizeDeviceBindingStatus(handoff, {
            address: lastOwnerSession.address,
            r52Enabled: true,
          });
          // P01 R02: do not let paintG3 local-only G4 overwrite; refresh G4 with same server snap.
          const depositDiag = await fetchDeviceBindingDiagnostics({
            fetchApi,
            token: lastOwnerSession.token,
            deviceId: depositDevice.deviceId,
          }).catch(() => null);
          paintG3(
            summary,
            `浏览器 Deposit 设备 ${String(depositDevice.deviceId || '').slice(0, 8)}… 账户绑定记录存在（bound=${summary.boundDeviceCount}；≠会话候选 Relay 权威）。下一步：选本账户 V3 + 密码 → 勾选授权 → 存入。`,
            { forceDeposit: true, skipG4: true },
          );
          if (depositDiag) {
            paintG4Checks(buildDeviceStatusDiagnosis({
              local: describeLocalPairing(),
              handoff,
              server: depositDiag,
              candidateDeviceId: depositDevice.deviceId,
            }));
          }
          paint(
            'status',
            'P02 设备就绪（浏览器已绑定，≠ depositReady）。KeyVault InitializeOnly 仍阻断 — 请用独立实验账户/实验密钥完成存入（勿上传真实钱包 V3）。DeviceApproval≠KeyVault≠交易授权。',
            'ok',
          );
        } catch (e) {
          markStep('deposit-enroll', 'blocked', e.code || e.message);
          const skewHint = /clock skew|RELAY_CLOCK/i.test(String(e.code || e.message || ''))
            ? '（手机与 Windows 时钟偏差过大；已改为同步 relay 时间后重试）'
            : '';
          paint(
            'status',
            `浏览器 Deposit 设备配对/绑定失败：${e.code || e.message}${skewHint}。仍可重试存入按钮。`,
            'bad',
          );
        }
        show({
          autoBind: bindOut,
          autoVault: vaultOut,
          depositDevice,
          g3: summary,
          handoff,
          next: 'ACCOUNT_V3_DEPOSIT_REQUIRED',
          PRODUCTION_E2E_SUCCESS: false,
        });
        return { handoff, summary, vault: vaultOut, depositDevice };
      }

      markStep('account-vault', vaultOut?.ok ? 'ok' : 'blocked', vaultOut?.code || 'done');
      paint(
        'status',
        vaultOut?.ok
          ? 'P01 绑定 + P02 账户 KeyVault InitializeOnly 已完成。可再点主按钮继续 DeviceApproval / Active #3。'
          : `账户 KeyVault 未完成：${vaultOut?.code || 'unknown'}`,
        vaultOut?.ok ? 'ok' : 'bad',
      );
      paintG3(
        summary,
        vaultOut?.ok
          ? '自动 InitializeOnly 完成（仍须后续 DeviceApproval / 完整性探针；生产门禁 false）。'
          : '自动 InitializeOnly 未完成。',
      );
      show({
        autoBind: bindOut,
        autoVault: vaultOut,
        g3: summary,
        handoff,
        PRODUCTION_E2E_SUCCESS: false,
      });
      return { handoff, summary, vault: vaultOut };
    }

    if (bindingBlocked) {
      paint(
        'status',
        `P01：账户 ${result.address} 需设备绑定。主流程将自动发起/提交（仍须配对设备 DeviceApproval，不跳过）。`,
        'muted',
      );
      journal.note('DEVICE_BINDING_REQUIRED');
      let handoff = result.deviceApproval?.handoff || result.deviceApproval || {};
      paintG3(
        summarizeDeviceBindingStatus(handoff, {
          address: result.address,
          readyForDeviceApproval: result.deviceApproval?.readyForDeviceApproval === true,
          r52Enabled: result.deviceApproval?.r52Enabled !== false,
        }),
        '自动绑定中：发起 → 等待持有人批准 → 提交（无需再点 G3 按钮）。',
      );
      let g5out = null;
      try {
        g5out = await runG5TrustVerification({ quiet: true });
      } catch (e) {
        paint('g3-msg', `G5 自动核验失败：${e.code || e.message}`, 'bad');
      }
      let deviceId = ($('g3-device-id')?.value || '').trim().toLowerCase();
      if (!DEVICE_ID_RE.test(deviceId)) {
        const inv = Array.isArray(g5out?.server?.inventory) ? g5out.server.inventory : [];
        const pairedN =
          Number(g5out?.server?.registry?.pairedDeviceCount ?? handoff?.pairedDeviceCount ?? inv.length) || 0;
        const autoN = pickBindCandidateFromInventory(inv) ? 1 : 0;
        const stopZh = describeNoEligibleBindCandidateZh({
          pairedDeviceCount: pairedN,
          autoCandidateCount: autoN,
        });
        paint('status', stopZh, 'bad');
        paint(
          'g3-msg',
          pairedN > 0
            ? `无法自动发起（P02）：paired=${pairedN} · bound=0 · autoCandidateCount=${autoN} · 须持有人批准建立信任；≠ 自动换绑。`
            : '无法自动发起：服务端尚无已配对设备。',
          'bad',
        );
      } else {
        const bindStatus = (ev) => {
          if (myFlow !== flowGen) return;
          renderEvidence(ev);
          if (ev.started) journal.note('HOLDER_APPROVAL_WAIT');
          paint('status', ev.message || '', ev.state === 'ok' ? 'ok' : 'muted');
          paint('g3-msg', ev.message || '', 'muted');
          if (ev.phase) markStep(ev.phase, ev.state || 'ok', ev.message);
        };
        try {
          markStep('device-bind', 'start', `自动绑定 deviceId=${deviceId.slice(0, 8)}…`);
          // AUTO_REPLACE_CANDIDATE=false: DEVICE_NOT_PAIRED → discard only; no silent inventory retry.
          const bindOut = await runAutoDeviceBindFlow({
            fetchApi,
            token: lastOwnerSession.token,
            deviceId,
            waitMs: 120_000,
            onStatus: bindStatus,
          });
          setPending(null);
          if ($('g3-commit-bind')) $('g3-commit-bind').disabled = true;
          journal.note('END');
          markStep('device-bind', 'ok', 'BOUND');
          await continueAccountVaultAfterBind(bindOut);
        } catch (e) {
          const fail = describeAutoBindFailure(e);
          if (e.serverRequestStillValid && e.started) setPending(e.started);
          renderEvidence({state:fail.code});
          journal.note(fail.code);
          if (fail.code === 'DEVICE_NOT_PAIRED') {
            clearCandidateDeviceId();
            const input = $('g3-device-id');
            if (input && DEVICE_ID_RE.test(deviceId) && input.value.trim().toLowerCase() === deviceId) {
              input.value = '';
            }
            refreshLocalPairingUi();
          }
          markStep('device-bind', 'blocked', fail.code);
          paint('status', fail.userMessage, 'bad');
          paint('g3-msg', `自动发起/提交失败：${fail.code}（阶段=${fail.stage}）`, 'bad');
          show({
            autoBindError: {
              code: fail.code,
              stage: fail.stage,
              evidence: evidence.snapshot(),
              lifecycle: journal.snapshot(),
            },
            PRODUCTION_E2E_SUCCESS: false,
          });
        }
      }
    } else if (
      result.deviceApproval?.next === 'ACCOUNT_V3_DEPOSIT_REQUIRED'
      || result.deviceApproval?.blockedReason === 'ACCOUNT_V3_DEPOSIT_REQUIRED'
      || result.deviceApproval?.handoff?.turn === 'ACCOUNT_KEYVAULT_REQUIRED'
      || result.path === 'OWNER_SESSION_VERIFIED_AWAIT_DEVICE_APPROVAL'
      || result.path === 'OWNER_SESSION_VERIFIED_DEVICE_APPROVAL_REQUESTED'
    ) {
      // Bound session: still auto-attempt P02 when vault missing / deposit ready.
      const handoff = result.deviceApproval?.handoff || {};
      journal.note(handoff.turn);
      const needsVault = handoff.vaultConfigured !== true
        || result.deviceApproval?.next === 'ACCOUNT_V3_DEPOSIT_REQUIRED'
        || handoff.turn === 'ACCOUNT_KEYVAULT_REQUIRED';
      if (needsVault && lastOwnerSession?.token) {
        try {
          await continueAccountVaultAfterBind(null);
        } catch (e) {
          markStep('account-vault', 'blocked', e.code || e.message);
          paint('status', `账户 KeyVault 自动流程失败：${e.code || e.message}`, 'bad');
          show({
            autoVaultError: { code: e.code || null, message: e.message },
            PRODUCTION_E2E_SUCCESS: false,
          });
        }
      } else {
        paint(
          'status',
          result.path === 'OWNER_SESSION_VERIFIED_DEVICE_APPROVAL_REQUESTED'
            || result.deviceApproval?.deviceRequestId
            ? 'Owner 会话已验证；DeviceApproval 已发起 — 请在配对设备批准。尚未进入 Active #3。'
            : 'Owner 会话已验证（地址读取 ≠ 身份）。等待 Windows Unified / DeviceApproval；尚未自动进入 Active #3。',
          'ok',
        );
      }
    } else if (result.path === 'ACTIVE3_ALREADY') {
      paint(
        'status',
        result.autoTradeArmed
          ? '完整流程完成：Active #3 已在链上，Signer S 自动交易已就绪（Windows 广播门禁仍生效）。'
          : 'Active #3 已在链上；Signer S 未 armed，请检查 Windows 配置。',
        'ok',
      );
    } else {
      paint(
        'status',
        result.chain?.active3
          ? '完整流程完成：签名已回传且链上可见 Active #3。'
          : '签名已回传。默认未广播；需 Windows 开启广播臂后 Active #3 才会上链。',
        'ok',
      );
    }
    show({ ...result, PRODUCTION_E2E_SUCCESS: false });
  } catch (e) {
    if (myFlow !== flowGen) return;
    journal.note(e.code);
    const c = classifyProviderError(e);
    const failKey = ['network', 'bind'].includes(e.failedPhase) ? 'walletMatch'
      : e.failedPhase === 'owner-session' ? 'ownerSession'
      : e.failedPhase === 'device-approval' ? 'deviceApprovalHandoff'
      : e.failedPhase === 'prepare' ? 'prepared'
      : e.failedPhase === 'sign' ? 'signed'
      : e.failedPhase === 'upload' ? 'uploaded'
      : e.code === 'TRONLINK_PROVIDER_NOT_FOUND' ? 'provider'
      : e.code === 'WALLET_A_MISMATCH' ? 'walletMatch'
        : e.code === 'USER_REJECTED' ? 'connected'
          : e.code === 'RATE_LIMITED' ? 'connected'
            : e.code === 'REQUEST_TIMEOUT' || e.code === 'TRONLINK_NOT_READY' ? 'connected'
              : e.body?.code === 'PREPARE_REFUSED' ? 'prepared'
                : e.txid ? 'signed'
                  : null;
    setProgress(e.steps || {}, failKey);
    if (failKey) markStep(failKey, e.code === 'REQUEST_TIMEOUT' ? 'timeout' : 'fail', c.message);
    let msg = `${c.code}: ${c.message}`;
    if (e.code === 'WALLET_A_MISMATCH' || e.stop) {
      msg = `STOP · ${msg}`;
    }
    if (e.code === 'RATE_LIMITED') {
      msg += '（请稍候再点，勿重复授权）';
    }
    paint('status', msg, 'bad');
    show({ error: c, failedPhase: e.failedPhase || 'connect', steps: e.steps || {}, stop: Boolean(e.stop || e.code === 'WALLET_A_MISMATCH'), body: e.body || null, probes: e.probes || probeFlags() });
  } finally {
    if (myFlow === flowGen) {
      if (journal.snapshot().at(-1)?.code === 'START') journal.note('END');
      busy = false;
      $('btn-run').disabled = false;
    }
  }
}

$('btn-run').onclick = () => { void runFullFlow(); };
$('r548-run-diagnostics')?.addEventListener('click', () => {
  window.__r548UiGen += 1;
});

$('g5-device-pick')?.addEventListener('change', () => {
  const id = ($('g5-device-pick')?.value || '').trim().toLowerCase();
  if (DEVICE_ID_RE.test(id) && $('g3-device-id')) {
    $('g3-device-id').value = id;
    // R558: persist candidate for this browser session (identifier only — not approval).
    rememberCandidateDeviceId(id);
    paint('g3-msg', `已填入并记住候选 deviceId（标识 ≠ 批准权）。请先 G5 预检，再发起绑定。`, 'muted');
  }
});

exclusive('g3-use-lab-host', async () => {
  if (!lastOwnerSession?.token) {
    paint('g3-msg', '请先完成 Owner 登录，再选择本机 lab host 设备。', 'bad');
    return;
  }
  try {
    const host = await fetchLabHostDevice({ fetchApi, token: lastOwnerSession.token });
    if (!host?.available || !DEVICE_ID_RE.test(host.deviceId || '')) {
      paint('g3-msg', `本机没有可用的 lab host 设备（${host?.reason || 'UNKNOWN'}）。请先运行 npm run r558:lab-host -- enroll。`, 'bad');
      return;
    }
    if (!host.pairedOnRelay) {
      paint('g3-msg', `lab host 设备 ${host.deviceIdPreview} 未在中继配对，无法发起绑定。`, 'bad');
      return;
    }
    $('g3-device-id').value = host.deviceId;
    rememberCandidateDeviceId(host.deviceId);
    paint(
      'g3-msg',
      host.boundToThisOwner
        ? `已填入本机 lab host 设备 ${host.deviceIdPreview}；它已绑定本账户，无需再次绑定。`
        : `已填入本机 lab host 设备 ${host.deviceIdPreview}。点「发起设备绑定批准」后，本机 lab host 会以该设备身份签署批准。`,
      host.boundToThisOwner ? 'ok' : 'muted',
    );
  } catch (e) {
    paint('g3-msg', `获取本机 lab host 设备失败：${e.code || e.message}`, 'bad');
  }
});

exclusive('g5-run-trust', async () => {
  try {
    await runG5TrustVerification();
  } catch (e) {
    paint('g3-msg', `G5 核验失败：${e.code || e.message}`, 'bad');
  }
});

exclusive('g4-run-diag', async () => {
  if (!lastOwnerSession?.token) {
    paint('g3-msg', '请先完成 Owner 登录，再跑 G4 服务端诊断。', 'bad');
    paintG4Checks(buildDeviceStatusDiagnosis({ local: describeLocalPairing() }));
    return;
  }
  const deviceId = ($('g3-device-id')?.value || '').trim().toLowerCase();
  try {
    paint('g3-msg', '正在拉取 G4 诊断（只读；不发起绑定、不跳过批准）…', 'muted');
    const [server, handoff] = await Promise.all([
      fetchDeviceBindingDiagnostics({
        fetchApi,
        token: lastOwnerSession.token,
        deviceId: DEVICE_ID_RE.test(deviceId) ? deviceId : undefined,
      }),
      refreshHandoffStatus({ fetchApi, token: lastOwnerSession.token }).catch(() => null),
    ]);
    const diagnosis = buildDeviceStatusDiagnosis({
      local: describeLocalPairing(),
      handoff,
      server,
      candidateDeviceId: deviceId || null,
    });
    if (handoff) {
      paintG3(
        summarizeDeviceBindingStatus(handoff, { address: lastOwnerSession.address }),
        diagnosis.summaryZh,
        { skipG4: true },
      );
    } else {
      paint('g3-msg', diagnosis.summaryZh, diagnosis.boundDeviceCount > 0 ? 'ok' : 'bad');
    }
    paintG4Checks(diagnosis);
    fillDevicePicker(server.inventory || []);
    show({ g4: diagnosis, serverDiag: server, PRODUCTION_E2E_SUCCESS: false });
  } catch (e) {
    paint('g3-msg', `G4 诊断失败：${e.code || e.message}`, 'bad');
    paintG4Checks(buildDeviceStatusDiagnosis({ local: describeLocalPairing() }));
  }
});

exclusive('g3-vault-crypto-probe', async () => {
  const passwordEl = $('g3-vault-password');
  const password = typeof passwordEl?.value === 'string' ? passwordEl.value : '';
  if (passwordEl) passwordEl.value = '';
  if (!lastOwnerSession?.token) {
    paint('g3-vault-crypto-status', '请先完成 Owner 登录，再运行解锁/验签探针。', 'bad');
    return;
  }
  if (!password) {
    paint('g3-vault-crypto-status', '请由持有人输入 V3 Keystore 密码后再运行探针。', 'bad');
    return;
  }
  paint('g3-vault-crypto-status', '正在解锁并验签（探针结束后立即锁定）…', 'muted');
  try {
    const out = await fetchApi('/api/account-vault/integrity/verify', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${lastOwnerSession.token}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ password }),
    });
    const ok = out?.cryptographicVerified === true;
    paint(
      'g3-vault-crypto-status',
      ok
        ? '本次解锁/验签探针已通过。正式密码学验收仍为 false。PRODUCTION_E2E_SUCCESS=false。'
        : `探针未通过：${out?.code || out?.reason || 'CRYPTO_PROBE_FAILED'}。正式旗标仍为 false。`,
      ok ? 'ok' : 'bad',
    );
  } catch (e) {
    const code = e.code || e.message || 'CRYPTO_PROBE_FAILED';
    paint('g3-vault-crypto-status', `探针未通过：${code}。正式旗标仍为 false。`, 'bad');
    if (code === 'NOT_CONFIGURED') {
      showAccountDepositPanel(true);
      paint('g3-msg', '本账户金库尚未配置。解锁/验签探针不能代替 V3 存入和 InitializeOnly。', 'bad');
    }
  }
});

exclusive('g3-refresh', async () => {
  if (!lastOwnerSession?.token) {
    paint('g3-msg', '请先完成「连接并授权」以取得 Owner 会话，再刷新绑定状态。', 'bad');
    return;
  }
  try {
    paint('g3-msg', '正在查询 handoff-status…', 'muted');
    const handoff = await refreshHandoffStatus({ fetchApi, token: lastOwnerSession.token });
    journal.note(handoff.turn);
    const summary = summarizeDeviceBindingStatus(handoff, {
      address: lastOwnerSession.address,
      r52Enabled: true,
    });
    paintG3(summary, summary.bindingRequired
      ? '仍为 DEVICE_BINDING_REQUIRED：请发起设备绑定批准。'
      : formatVaultStatusZh(summary).vaultOk
        ? '设备已绑定且本账户 KeyVault 已配置。可重新跑完整流程。'
        : '设备已绑定；本账户 KeyVault 未就绪 — 请完成下方 V3 Deposit。');
    show({ g3: summary, handoff, PRODUCTION_E2E_SUCCESS: false });
  } catch (e) {
    paint('g3-msg', `刷新失败：${e.code || e.message}`, 'bad');
  }
});

exclusive('g3-v3-deposit', async () => {
  if (!lastOwnerSession?.token) {
    paint('g3-msg', '请先完成「连接并授权」以取得 Owner 会话。', 'bad');
    return;
  }
  const consent = $('g3-v3-consent')?.checked === true;
  const passwordEl = $('g3-v3-password');
  const fileEl = $('g3-v3-file');
  const file = fileEl?.files?.[0];
  if (!file) {
    paint('g3-msg', '请选择本账户官方导出的 V3 Keystore 文件。', 'bad');
    return;
  }
  let keystoreText = '';
  let password = passwordEl?.value || '';
  try {
    keystoreText = await file.text();
    paint('status', 'P02：绑定浏览器 Deposit 设备 → ECDH 存入 → InitializeOnly…', 'muted');
    paint('g3-msg', '正在存入本账户 V3…', 'muted');
    markStep('account-deposit', 'start', 'V3 ECDH Deposit');
    const initDeviceId = ($('g3-device-id')?.value || '').trim().toLowerCase();
    const out = await runAccountV3DepositFlow({
      fetchApi,
      token: lastOwnerSession.token,
      workflowOrigin: location.origin,
      keystoreText,
      password,
      expectedOwnerBase58: lastOwnerSession.address,
      consent,
      initDeviceId: DEVICE_ID_RE.test(initDeviceId) ? initDeviceId : null,
      onStatus: (ev) => {
        paint('status', ev.message || '', ev.state === 'ok' ? 'ok' : ev.state === 'blocked' ? 'bad' : 'muted');
        paint('g3-msg', ev.message || '', 'muted');
        if (ev.phase) markStep(ev.phase, ev.state || 'ok', ev.message);
      },
    });
    const handoff = await refreshHandoffStatus({ fetchApi, token: lastOwnerSession.token });
    const summary = summarizeDeviceBindingStatus(handoff, {
      address: lastOwnerSession.address,
      r52Enabled: true,
    });
    try {
      await runG5TrustVerification({ quiet: true });
    } catch { /* non-fatal */ }
    markStep('account-deposit', out.ok ? 'ok' : 'blocked', out.code || 'done');
    paintG3(
      summary,
      out.ok
        ? '本账户 V3 已存入且 InitializeOnly 已提交。可再点主按钮继续后续流程。'
        : `存入已尝试；InitializeOnly：${out.code || '未完成'}`,
    );
    paint(
      'status',
      out.ok
        ? 'P02 完成（报告）：本账户 KeyVault InitializeOnly 已提交。生产门禁仍 false。'
        : `P02 未完成：${out.code || 'unknown'}`,
      out.ok ? 'ok' : 'bad',
    );
    show({ autoDeposit: out, g3: summary, handoff, PRODUCTION_E2E_SUCCESS: false });
  } catch (e) {
    markStep('account-deposit', 'blocked', e.code || e.message);
    paint('status', `本账户 V3 存入失败：${e.code || e.message}`, 'bad');
    paint('g3-msg', `Deposit 失败：${e.code || e.message}`, 'bad');
    showAccountDepositPanel(true);
    show({
      autoDepositError: { code: e.code || null, message: e.message, deviceId: e.deviceId || null },
      PRODUCTION_E2E_SUCCESS: false,
    });
  } finally {
    if (passwordEl) passwordEl.value = '';
    password = '';
    keystoreText = '';
    if (fileEl) fileEl.value = '';
    if ($('g3-v3-consent')) $('g3-v3-consent').checked = false;
  }
});

async function warnIfApproverOffline(deviceId) {
  try {
    const server = await fetchDeviceBindingDiagnostics({ fetchApi, token: lastOwnerSession.token, deviceId });
    const row = (server?.inventory || []).find((r) => r.deviceId === deviceId);
    const freshness = describeDeviceFreshness(row);
    if (!freshness.stale) return;
    paint(
      'g3-msg',
      `注意：设备 ${deviceId.slice(0, 8)}…${deviceId.slice(-6)} ${freshness.labelZh}。若该设备不在线，没人领取这条批准请求，到期会超时。`
        + '如要用本机批准，请点「一键使用本机 lab host 设备」后重新发起。',
      'bad',
    );
  } catch {
    // Display-only hint; the binding request itself already succeeded.
  }
}

exclusive('g3-start-bind', async () => {
  if (pendingValid(pendingBinding)) return journal.note('HOLDER_APPROVAL_WAIT');
  if (!lastOwnerSession?.token) {
    paint('g3-msg', '缺少 Owner 会话。请先跑完整流程到 Owner 验证。', 'bad');
    return;
  }
  const deviceId = ($('g3-device-id')?.value || '').trim().toLowerCase();
  if (!DEVICE_ID_RE.test(deviceId)) {
    paint('g3-msg', '请输入有效的 64 位 hex deviceId（已配对设备）。', 'bad');
    return;
  }
  rememberCandidateDeviceId(deviceId);
  try {
    paint('g3-msg', '正在创建绑定请求（等待配对设备持有人批准）…', 'muted');
    journal.note('START');
    const started = await startDeviceBinding({
      fetchApi,
      token: lastOwnerSession.token,
      deviceId,
    });
    renderEvidence({started});
    setPending({
      bindingId: started.bindingId,
      deviceRequestId: started.deviceRequestId,
      deviceId: started.deviceId,
      ownerAddress: started.ownerAddress,
      expiresAt: started.expiresAt,
      planHash: started.planHash,
    });
    paintG3(
      summarizeDeviceBindingStatus(
        { turn: 'DEVICE_BINDING_REQUIRED', boundDeviceCount: 0, deviceBindingStatus: 'DEVICE_BINDING_REQUIRED' },
        { address: started.ownerAddress || lastOwnerSession.address },
      ),
      `已发起绑定。请在配对设备上批准 purpose=DEVICE_OWNER_BINDING（完整地址 ${started.ownerAddress}），然后点「提交绑定」。`,
    );
    show({ lifecycle: journal.snapshot(), PRODUCTION_E2E_SUCCESS: false });
    if (!started.labHostApproval?.ok) void warnIfApproverOffline(deviceId);
  } catch (e) {
    journal.note(e.code);
    paint('g3-msg', `发起绑定失败：${e.code || e.message}`, 'bad');
    show({ g3Error: { code: e.code, message: e.message, body: e.body || null } });
  }
});

exclusive('g3-commit-bind', async () => {
  if (!lastOwnerSession?.token || !pendingValid(pendingBinding) || !pendingBinding?.bindingId) {
    paint('g3-msg', '没有进行中的绑定。请先「发起设备绑定批准」。', 'bad');
    return;
  }
  try {
    paint('g3-msg', '正在提交绑定（校验配对设备批准，不会伪造批准）…', 'muted');
    const committed = await commitDeviceBinding({
      fetchApi,
      token: lastOwnerSession.token,
      bindingId: pendingBinding.bindingId,
      deviceRequestId: pendingBinding.deviceRequestId,
    });
    setPending(null);
    journal.note('END');
    const handoff = await refreshHandoffStatus({ fetchApi, token: lastOwnerSession.token }).catch(() => null);
    const summary = summarizeDeviceBindingStatus(handoff || {
      turn: 'BOUND',
      boundDeviceCount: 1,
      deviceBindingStatus: 'BOUND',
    }, { address: committed.ownerAddress || lastOwnerSession.address });
    paintG3(summary, '设备绑定已提交。请再点「连接并授权」复测 handoff；P02/P03（KeyVault）仍可能未过。');
    paint('status', '设备绑定完成。尚未进入 Active #3；请重新跑完整流程探测下一步。', 'ok');
    renderEvidence({committed});
    show({ g3Committed: committed, handoff, PRODUCTION_E2E_SUCCESS: false });
  } catch (e) {
    paint(
      'g3-msg',
      e.code === 'DEVICE_APPROVAL_REQUIRED'
        ? '配对设备尚未批准该绑定。请先在设备侧批准，再提交。'
        : `提交绑定失败：${e.code || e.message}`,
      'bad',
    );
    if (['DEVICE_APPROVAL_REVOKED','DEVICE_APPROVAL_REJECTED','DEVICE_APPROVAL_TIMEOUT','DEVICE_BINDING_EXPIRED'].includes(e.code)) setPending(null);
    journal.note(e.code === 'DEVICE_APPROVAL_REQUIRED' ? 'HOLDER_APPROVAL_WAIT' : e.code);
    renderEvidence({state:e.code});
    show({ g3CommitError: { code: e.code, message: e.message, body: e.body || null } });
  }
});

exclusive('g3-unbind', async () => {
  if (!lastOwnerSession?.token) {
    paint('g3-msg', '缺少 Owner 会话。', 'bad');
    return;
  }
  const deviceId = ($('g3-device-id')?.value || '').trim().toLowerCase();
  if (!DEVICE_ID_RE.test(deviceId)) {
    paint('g3-msg', '解绑需要填写该账户已绑定的 deviceId。', 'bad');
    return;
  }
  const confirmed = window.confirm(
    '确认解绑？将立即阻止该设备再为当前账户批准计划；不撤销链上 Active #3；需近期重新登录的 Owner 会话。',
  );
  if (!confirmed) {
    paint('g3-msg', '已取消解绑。', 'muted');
    return;
  }
  try {
    const opts = await startDeviceUnbind({ fetchApi, token: lastOwnerSession.token, deviceId });
    const done = await commitDeviceUnbind({
      fetchApi,
      token: lastOwnerSession.token,
      unbindId: opts.unbindId,
      deviceId: opts.confirmWith.deviceId,
      ownerAddress: opts.confirmWith.ownerAddress,
      confirm: true,
    });
    setPending(null);
    journal.note('END');
    paint('g3-msg', '已解绑本账户与该设备。重新绑定仍需设备持有人批准。', 'ok');
    show({ g3Unbound: done, effects: opts.effects, PRODUCTION_E2E_SUCCESS: false });
  } catch (e) {
    paint('g3-msg', `解绑失败：${e.code || e.message}`, 'bad');
  }
});

// R558 lab-only hook for Playwright / bind-auto UI (explicit DeviceApproval still required on server).
if (new URLSearchParams(location.search).get('labBind') === '1') {
  window.__r558LabBind = {
    applyOwnerSession({ token, address, expiresAt }) {
      if (typeof token !== 'string' || !token) throw new Error('token required');
      lastOwnerSession = {
        token,
        address: address || null,
        expiresAt: expiresAt || Date.now() + 3_600_000,
      };
      paintG3(
        summarizeDeviceBindingStatus(
          { turn: 'DEVICE_BINDING_REQUIRED', boundDeviceCount: 0, deviceBindingStatus: 'DEVICE_BINDING_REQUIRED' },
          { address: lastOwnerSession.address },
        ),
        'labBind：Owner 会话已注入；请发起绑定（仍须 lab host / 设备持有人批准）。',
      );
      return { ok: true, PRODUCTION_E2E_SUCCESS: false };
    },
    async refreshInventory() {
      return runG5TrustVerification({ quiet: true });
    },
    async clickStartBind() {
      $('g3-start-bind')?.click();
    },
    async clickCommitBind() {
      $('g3-commit-bind')?.click();
    },
    getPendingBinding() {
      return pendingBinding;
    },
  };
}

boot().catch((e) => {
  paint('status', `控制器启动失败: ${e.message || e}（壳层仍为 READY，可重试刷新）`, 'bad');
  show({ bootError: String(e?.message || e) });
});
