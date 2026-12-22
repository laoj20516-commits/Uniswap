// WalletConnect Diagnostic Increment v1.0 (read-only).
// Classifies connection failures and builds a redacted, reviewable JSON report.
// It never touches connect logic, approvals, Owner/DeviceApproval, or broadcast.
// Anything that was not actually observed stays 'UNKNOWN' — never 'PASS'.

import { NETWORK_REGISTRY } from './network-identity.mjs';

export const DIAGNOSTIC_VERSION = 'WC-DIAG-1.0';

const MAX_TEXT = 160;
const MAX_EVENTS = 40;

export function sanitizeDiagnosticText(value) {
  return String(value ?? '')
    .replace(/wc:[^\s"']+/gi, '[wc-uri-redacted]')
    .replace(/0x[0-9a-f]{40,}/gi, '[hex-redacted]')
    .replace(/\b[0-9a-f]{32,}\b/gi, '[hex-redacted]')
    .replace(/\bT[1-9A-HJ-NP-Za-km-z]{33}\b/g, '[address-redacted]')
    .replace(/\b[A-Za-z0-9_-]{40,}\b/g, '[token-redacted]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_TEXT);
}

const errorCandidates = error => [error, error?.cause, error?.error].filter(item => item != null);
const codeOf = error => {
  for (const item of errorCandidates(error)) {
    const code = Number(item?.code);
    if (Number.isFinite(code)) return code;
  }
  return null;
};
const messageOf = error => errorCandidates(error).map(item => String(item?.message ?? item ?? '')).join(' | ');

const WALLET_SCOPE_CODES = [5100, 5101, 5102, 5103, 5104];
const USER_REJECTED_CODES = [4001, 5000, 5001];

/**
 * Categories (D01–D10). `basis` states how it was derived so a heuristic is never
 * presented as an observation.
 */
const CATEGORIES = {
  CONFIG_UNAVAILABLE: {d: 'D01', text: '无法读取 WalletConnect 配置（服务端接口不可用或超时）。'},
  SDK_LOAD_FAILED: {d: 'D01', text: 'WalletConnect SDK 脚本加载失败。'},
  ADAPTER_INIT_FAILED: {d: 'D01', text: 'AppKit / WalletConnect 适配器初始化失败。'},
  SCOPE_REJECTED: {d: 'D05', text: '钱包拒绝了 Mainnet 网络或请求权限，未建立有效会话。'},
  USER_REJECTED: {d: 'D06', text: '钱包返回了拒绝（用户拒绝或未批准），未建立会话。'},
  MODAL_CLOSED_OR_CANCELLED: {d: 'D03', text: 'AppKit 弹窗被关闭或连接被取消，未建立会话。'},
  RELAY_TIMEOUT: {d: 'D02', text: '等待中继或钱包响应超时，未建立会话。'},
  RELAY_UNAVAILABLE: {d: 'D02', text: '无法连接 WalletConnect 中继（网络或 WebSocket 错误）。'},
  MISSING_ACCOUNT: {d: 'D08', text: '连接流程返回，但没有可用的账户，会话不完整。'},
  SESSION_INCOMPLETE: {d: 'D07', text: '连接流程返回，但会话与账户不一致或未连接，不视为有效会话。'},
  UNKNOWN: {d: 'D10', text: 'AppKit 预览未完成，未收到可验证的会话（原因未能分类）。'},
};

export function classifyWalletConnectFailure(error, context = {}) {
  const stage = context.stage ?? 'connect';
  const code = codeOf(error);
  const message = messageOf(error);
  const pick = (category, basis) => ({category, basis, code, ...CATEGORIES[category]});

  if (stage === 'config') return pick('CONFIG_UNAVAILABLE', 'STAGE_OBSERVED');
  if (stage === 'sdk_import') return pick('SDK_LOAD_FAILED', 'STAGE_OBSERVED');
  if (stage === 'adapter_init') return pick('ADAPTER_INIT_FAILED', 'STAGE_OBSERVED');

  if (code != null && WALLET_SCOPE_CODES.includes(code)) return pick('SCOPE_REJECTED', 'ERROR_CODE');
  if (/some of the required chains are not supported|unsupported chains?/i.test(message)) {
    return pick('SCOPE_REJECTED', 'ERROR_MESSAGE_HEURISTIC');
  }
  if (code != null && USER_REJECTED_CODES.includes(code)) return pick('USER_REJECTED', 'ERROR_CODE');
  if (/user (rejected|denied|declined)|rejected by (the )?user|request rejected/i.test(message)) {
    return pick('USER_REJECTED', 'ERROR_MESSAGE_HEURISTIC');
  }
  if (/missing account/i.test(message)) return pick('MISSING_ACCOUNT', 'ERROR_MESSAGE_HEURISTIC');
  if (/session (is )?(incomplete|mismatch)/i.test(message)) return pick('SESSION_INCOMPLETE', 'ERROR_MESSAGE_HEURISTIC');
  if (error?.name === 'AbortError' || /modal (was )?closed|user closed|closed modal|cancel(l)?ed|connection (request )?reset|aborted/i.test(message)) {
    return pick('MODAL_CLOSED_OR_CANCELLED', 'ERROR_MESSAGE_HEURISTIC');
  }
  if (/time(d)? ?out|expired/i.test(message)) return pick('RELAY_TIMEOUT', 'ERROR_MESSAGE_HEURISTIC');
  if (/websocket|relay|failed to fetch|networkerror|network error|socket|connection (closed|failed|lost)/i.test(message)) {
    return pick('RELAY_UNAVAILABLE', 'ERROR_MESSAGE_HEURISTIC');
  }
  return pick('UNKNOWN', 'UNCLASSIFIED');
}

/** Records stage events with offsets only (no payloads), capped in size. */
export function createDiagnosticRecorder(now = () => Date.now()) {
  const start = now();
  const events = [];
  return {
    mark(name, extra) {
      if (events.length >= MAX_EVENTS) return;
      const entry = {t: now() - start, name: sanitizeDiagnosticText(name)};
      if (extra !== undefined) entry.detail = sanitizeDiagnosticText(extra);
      events.push(entry);
    },
    events: () => events.slice(),
    startedAt: start,
    elapsed: () => now() - start,
  };
}

const tri = value => (value === true ? 'OBSERVED' : value === false ? 'NOT_OBSERVED' : 'UNKNOWN');

function relayHost(relayUrl) {
  try { return new URL(relayUrl).host; } catch { return 'UNKNOWN'; }
}

function coarseClient(userAgent) {
  const ua = String(userAgent ?? '');
  return {
    ios: /iPhone|iPad|iPod/.test(ua),
    safari: /Safari\//.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua),
    imTokenBrowser: /imToken/i.test(ua),
  };
}

/**
 * Builds the redacted JSON report (D12). Never includes: addresses, session ids,
 * topics, tokens, signatures, pairing URIs, project id, or raw error messages.
 */
export function buildWalletConnectDiagnosticReport({
  outcome = 'UNKNOWN',
  failure = null,
  entry = 'APPKIT',
  network = 'Mainnet',
  networkStatus = null,
  networkEvidence = [],
  config = null,
  stages = {},
  events = [],
  visibility = {},
  session = null,
  error = null,
  origin = null,
  generatedAt = new Date().toISOString(),
  client = '',
} = {}) {
  const projectId = typeof config?.projectId === 'string' ? config.projectId : '';
  const connected = outcome === 'CONNECTED';
  return {
    schema: DIAGNOSTIC_VERSION,
    increment: 'SyncNode R5.48 + V2.5 — WalletConnect Diagnostic Increment v1.0',
    generatedAt,
    readOnly: true,
    outcome,
    entry,
    network,
    origin: typeof origin === 'string' ? origin : null,
    failure: failure && {
      category: failure.category,
      d: failure.d,
      basis: failure.basis,
      code: failure.code ?? null,
      errorName: sanitizeDiagnosticText(error?.name ?? ''),
      errorTextRedacted: sanitizeDiagnosticText(messageOf(error)),
    },
    checks: {
      D01_appkitInit: stages.adapterCreated ? 'OBSERVED' : stages.sdkLoaded === false ? 'FAILED' : 'UNKNOWN',
      D02_relay: {
        host: relayHost(config?.relayUrl),
        handshake: stages.uriReceived ? 'PAIRING_URI_OBSERVED' : 'UNKNOWN',
        elapsedMs: Number.isFinite(stages.elapsedMs) ? stages.elapsedMs : null,
      },
      D03_modal: failure?.category === 'MODAL_CLOSED_OR_CANCELLED' ? 'CLOSED_OR_CANCELLED_HEURISTIC' : 'UNKNOWN',
      D04_appSwitch: tri(visibility.hiddenObserved),
      D05_networkDeclared: {
        requestedCaip2: Object.hasOwn(NETWORK_REGISTRY, network) ? NETWORK_REGISTRY[network].caip2 : 'UNKNOWN',
        sessionApprovedChain: session?.approvalChain ?? 'UNKNOWN',
        scopeRejected: failure?.category === 'SCOPE_REJECTED' ? true : 'UNKNOWN',
      },
      D06_approval: connected ? 'SESSION_APPROVED' : failure?.category === 'USER_REJECTED' ? 'REJECTED' : 'UNKNOWN',
      D07_session: connected ? 'CONNECTED' : session?.status ?? 'UNKNOWN',
      D08_account: connected || session?.hasAddress === true ? 'PRESENT' : session?.hasAddress === false ? 'MISSING' : 'UNKNOWN',
      D09_pageResume: {
        hiddenObserved: tri(visibility.hiddenObserved),
        visibleAfterHiddenObserved: tri(visibility.visibleAfterHiddenObserved),
      },
    },
    // N11: dynamic network verdict. Observed entries carry chain id / network name only (no addresses).
    networkIntegration: {
      schema: 'DYN-NET-1.0',
      requested: networkStatus?.requested ?? (Object.hasOwn(NETWORK_REGISTRY, network) ? network : null),
      status: networkStatus?.status ?? 'UNKNOWN',
      observed: Array.isArray(networkStatus?.observed)
        ? networkStatus.observed.map(item => ({
          chainId: sanitizeDiagnosticText(item?.chainId ?? ''),
          network: item?.network ? sanitizeDiagnosticText(item.network) : null,
        }))
        : [],
      // Approved / Selected / Active / Node are reported separately (never merged into one "network").
      approved: Array.isArray(networkStatus?.approved)
        ? networkStatus.approved.map(item => ({
          chainId: sanitizeDiagnosticText(item?.chainId ?? ''),
          network: item?.network ? sanitizeDiagnosticText(item.network) : null,
        }))
        : [],
      selected: networkStatus?.selected?.chainId
        ? {chainId: sanitizeDiagnosticText(networkStatus.selected.chainId), network: sanitizeDiagnosticText(networkStatus.selected.network ?? '')}
        : null,
      active: networkStatus?.active?.chainId
        ? {chainId: sanitizeDiagnosticText(networkStatus.active.chainId), network: networkStatus.active.network ? sanitizeDiagnosticText(networkStatus.active.network) : null}
        : null,
      policy: networkStatus?.policy ? sanitizeDiagnosticText(networkStatus.policy) : null,
      node: networkStatus?.node ?? 'NOT_VERIFIED',
      reasons: Array.isArray(networkStatus?.reasons) ? networkStatus.reasons.map(sanitizeDiagnosticText) : [],
      allowed: Array.isArray(networkStatus?.allowed) ? networkStatus.allowed.map(sanitizeDiagnosticText) : [],
      // DN09: which evidence backs each conclusion. Chain ids / source names / reason codes only.
      evidence: Array.isArray(networkEvidence)
        ? networkEvidence.map(item => ({
          kind: sanitizeDiagnosticText(item?.kind ?? ''),
          source: sanitizeDiagnosticText(item?.source ?? ''),
          reason: item?.reason ? sanitizeDiagnosticText(item.reason) : null,
          observedChains: Array.isArray(item?.observedChains) ? item.observedChains.map(sanitizeDiagnosticText) : [],
        }))
        : [],
      adapterExposesSessionChain: false,
      ownerWorkflowGranted: false,
    },
    config: {
      enabled: config?.enabled === true,
      projectIdFormat: /^[a-f0-9]{32}$/i.test(projectId) ? 'VALID_FORMAT' : 'INVALID_OR_MISSING',
      remoteVerified: 'UNKNOWN',
      sdkReady: config?.sdk?.ready === true ? true : 'UNKNOWN',
    },
    instance: {
      id: config?.instance
        ? {pid: Number(config.instance.pid) || null, startedAt: sanitizeDiagnosticText(config.instance.startedAt ?? '')}
        : 'UNKNOWN',
    },
    client: coarseClient(client),
    events: events.slice(0, MAX_EVENTS),
    gates: {
      DEVICE_TRUST_VERIFIED: false,
      DEVICE_APPROVAL_ISSUED: false,
      REAL_WALLET_V3_IMPORT_ALLOWED: false,
      BROADCAST_ENABLED: false,
      PRODUCTION_E2E_SUCCESS: false,
    },
    note: 'Diagnostic only. Mainnet = public account read-only. UNKNOWN means not observed, not PASS.',
  };
}
