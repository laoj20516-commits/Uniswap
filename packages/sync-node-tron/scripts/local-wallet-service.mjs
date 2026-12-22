// Orchestration for SERVER_OWNER_USDT_TRANSFER. Passkeys only log in; each "确认转账" click inside a live session is
// the authorization for exactly one transfer (A → B, amount), recorded atomically with the immutable plan. The run
// (resources → unsigned build → checks → K1 signature → broadcast → txID → reclaim) continues in the background; the
// browser polls. The browser never supplies A, a key, calldata, fee_limit, token, Permission_id or a raw transaction.
import { randomBytes } from 'node:crypto';
import { parseTokenAmount } from './native-permission-core.mjs';
import {
  PLAN_FINAL,
  PLAN_UNSIGNED,
  SESSION_AUTHORIZATION_TTL_MS,
  costSummaryFromSettlement,
  newOpaqueToken,
  nextPlanStateFromTask,
  planDigest,
  planProgress,
} from './local-wallet-core.mjs';

const REQUEST_ID = /^[A-Za-z0-9_-]{8,100}$/;
const TRANSFER_FIELDS = Object.freeze(['requestId', 'recipient', 'amount']);
const OPEN_STATES = Object.freeze(['PREPARED', 'WAITING_APPROVAL', 'APPROVED', 'WAITING_CAPACITY', 'SIGNED', 'SUBMITTED', 'UNKNOWN', 'EXPIRED']);
export const SESSION_AUTHORIZED_MESSAGE = '用户通过已登录会话确认了本次转账';

/**
 * @param {object} deps
 * @param {ReturnType<import('./local-wallet-store.mjs').openLocalWalletStore>} deps.store
 * @param {ReturnType<import('./local-wallet-auth.mjs').createLocalWalletAuth>} deps.auth
 * @param {ReturnType<import('./local-wallet-signer.mjs').createLocalWalletSigner>} deps.signer
 * @param {ReturnType<import('./native-permission-service.mjs').createNativePermissionService>} deps.native
 * @param {{ hex41: string, base58: string, decimals: number, symbol?: string }} deps.usdt
 * @param {(text: string, label: string) => { hex41: string, base58: string }} deps.toAddress
 * @param {number} deps.chainId
 * @param {(work: () => Promise<any>) => Promise<any>} [deps.runExclusive]  the server's sponsor-ledger lock
 */
