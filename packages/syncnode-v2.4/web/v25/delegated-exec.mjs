const NILE_USDT_HEX41 = '41eca9bc828a3005b9a3b909f2cc5c2a54794de05f';

function setText(el, text) {
  if (el) el.textContent = text;
}

function renderPlan(plan, $) {
  const json = $('delegated-plan-json');
  const status = $('delegated-plan-status');
  if (json) json.textContent = JSON.stringify(plan || {}, null, 2);
  if (!plan) {
    setText(status, '尚未创建计划');
    return;
  }
  setText(status, plan.holderConfirmed
    ? `计划 ${plan.id} 已确认。下一步：持有人在 TronLink 签署 TRC20 approve。PRODUCTION_E2E_SUCCESS=false`
    : `计划 ${plan.id} 已创建，待持有人确认。未改 Owner #0。`);
  if (plan.spender && $('delegated-spender') && !$('delegated-spender').value) {
    $('delegated-spender').value = plan.spender;
  }
  if (plan.recipient && $('delegated-recipient') && !$('delegated-recipient').value) {
    $('delegated-recipient').value = plan.recipient;
  }
}

export async function refreshDelegatedStatus({ fetchApi, $ }) {
  const data = typeof fetchApi === 'function'
    ? await fetchApi('/v25/delegated/status')
    : await (await fetch('/api/v25/delegated/status', { cache: 'no-store' })).json();
  const list = $('delegated-phases');
  const status = $('delegated-status');
  const json = $('delegated-json');
  if (list?.replaceChildren) {
    list.replaceChildren();
    const makeItem = typeof globalThis.document?.createElement === 'function'
      ? () => globalThis.document.createElement('li')
      : () => ({ dataset: {}, textContent: '' });
    for (const p of data.phases || []) {
      const li = makeItem();
      li.dataset.state = p.state;
      li.textContent = `${p.id} ${p.title} · ${p.state} — ${p.detail}`;
      list.append(li);
    }
  }
  if (status) status.textContent = `当前 ${data.currentPhase} · PRODUCTION_E2E_SUCCESS=${data.PRODUCTION_E2E_SUCCESS}`;
  if (json) {
    json.textContent = JSON.stringify({
      currentPhase: data.currentPhase,
      unified: data.unified || null,
      latestPlan: data.latestPlan || null,
      ownerMigrationRequired: data.ownerMigrationRequired,
      HARD_LIMITS: data.HARD_LIMITS,
      PRODUCTION_E2E_SUCCESS: data.PRODUCTION_E2E_SUCCESS,
    }, null, 2);
  }
  if (data.latestPlan) renderPlan(data.latestPlan, $);
  return data;
}

export function readDelegatedPlanForm($, { owner, spender }) {
  const hours = Number($('delegated-hours')?.value || 24);
  const ttl = Number.isFinite(hours) && hours > 0 ? hours : 24;
  return {
    owner,
    spender,
    recipient: $('delegated-recipient')?.value?.trim(),
    approveAmountBaseUnits: $('delegated-approve-amount')?.value?.trim(),
    maxPerTransactionBaseUnits: $('delegated-per-tx')?.value?.trim(),
    maxTotalBaseUnits: $('delegated-total')?.value?.trim(),
    maxExecutions: Number($('delegated-count')?.value || 1),
    expiresAt: Date.now() + ttl * 3600 * 1000,
  };
}

export async function createDelegatedPlan({ fetchApi, $, owner, spender }) {
  if (!$('delegated-reviewed')?.checked) throw Error('请先勾选：已核对授权对象、额度与收款地址');
  const body = readDelegatedPlanForm($, { owner, spender });
  if (!body.owner) throw Error('请先完成 WalletConnect 登录');
  if (!body.spender) throw Error('独立签名器地址未配置');
  if (!body.recipient || !/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(body.recipient)) {
    throw Error('请填写收款白名单（TRON Base58 地址）。可填 Owner 自身做 Nile 测试');
  }
  const data = await fetchApi('/v25/delegated/plan', { method: 'POST', body });
  renderPlan(data.plan, $);
  try { sessionStorage.setItem('syncnode-delegated-plan-id', data.plan.id); } catch { /* ignore */ }
  return data.plan;
}

export async function confirmDelegatedPlan({ fetchApi, $, planId }) {
  const id = planId || sessionStorage.getItem('syncnode-delegated-plan-id');
  if (!id) throw Error('请先创建授权计划');
  if (!$('delegated-reviewed')?.checked) throw Error('请先勾选持有人确认');
  const data = await fetchApi(`/v25/delegated/plan/${encodeURIComponent(id)}/confirm`, { method: 'POST', body: {} });
  renderPlan(data.plan, $);
  return data.plan;
}

export { NILE_USDT_HEX41 };
