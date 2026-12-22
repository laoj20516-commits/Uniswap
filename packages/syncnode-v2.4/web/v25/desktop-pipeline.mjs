/**
 * Desktop pipeline panel — maps five steps onto existing V2.5 buttons.
 */

const STEP_BUTTON = {
  connect_phone_wallet: 'connect-wc',
  edit_plan_on_desktop: 'prepare',
  grant_desktop_signer: 'delegated-plan-create',
  desktop_independent_execute: 'execute',
  phone_offline: null,
};

export function renderDesktopPipeline(pipeline, $) {
  const list = $('desktop-steps');
  const status = $('desktop-pipeline-status');
  const json = $('desktop-pipeline-json');
  if (!list || !pipeline?.steps) return;
  list.replaceChildren();
  const makeItem = typeof globalThis.document?.createElement === 'function'
    ? () => globalThis.document.createElement('li')
    : () => ({ dataset: {}, textContent: '' });
  for (const s of pipeline.steps) {
    const li = makeItem();
    li.dataset.state = s.state;
    li.dataset.current = s.id === pipeline.currentStep ? '1' : '0';
    li.textContent = `${s.title} · ${s.state} — ${s.detail}`;
    list.append(li);
  }
  if (status) {
    status.textContent = `当前步骤 ${pipeline.currentStep} · PRODUCTION_E2E_SUCCESS=${pipeline.PRODUCTION_E2E_SUCCESS}`;
  }
  const sync = $('unified-session-status');
  if (sync) {
    const u = pipeline.unified;
    const reason = pipeline.gates?.sessionSyncReason;
    const detail = reason === 'LIVE_PAIR_NOT_OBSERVED' ? ' · 未观察到实时配对'
      : reason === 'PAIR_NOT_SYNCHRONIZED' ? ' · 当前配对未同步' : '';
    sync.textContent = u
      ? `会话同步 ${u.sessionSync ? 'SUCCESS' : 'WAITING'} · V2.4 ${u.v24Relay} · V2.5 ${u.v25Workflow} · ${u.walletAddress || '无地址'}${detail}`
      : '会话同步：尚未读取统一会话';
  }
  const permissionPanel = $('wc-approved-permissions');
  if (permissionPanel) {
    const scope = pipeline.walletConnect?.sessionApproval;
    const pair = pipeline.walletConnect;
    const expiry = scope?.expiresAt;
    if (expiry) permissionPanel.dataset.expiresAt = String(expiry);
    if (pair?.status === 'pairing') delete permissionPanel.dataset.expiresAt;
    const expired = Number(permissionPanel.dataset.expiresAt) > 0 && Number(permissionPanel.dataset.expiresAt) <= Date.now();
    permissionPanel.textContent = scope && !expired
      ? '钱包会话权限 · 已连接 · ' + scope.chain + ' · ' + scope.address + ' · 方法 ' + (scope.methods.join('、') || '无') +
        ' · 事件 ' + (scope.events.join('、') || '无') + ' · 到期 ' +
        new Date(scope.expiresAt).toLocaleString() + ' · 独立签名未验证'
      : expired ? '钱包会话权限 · 已过期' : '钱包会话权限 · 未检测到有效连接';
  }
  const identity = $('wc-owner-authentication');
  if (identity) {
    const owner = pipeline.gates?.walletSession ? '已验证' : '等待验证';
    const execution = pipeline.steps.find(step => step.id === 'desktop_independent_execute');
    identity.textContent = 'Owner 登录 · ' + owner + '。设备绑定由独立流程验证。桌面执行 · ' + (execution?.state || '等待状态');
  }
  if (json) json.textContent = JSON.stringify({
    currentStep: pipeline.currentStep,
    walletConnect: pipeline.walletConnect || null,
    unified: pipeline.unified || null,
    gates: pipeline.gates,
    modules: (pipeline.modules || []).map((m) => `${m.id}:${m.status}`),
    PRODUCTION_E2E_SUCCESS: pipeline.PRODUCTION_E2E_SUCCESS,
  }, null, 2);
}

export async function fetchDesktopPipeline({ fetchApi, workflowId } = {}) {
  const q = workflowId ? `?workflowId=${encodeURIComponent(workflowId)}` : '';
  if (typeof fetchApi === 'function') {
    return fetchApi(`/v25/desktop-pipeline${q}`);
  }
  const res = await fetch(`/api/v25/desktop-pipeline${q}`, { cache: 'no-store' });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Error(data.detail || data.error || `HTTP ${res.status}`);
  return data;
}

export function runCurrentDesktopStep(pipeline, click) {
  const id = pipeline?.currentStep;
  const current = pipeline?.steps?.find(item => item.id === id);
  if (id === 'grant_desktop_signer' && current) {
    if (current.nextAction !== 'delegated_plan') return { started: false, reason: 'REVIEW_GRANT_REQUIRED' };
  }
  const btnId = STEP_BUTTON[id];
  if (!btnId) return { started: false, reason: 'NO_BUTTON' };
  if (typeof click === 'function') {
    click(btnId);
    return { started: true, button: btnId };
  }
  const el = document.getElementById(btnId);
  if (!el) return { started: false, reason: 'BUTTON_MISSING' };
  el.click();
  return { started: true, button: btnId };
}