export function createLocalWalletService({
  store,
  auth,
  signer,
  native,
  usdt,
  toAddress,
  chainId,
  network = 'Nile',
  planTtlMs = 30 * 60 * 1000,
  authorizationTtlMs = auth.authorizationTtlMs ?? SESSION_AUTHORIZATION_TTL_MS,
  runExclusive = (work) => work(),
  nowMs = () => Date.now(),
  log = () => {},
}) {
  const owner = signer.owner;
  let chain = Promise.resolve();
  /** Serialises every mutating step for this A (plan creation, runs, cancel, sync). */
  const withOwnerLock = (work) => {
    const run = chain.then(work, work);
    chain = run.catch(() => {});
    return run;
  };
  /** Lock order everywhere: sponsor ledger first, then this A. Never call from inside either lock. */
  const exclusive = (work) => runExclusive(() => withOwnerLock(work));

  /** Background runs by planId → current stage. One run per plan; the HTTP request never waits for it. */
  const running = new Map();
  const inflight = new Set();
  const track = (promise) => {
    inflight.add(promise);
    promise.then(() => inflight.delete(promise), () => inflight.delete(promise));
    return promise;
  };
  /** Resolves once no background run or follow-up is pending (tests, shutdown). */
  async function whenIdle() {
    while (inflight.size) await Promise.allSettled([...inflight]);
  }
  const setStage = (planId, stage) => {
    if (running.has(planId)) running.set(planId, { stage });
  };

  const amountText = (units) => `${units === 0n ? '0' : formatUnits(units, usdt.decimals)} ${usdt.symbol ?? 'USDT'}`;
  function formatUnits(units, decimals) {
    const s = units.toString().padStart(decimals + 1, '0');
    const whole = s.slice(0, -decimals) || '0';
    const frac = s.slice(-decimals).replace(/0+$/, '');
    return frac ? `${whole}.${frac}` : whole;
  }

  function requireSession(session) {
    if (!session) throw Error('需要通行密钥登录');
    return session;
  }

  /** The caller's session re-read by its internal id: revoked / expired / disabled users are refused here too. */
  function requireLiveSession(session) {
    requireSession(session);
    const live = auth.liveSession(session.sessionId);
    if (!live || live.userId !== session.userId) throw Error('登录会话已失效，请重新用通行密钥登录');
    return live;
  }

  function ownPlan(session, planId) {
    const plan = store.getPlan(String(planId ?? ''));
    if (!plan || plan.userId !== session.userId) throw Error('未知 planId');
    return plan;
  }

  const haltReasons = () => [
    ...auth.runtimeProblems(),
    ...(store.getFlag('SIGNING_PAUSED') === '1' ? ['签名服务已暂停'] : []),
  ];

  function publicPlan(plan, extra = {}) {
    if (!plan) return null;
    const run = running.get(plan.planId);
    const progress = planProgress({ state: plan.state, reclaimStatus: extra.reclaimStatus ?? null, running: !!run, stage: run?.stage ?? null });
    return {
      planId: plan.planId,
      requestId: plan.requestId,
      state: plan.state,
      progress,
      running: !!run,
      from: owner.base58,
      to: plan.recipientBase58,
      virtualTo: plan.virtualRecipientBase58 ?? null,
      amount: plan.amount,
      amountText: plan.amountText,
      network: plan.network,
      chainId: plan.chainId,
      digest: plan.digestHex,
      expiresAtMs: plan.expiresAtMs,
      authorization: {
        method: plan.authorizationMethod,
        authorizedAt: plan.authorizedAt,
        expiresAtMs: plan.authorizationExpiresAtMs,
        revoked: !!plan.authorizationRevokedAt,
      },
      sponsorId: plan.sponsorId,
      error: plan.error,
      keyProvenance: keyProvenanceView(plan.planId),
      ...extra,
    };
  }

  /** Ids, versions and times of the signing record only; readable while locked, never re-derived from the current signer. */
  function keyProvenanceView(planId) {
    const p = store.planProvenance(planId);
    if (!p) return null;
    return {
      keySource: p.keySource,
      runId: p.runId,
      unlockId: p.unlockId,
      owner: p.ownerHex41 === owner.hex41 ? owner.base58 : null,
      ownerIsA: p.ownerHex41 === owner.hex41,
      sourceVersion: p.sourceVersion,
      configVersion: p.configVersion,
      unlockedAt: p.unlockedAt,
      signedAt: p.signedAt,
      status: p.status,
      complete: p.complete && p.ownerHex41 === owner.hex41,
      problems: p.ownerHex41 === owner.hex41 ? p.problems : [...p.problems, '签名记录的账户不是 A'],
    };
  }

  /** The endpoint's answer: ids plus the business stage; the run itself continues in the background. */
  function accepted(plan, extra = {}) {
    const view = publicPlan(plan);
    return { planId: plan.planId, requestId: plan.requestId, status: view.progress.code, plan: view, ...extra };
  }

  async function status(session) {
    await signer.refreshOwnerPermission();
    return {
      ...auth.sessionView(session),
      signer: signer.status(),
      token: { symbol: usdt.symbol ?? 'USDT', address: usdt.base58, decimals: usdt.decimals },
      bandwidthNote: '当前带宽模式可能使用 A 的免费带宽（FREE_OR_STAKED 时）；不足时由 R 委托。',
    };
  }

  function parseTerms(b) {
    // Same Nile-scoped virtual resolution as wallet / K / server-signed transfers (native.resolveRecipient).
    const recipient = native.resolveRecipient(b?.recipient);
    const amount = parseTokenAmount(b?.amount, usdt.decimals);
    if (amount === null) throw Error(`金额必须是大于 0、最多 ${usdt.decimals} 位小数的数字`);
    if (recipient.hex41 === owner.hex41) throw Error('收款人 B 不能是 A 自己');
    return { recipient, amount };
  }

  /** Read-only estimate: balance / plain wallet / energy split / bandwidth. Nothing reserved, delegated or stored. */
  async function estimate(session, b) {
    requireSession(session);
    const { recipient, amount } = parseTerms(b);
    const est = await native.serverTransferEstimate({ ownerHex41: owner.hex41, recipientHex41: recipient.hex41, amount });
    return {
      from: owner.base58,
      to: recipient.base58,
      virtualTo: recipient.virtualBase58 ?? null,
      amount: amount.toString(),
      amountText: amountText(amount),
      network,
      chainId,
      estimate: est,
      bandwidthNote: '可能使用 A 的免费带宽；资源在点击「确认转账」之后才会真实委托。',
    };
  }

  /**
   * Idempotent plan ← task sync (nextPlanStateFromTask). SUCCESS stays SUCCESS; unsigned cancelled tasks free the
   * open-plan slot; signed / submitted / unknown keep querying the original txID.
   */
  function settleFromTask(planId, taskView) {
    const plan = store.getPlan(planId);
    if (!plan) throw Error('未知 planId');
    const next = nextPlanStateFromTask(plan.state, taskView);
    const error = taskView?.error ?? taskView?.message ?? plan.error ?? null;
    if (!PLAN_FINAL.includes(plan.state)) {
      store.updatePlan(planId, {
        state: next,
        currentOperationId: taskView?.currentOperationId ?? plan.currentOperationId,
        error,
      }, { fromStates: OPEN_STATES });
    }
    const updated = store.getPlan(planId);
    return {
      plan: publicPlan(updated, {
        reclaimStatus: taskView?.reclaimStatus ?? null,
        costs: costSummaryFromSettlement(taskView?.settlement),
        txID: taskView?.transferStatus?.txID ?? taskView?.txID ?? null,
        transferStatus: taskView?.transferStatus ?? null,
        energySplit: taskView?.energySplit ?? null,
      }),
      task: taskView,
    };
  }

  /** Unsigned plan → CANCELLED; its resource task is cancelled and the delegation reclaimed (live signed copies refuse). */
  async function cancelPlan(plan, reason) {
    if (plan.sponsorId) {
      const task = await native.serverCancel({ sponsorId: plan.sponsorId, reason: String(reason).slice(0, 200) });
      return settleFromTask(plan.planId, task);
    }
    store.updatePlan(plan.planId, { state: 'CANCELLED', error: reason }, { fromStates: PLAN_UNSIGNED });
    return { plan: publicPlan(store.getPlan(plan.planId)) };
  }

  /** Not yet signed and the authorization is gone (logout, revoked, expired): stop for good and reclaim. */
  async function stopIfUnauthorized(planId) {
    const plan = store.getPlan(planId);
    if (!plan || !PLAN_UNSIGNED.includes(plan.state)) return false;
    const problems = auth.authorizationProblems(plan, { phase: 'sign' });
    if (!problems.length) return false;
    await cancelPlan(plan, `未签名，已停止：${problems.join('；')}`);
    log({ event: 'local-wallet-authorization-ended', planId, problems });
    return true;
  }

  /** Sync every open plan not being run right now. Callers hold the sponsor lock (startup, recovery, submit). */
  async function syncOpenPlans({ userId = null } = {}) {
    const out = [];
    for (const p of store.listOpenPlansForOwner(owner.hex41)) {
      if ((userId != null && p.userId !== userId) || running.has(p.planId)) continue;
      try {
        if (p.sponsorId) out.push(settleFromTask(p.planId, await native.serverTaskStatus({ sponsorId: p.sponsorId })));
        if (await stopIfUnauthorized(p.planId)) out.push({ plan: publicPlan(store.getPlan(p.planId)) });
      } catch (e) {
        log({ event: 'local-wallet-sync-error', planId: p.planId, error: e?.message ?? String(e) });
      }
    }
    return out;
  }

  // ---------------------------------------------------------------- the run (background)

  /** Task + real delegation + unsigned build. Returns true when the run should stop here for now. */
  async function startTask(plan) {
    let started;
    try {
      started = await native.serverTransferStart({
        requestId: plan.requestId,
        planId: plan.planId,
        ownerHex41: plan.ownerHex41,
        // Prefer the entered virtual address so the native task records virtualRecipientBase58; resolveRecipient is idempotent.
        recipientHex41: plan.virtualRecipientBase58 ?? plan.recipientHex41,
        amount: plan.amount,
      });
    } catch (e) {
      const message = e?.message ?? String(e);
      // Owner / balance / network refusals before a task exists: nothing was signed, the plan fails visibly.
      if (/不是普通单签|owner|余额|chainId|不能转账/.test(message)) {
        store.updatePlan(plan.planId, { state: 'FAILED', error: message }, { fromStates: ['APPROVED', 'WAITING_CAPACITY', 'EXPIRED'] });
        return true;
      }
      throw e;
    }
    if (started.conflict) {
      store.updatePlan(plan.planId, { state: 'CANCELLED', error: started.message }, { fromStates: ['APPROVED', 'WAITING_CAPACITY'] });
      return true;
    }
    if (started.waitingCapacity) {
      store.updatePlan(plan.planId, { state: 'WAITING_CAPACITY', sponsorId: started.sponsorId, error: started.message ?? null },
        { fromStates: ['APPROVED', 'WAITING_CAPACITY'] });
      return true;
    }
    if (started.next?.kind === 'SERVER_TRANSFER' || started.sponsorId) {
      store.updatePlan(plan.planId, {
        state: started.next?.signedRecorded ? 'SIGNED' : 'APPROVED',
        sponsorId: started.sponsorId,
        currentOperationId: started.next?.operationId ?? null,
      }, { fromStates: ['APPROVED', 'WAITING_CAPACITY'] });
    }
    if (!started.next && !started.done) {
      if (started.message) store.updatePlan(plan.planId, { error: started.message });
      return true;
    }
    return false;
  }

  /**
   * One pass over a plan: estimate → reserve/delegate → wait for resources → build → re-check → sign → persist →
   * broadcast → txID → Transfer → settle/reclaim (all in the native service). Submitted / unknown plans only query
   * their original txID; a stored signed copy is relayed as is, never re-signed.
   */
  async function drive(planId) {
    const plan = store.getPlan(planId);
    if (!plan || PLAN_FINAL.includes(plan.state)) return;
    if (plan.state === 'SUBMITTED' || plan.state === 'UNKNOWN') {
      if (plan.sponsorId) settleFromTask(planId, await native.serverTaskStatus({ sponsorId: plan.sponsorId }));
      return;
    }
    const phase = plan.state === 'SIGNED' ? 'broadcast' : 'sign';
    const blocked = auth.signingBlockers(plan, { phase });
    if (blocked.length) {
      if (!(await stopIfUnauthorized(planId))) {
        store.updatePlan(planId, { error: `${phase === 'sign' ? '未签名' : '未广播'}：${blocked.join('；')}` });
      }
      return;
    }
    if (!plan.sponsorId && (await startTask(plan))) {
      await stopIfUnauthorized(planId);
      return;
    }
    const sponsorId = store.getPlan(planId).sponsorId;
    if (!sponsorId) throw Error('任务尚未创建');
    await native.serverResume({ sponsorId });
    const prov = signer.provenance ?? null;
    let signingOperationId = null;
    let executed;
    try {
      executed = await native.serverTransferExecute({ sponsorId }, {
        sign: async (op) => {
          setStage(planId, 'SIGNING');
          signingOperationId = op.operationId;
          return signer.signApprovedPlan(planId, { operationId: op.operationId });
        },
        approvalProblems: async () => auth.signingBlockers(store.getPlan(planId), { phase: 'sign' }),
        recordSigned: prov
          ? (op, signed) => {
            store.markSignAttemptSigned({ operationId: op.operationId, txID: signed.txID, signatureCount: signed.signature.length, unlockId: prov.unlockId });
          }
          : null,
        beforeBroadcast: async (signedOp) => {
          setStage(planId, 'BROADCASTING');
          const p = store.getPlan(planId);
          if (p.state === 'CANCELLED') return ['计划已取消'];
          const blocked = auth.signingBlockers(p, { phase: 'broadcast' });
          if (blocked.length || !prov) return blocked;
          // The stored copy keeps the provenance of the unlock that signed it, not of whichever unlock is current now.
          const missing = store.broadcastProvenanceProblems({ operationId: signedOp?.operationId, runId: prov.runId });
          if (missing.length) return missing;
          store.releaseBroadcast({ operationId: signedOp.operationId, runId: prov.runId });
          return [];
        },
      });
    } catch (e) {
      if (prov && signingOperationId) {
        try {
          store.markSignAttemptFailed({ operationId: signingOperationId, unlockId: prov.unlockId, reasonCode: 'SIGNATURE_NOT_SAVED' });
        } catch { /* stays CLAIMED, never SIGNED */ }
      }
      throw e;
    }
    settleFromTask(planId, executed);
    await stopIfUnauthorized(planId);
  }

  /** Start the background run for a plan unless one is already running or queued. */
  function kick(planId) {
    if (running.has(planId)) return false;
    running.set(planId, { stage: 'PREPARING' });
    const run = exclusive(() => drive(planId))
      .catch((e) => {
        const message = e?.message ?? String(e);
        log({ event: 'local-wallet-run-error', planId, error: message });
        store.updatePlan(planId, { error: message });
      })
      .finally(() => running.delete(planId));
    track(run);
    return true;
  }

  // ---------------------------------------------------------------- endpoints

  function parseTransferInput(b) {
    const extra = Object.keys(b ?? {}).filter((k) => !TRANSFER_FIELDS.includes(k));
    if (extra.length) throw Error(`不接受的字段：${extra.join(', ')}（只接受 requestId、recipient、amount）`);
    const requestId = String(b?.requestId ?? '');
    if (!REQUEST_ID.test(requestId)) throw Error('requestId must be 8-100 characters [A-Za-z0-9_-]');
    return { requestId, ...parseTerms(b) };
  }

  function assertSameRequest(plan, live, input) {
    if (plan.userId !== live.userId || plan.ownerHex41 !== owner.hex41 || plan.chainId !== chainId
      || plan.recipientHex41 !== input.recipient.hex41 || plan.amount !== input.amount.toString()) {
      throw Error('请求冲突：该 requestId 已用于另一笔转账（收款人 / 金额 / 用户 / 网络不同）；未执行');
    }
  }

  /** Same requestId again: never a second transfer — the original result, its txID query, or the same run resumed. */
  async function replay(live, plan, input) {
    assertSameRequest(plan, live, input);
    if (PLAN_FINAL.includes(plan.state)) return accepted(plan, { resumed: true });
    if (PLAN_UNSIGNED.includes(plan.state) && auth.authorizationProblems(plan, { phase: 'sign' }).length) {
      const expired = !(Number(plan.authorizationExpiresAtMs) >= nowMs());
      await stopIfUnauthorized(plan.planId);
      // Never a new plan here: the page shows the notice and a new request needs the user's next click.
      return accepted(store.getPlan(plan.planId), {
        resumed: true,
        reconfirm: expired ? 'AUTHORIZATION_EXPIRED' : 'AUTHORIZATION_ENDED',
        message: expired
          ? '本次授权已过期，请重新确认：原转账未签名、未广播，已取消并回收资源；再次点击「确认转账」会创建新的请求'
          : '原授权已失效：原转账未签名、未广播，已取消并回收资源；再次点击「确认转账」会创建新的请求',
      });
    }
    kick(plan.planId);
    return accepted(store.getPlan(plan.planId), { resumed: true });
  }

  /**
   * POST /local-wallet/transfers {requestId, recipient, amount}: the click is this transfer's authorization.
   * Checks in order: live session (CSRF is checked by the route) → user bound to A → not paused, lease held →
   * broadcast enabled → recipient / amount → Nile node, A plain single-key owner, balance. Then one atomic write
   * (plan + SESSION authorization) and the background run; returns {planId, requestId, status: 'PREPARING'}.
   */
  async function submitTransfer(session, b) {
    const live = requireLiveSession(session);
    if (store.getOwnerBinding() !== owner.hex41 || live.user.ownerHex41 !== owner.hex41) {
      throw Error('当前用户未关联服务配置的 A；不能转账');
    }
    const halted = haltReasons();
    if (halted.length) throw Error(`签名与广播已停止：${halted.join('；')}`);
    if (!native.broadcastEnabled) {
      throw Error('本服务未启用广播（启动时未加 --enable-broadcast）：未创建计划、未委托资源、未签名；只读估算与登录不受影响');
    }
    const input = parseTransferInput(b);
    const known = store.getPlanByRequest(input.requestId);
    if (known) {
      assertSameRequest(known, live, input);
      if (running.has(known.planId)) return accepted(known, { resumed: true });
    } else if (running.size) {
      const busy = store.getPlan(running.keys().next().value);
      return { conflict: publicPlan(busy), message: `已有转账 ${busy.planId} 正在执行；同一 A 的转账逐笔进行` };
    }
    return exclusive(async () => {
      const existing = store.getPlanByRequest(input.requestId);
      if (existing) return replay(live, existing, input);
      const { recipient, amount } = input;
      await native.serverTransferPreflight({ ownerHex41: owner.hex41, recipientHex41: recipient.hex41, amount });
      // Free slots left by auto-cancelled resource tasks before the one-open-plan check.
      await syncOpenPlans();
      const planId = randomBytes(12).toString('hex');
      const terms = {
        version: 1,
        network,
        chainId,
        ownerHex41: owner.hex41,
        tokenHex41: usdt.hex41,
        recipientHex41: recipient.hex41,
        amount: amount.toString(),
        planId,
        requestId: input.requestId,
        userId: live.userId,
        expiresAtMs: nowMs() + planTtlMs,
      };
      const digestHex = planDigest(terms);
      const created = store.createSessionAuthorizedPlan(
        {
          ...terms,
          recipientBase58: recipient.base58,
          ...(recipient.virtualBase58 ? { virtualRecipientBase58: recipient.virtualBase58 } : {}),
          amountText: amountText(amount),
          digestHex,
        },
        { userId: live.userId, sessionId: live.sessionId, expiresAtMs: Math.min(nowMs() + authorizationTtlMs, live.expiresAtMs) },
      );
      if (created.existing) return replay(live, created.existing, input);
      if (created.conflict) {
        return {
          conflict: publicPlan(created.conflict),
          message: `已有未完成的转账 ${created.conflict.planId}（${created.conflict.state}）；同一 A 的转账逐笔进行，请先查询或取消它`,
        };
      }
      if (created.conflictTask) {
        const t = created.conflictTask;
        return { conflictTask: t, message: `A 已有未完成的资源任务 ${t.sponsorId}（${t.mode} / ${t.approvalState}）；同一 A 的业务逐个进行` };
      }
      if (created.refused) throw Error(created.refused);
      log({ event: 'local-wallet-session-authorized', planId, requestId: input.requestId, digestHex, authorizationMethod: 'SESSION', message: SESSION_AUTHORIZED_MESSAGE });
      kick(planId);
      return accepted(created.plan, { resumed: false });
    });
  }

  /** Status for the page: a running plan answers from memory; otherwise the task is synced (txID by txID). */
  async function taskStatus(session, b) {
    requireSession(session);
    const plan = ownPlan(session, b?.planId);
    if (running.has(plan.planId)) return { plan: publicPlan(plan) };
    return exclusive(async () => {
      const current = store.getPlan(plan.planId);
      if (running.has(current.planId)) return { plan: publicPlan(current) };
      let out = { plan: publicPlan(current) };
      if (current.sponsorId) out = settleFromTask(current.planId, await native.serverTaskStatus({ sponsorId: current.sponsorId }));
      if (await stopIfUnauthorized(current.planId)) out = { ...out, plan: publicPlan(store.getPlan(current.planId)) };
      return out;
    });
  }

  /** Cancel = revoke this transfer's authorization now, then end the unsigned plan and reclaim. Sent transfers cannot be undone. */
  async function cancel(session, b) {
    requireSession(session);
    const plan = ownPlan(session, b?.planId);
    if (PLAN_FINAL.includes(plan.state)) return { plan: publicPlan(plan) };
    if (plan.state === 'SUBMITTED' || plan.state === 'UNKNOWN') {
      throw Error(`转账 ${plan.sponsorId ?? ''} 已提交或结果不明：不能当作已撤销；请按原 txID 查询，确认结果或过期后再处理资源`);
    }
    store.revokePlanAuthorization(plan.planId);
    log({ event: 'local-wallet-authorization-revoked', planId: plan.planId, reason: 'cancel' });
    if (running.has(plan.planId)) {
      return {
        plan: publicPlan(store.getPlan(plan.planId)),
        cancelRequested: true,
        message: '已撤销本次授权：不会再签名或首次广播；当前步骤结束后取消并回收资源',
      };
    }
    return exclusive(async () => {
      const current = store.getPlan(plan.planId);
      if (PLAN_FINAL.includes(current.state)) return { plan: publicPlan(current) };
      return cancelPlan(current, String(b?.reason ?? 'cancelled by user').slice(0, 200));
    });
  }

  /** After logout: unsigned plans authorized in that session stop and reclaim (running ones stop at their next check). */
  function afterLogout(session) {
    const affected = store.listOpenPlansForOwner(owner.hex41)
      .filter((p) => p.authorizedSessionId === session?.sessionId && PLAN_UNSIGNED.includes(p.state) && !running.has(p.planId));
    if (affected.length) {
      track(exclusive(async () => {
        for (const p of affected) await stopIfUnauthorized(p.planId);
      }).catch((e) => log({ event: 'local-wallet-logout-stop-error', error: e?.message ?? String(e) })));
    }
    return { stopping: affected.map((p) => p.planId) };
  }

  /** New requestId helper for the page (not a security boundary; the server keys on the id the client sends). */
  const newRequestId = () => newOpaqueToken(18);

  return {
    status,
    estimate,
    submitTransfer,
    taskStatus,
    cancel,
    afterLogout,
    syncOpenPlans,
    newRequestId,
    whenIdle,
    withOwnerLock,
  };
}
