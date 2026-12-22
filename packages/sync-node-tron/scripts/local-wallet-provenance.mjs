// Key-provenance audit for server-signed transfers: which service process (runId), which password unlock (unlockId),
// which key source and which keyring ciphertext snapshot (sourceVersion) produced a stored signature. Records are
// written by the server only (never from a request) and hold ids, versions and timestamps — no password, K, key,
// mnemonic, keyring, session cookie, or fingerprint of a password or key. This is a local audit trail: the chain only
// proves that A signed, not where the key was loaded from. Rows are snake_case as stored; no database writes here.

/** Key sources whose signatures carry a provenance record. FILE / ENV / VAULT signers have none (shown as incomplete). */
export const PROVENANCE_KEY_SOURCES = Object.freeze(['TRONLINK']);
export const SIGN_ATTEMPT_STATES = Object.freeze(['CLAIMED', 'SIGNED', 'SIGN_FAILED', 'SUPERSEDED']);
/** Controlled reason codes for SIGN_FAILED: never the exception text, which could carry request or key context. */
export const SIGN_FAILURE_CODES = Object.freeze(['SIGN_ERROR', 'SIGNATURE_NOT_SAVED']);
export const UNLOCK_END_STATES = Object.freeze(['LOCKED', 'PROCESS_INTERRUPTED']);
export const RUN_END_STATES = Object.freeze(['STOPPED', 'PROCESS_INTERRUPTED']);

const RANDOM_ID = /^[0-9a-f]{24}$/;
const HEX64 = /^[0-9a-f]{64}$/;
const HEX41 = /^41[0-9a-f]{40}$/;

export const isProvenanceId = (v) => typeof v === 'string' && RANDOM_ID.test(v);

/**
 * Problems with a provenance context handed to a signer at creation. The context comes from the unlock path that just
 * decrypted the snapshot; the signer re-checks that it names the address its key derives and the current config.
 */
export function provenanceContextProblems(p, { derivedHex41, configVersion = null } = {}) {
  if (!p || typeof p !== 'object') return ['缺少来源上下文'];
  const problems = [];
  if (!PROVENANCE_KEY_SOURCES.includes(p.keySource)) problems.push(`来源类型 ${p.keySource ?? '无'} 不允许`);
  if (!isProvenanceId(p.runId)) problems.push('来源缺少有效的 runId');
  if (!isProvenanceId(p.unlockId)) problems.push('来源缺少有效的 unlockId');
  if (!(typeof p.ownerHex41 === 'string' && HEX41.test(p.ownerHex41))) problems.push('来源 A 格式无效');
  else if (p.ownerHex41 !== derivedHex41) problems.push('来源 A 与签名私钥推导出的地址不一致');
  if (!(typeof p.sourceVersion === 'string' && HEX64.test(p.sourceVersion))) problems.push('来源缺少有效的密文版本');
  if (!Number.isInteger(p.configVersion) || p.configVersion < 1) problems.push('来源缺少有效的配置版本');
  else if (configVersion != null && p.configVersion !== configVersion) problems.push(`来源配置版本 ${p.configVersion} 与当前实例 ${configVersion} 不一致`);
  return problems;
}

/**
 * Checked inside the signing-claim transaction: the signer's bound context must match a recorded, still-open unlock
 * of a still-running service process, for the A / config / snapshot of this plan. Any gap refuses the signature.
 */
export function claimProvenanceProblems({ provenance, unlock, run, plan, task, currentConfigVersion, nowMs }) {
  const p = provenance;
  if (!p) return ['签名器没有来源上下文'];
  if (!unlock) return ['找不到本次解锁的审计记录'];
  if (!run) return ['找不到本服务进程的启动记录'];
  const problems = [];
  if (unlock.unlock_id !== p.unlockId) problems.push('解锁记录与签名器不一致');
  if (unlock.run_id !== p.runId || run.run_id !== p.runId) problems.push('解锁记录不属于当前服务进程');
  if (run.ended_at || run.end_state) problems.push('服务进程记录已结束');
  if (!PROVENANCE_KEY_SOURCES.includes(unlock.key_source) || unlock.key_source !== p.keySource || run.key_source !== p.keySource) {
    problems.push('密钥来源类型与解锁记录不一致');
  }
  const owners = [p.ownerHex41, unlock.owner_hex41, run.owner_hex41, plan?.ownerHex41, task?.ownerHex41];
  if (owners.some((o) => o !== p.ownerHex41)) problems.push('A 与计划、任务、签名器或解锁记录不一致');
  const versions = [p.configVersion, Number(unlock.config_version), Number(run.config_version), Number(plan?.configVersion), Number(currentConfigVersion)];
  if (versions.some((v) => v !== p.configVersion)) problems.push('配置版本与解锁记录不一致');
  if (unlock.source_version !== p.sourceVersion || (run.source_version != null && run.source_version !== p.sourceVersion)) {
    problems.push('密文版本与解锁记录不一致');
  }
  if (unlock.locked_at || unlock.end_state) problems.push('本次解锁已结束（已锁定或进程中断）');
  if (!(Number(unlock.expires_at_ms) > nowMs)) problems.push('本次解锁已到期');
  return problems;
}

/**
 * Consistency of the stored records behind one signature (attempt → unlock → run, and the plan when known).
 * Missing rows or fields make it incomplete; nothing is inferred from the current configuration.
 */
export function provenanceConsistency({ attempt, unlock, run, plan = null, txID = null }) {
  if (!attempt) return { complete: false, problems: ['来源记录不完整：没有签名来源记录'] };
  const problems = [];
  if (!unlock) problems.push('来源记录不完整：解锁记录缺失');
  if (!run) problems.push('来源记录不完整：服务进程记录缺失');
  if (attempt.state !== 'SIGNED') problems.push(`签名状态为 ${attempt.state}，不是 SIGNED`);
  if (txID != null && attempt.tx_id !== txID) problems.push('签名记录的 txID 与查询不一致');
  if (!PROVENANCE_KEY_SOURCES.includes(attempt.key_source)) problems.push(`来源类型 ${attempt.key_source ?? '无'} 不在审计范围内`);
  if (plan && (attempt.plan_id !== plan.plan_id || attempt.owner_hex41 !== plan.owner_hex41)) problems.push('签名记录与计划不一致');
  if (plan && Number(attempt.config_version) !== Number(plan.config_version)) problems.push('签名记录的配置版本与计划不一致');
  if (unlock) {
    if (unlock.unlock_id !== attempt.unlock_id || unlock.run_id !== attempt.run_id) problems.push('签名记录与解锁记录不一致');
    if (unlock.key_source !== attempt.key_source) problems.push('来源类型与解锁记录不一致');
    if (unlock.owner_hex41 !== attempt.owner_hex41) problems.push('A 与解锁记录不一致');
    if (Number(unlock.config_version) !== Number(attempt.config_version)) problems.push('配置版本与解锁记录不一致');
    if (unlock.source_version !== attempt.source_version) problems.push('密文版本与解锁记录不一致');
    const signedMs = Date.parse(attempt.signed_at ?? '');
    if (attempt.state === 'SIGNED') {
      if (!(signedMs >= Date.parse(unlock.unlocked_at))) problems.push('签名时间早于解锁时间');
      if (!(signedMs < Number(unlock.expires_at_ms))) problems.push('签名时间晚于解锁期限');
      if (unlock.locked_at && !(signedMs <= Date.parse(unlock.locked_at))) problems.push('签名时间晚于锁定时间');
    }
  }
  if (run) {
    if (run.run_id !== attempt.run_id) problems.push('签名记录与服务进程记录不一致');
    if (run.key_source !== attempt.key_source || run.owner_hex41 !== attempt.owner_hex41) problems.push('服务进程记录的来源或 A 不一致');
    if (run.source_version != null && run.source_version !== attempt.source_version) problems.push('服务进程记录的密文版本不一致');
  }
  return { complete: problems.length === 0, problems };
}

const tableExists = (db, name) => !!db.prepare(`SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?`).get(name);
const columnsOf = (db, name) => new Set(db.prepare(`PRAGMA table_info(${name})`).all().map((c) => c.name));

/**
 * Read-only report for one txID on an open database handle (works on databases created before the audit tables
 * existed: everything absent is reported as incomplete, never back-filled).
 */
export function buildTxProvenanceReport(db, txID, { instanceId = null } = {}) {
  const id = String(txID ?? '').trim().toLowerCase();
  if (!HEX64.test(id)) return { verdict: 'INVALID_TXID', txID: id, problems: ['txID 必须是 64 位十六进制'] };
  const has = (t) => tableExists(db, t);
  const operation = has('sponsor_operations')
    ? db.prepare('SELECT operation_id, sponsor_id, kind, tx_id, broadcast_state, chain_state, block_number, created_at, updated_at FROM sponsor_operations WHERE tx_id = ?').get(id) ?? null
    : null;
  const attempts = has('lw_sign_attempts')
    ? db.prepare('SELECT * FROM lw_sign_attempts WHERE tx_id = ? ORDER BY claimed_at, rowid').all(id)
    : [];
  const claimCols = has('lw_sign_claims') ? columnsOf(db, 'lw_sign_claims') : new Set();
  const claim = claimCols.size ? db.prepare('SELECT * FROM lw_sign_claims WHERE tx_id = ?').get(id) ?? null : null;
  const planId = attempts[0]?.plan_id ?? claim?.plan_id ?? null;
  let plan = null;
  if (has('lw_plans')) {
    if (planId) plan = db.prepare('SELECT * FROM lw_plans WHERE plan_id = ?').get(planId) ?? null;
    else if (operation?.sponsor_id) plan = db.prepare('SELECT * FROM lw_plans WHERE sponsor_id = ?').get(operation.sponsor_id) ?? null;
  }
  if (!operation && !attempts.length && !claim && !plan) return { verdict: 'NOT_FOUND', txID: id, problems: ['本机数据库没有这笔交易的记录'] };
  const signedAttempt = [...attempts].reverse().find((a) => a.state === 'SIGNED') ?? null;
  const focus = signedAttempt ?? attempts.at(-1) ?? null;
  const unlock = focus && has('lw_unlock_events') ? db.prepare('SELECT * FROM lw_unlock_events WHERE unlock_id = ?').get(focus.unlock_id) ?? null : null;
  const run = focus && has('lw_service_runs') ? db.prepare('SELECT * FROM lw_service_runs WHERE run_id = ?').get(focus.run_id) ?? null : null;
  const consistency = provenanceConsistency({ attempt: focus, unlock, run, plan, txID: id });
  const problems = [...consistency.problems];
  if (instanceId != null) {
    if (run && run.instance_id !== instanceId) problems.push('服务进程记录属于另一个实例');
    if (unlock && unlock.instance_id !== instanceId) problems.push('解锁记录属于另一个实例');
  }
  return {
    verdict: consistency.complete && !problems.length ? 'COMPLETE' : 'INCOMPLETE',
    txID: id,
    plan: plan ? {
      planId: plan.plan_id, state: plan.state, ownerHex41: plan.owner_hex41, recipientBase58: plan.recipient_base58,
      amountText: plan.amount_text, configVersion: Number(plan.config_version ?? 1), authorizationMethod: plan.authorization_method ?? null,
    } : null,
    operation: operation ? {
      operationId: operation.operation_id, kind: operation.kind, broadcastState: operation.broadcast_state,
      chainState: operation.chain_state, blockNumber: operation.block_number ?? null,
    } : null,
    claim: claim ? {
      operationId: claim.operation_id, claimedAt: claim.claimed_at,
      runId: claim.run_id ?? null, unlockId: claim.unlock_id ?? null, keySource: claim.key_source ?? null, sourceVersion: claim.source_version ?? null,
    } : null,
    attempts: attempts.map((a) => ({
      attemptId: a.attempt_id, operationId: a.operation_id, state: a.state, reasonCode: a.reason_code ?? null,
      runId: a.run_id, unlockId: a.unlock_id, keySource: a.key_source, sourceVersion: a.source_version, configVersion: Number(a.config_version),
      claimedAt: a.claimed_at, signedAt: a.signed_at ?? null, failedAt: a.failed_at ?? null, signatureCount: a.signature_count ?? null,
      broadcastReleasedAt: a.broadcast_released_at ?? null, broadcastRunId: a.broadcast_run_id ?? null,
    })),
    unlock: unlock ? {
      unlockId: unlock.unlock_id, runId: unlock.run_id, instanceId: unlock.instance_id, keySource: unlock.key_source,
      ownerHex41: unlock.owner_hex41, configVersion: Number(unlock.config_version), sourceVersion: unlock.source_version,
      unlockedAt: unlock.unlocked_at, expiresAt: new Date(Number(unlock.expires_at_ms)).toISOString(),
      lockedAt: unlock.locked_at ?? null, lockReason: unlock.lock_reason ?? null, endState: unlock.end_state ?? null, endDetectedAt: unlock.end_detected_at ?? null,
    } : null,
    run: run ? {
      runId: run.run_id, instanceId: run.instance_id, keySource: run.key_source, ownerHex41: run.owner_hex41,
      configVersion: Number(run.config_version), configDigest: run.config_digest ?? null, sourceVersion: run.source_version ?? null,
      broadcastEnabled: Number(run.broadcast_enabled) === 1, startedAt: run.started_at, endedAt: run.ended_at ?? null,
      endState: run.end_state ?? null, endDetectedAt: run.end_detected_at ?? null,
    } : null,
    problems,
  };
}

const LOCK_REASON_TEXT = Object.freeze({ PROCESS_INTERRUPTED: '进程中断（由下次启动检测，非实际停止时间）' });
const shortVersion = (v) => (v ? `${String(v).slice(0, 16)}…` : '—');

/**
 * Admin text for one report: ids, versions, states and times only (no paths, keys, passwords or tokens). A report that
 * is not COMPLETE always says "来源记录不完整"; nothing is inferred from the current configuration.
 */
export function formatTxProvenanceLines(report, { ownerText = (hex41) => hex41 } = {}) {
  const out = [`txID：${report.txID || '—'}`];
  if (report.verdict === 'INVALID_TXID' || report.verdict === 'NOT_FOUND') {
    out.push(`结论：来源记录不完整（${report.problems.join('；')}）`);
    return out;
  }
  const p = report.plan;
  const op = report.operation;
  const signed = [...report.attempts].reverse().find((a) => a.state === 'SIGNED') ?? null;
  const focus = signed ?? report.attempts.at(-1) ?? null;
  const u = report.unlock;
  const r = report.run;
  out.push(
    `计划：${p ? `${p.planId}（${p.state}；${p.amountText ?? '—'} → ${p.recipientBase58 ?? '—'}；配置版本 ${p.configVersion}）` : '无记录'}`,
    `签名操作：${op ? `${op.operationId}（${op.kind}；保存状态 ${op.broadcastState}；链上状态 ${op.chainState ?? '—'}${op.blockNumber != null ? `；区块 ${op.blockNumber}` : ''}）` : '无记录'}`,
    `签名记录：${focus ? `${focus.state}${focus.reasonCode ? `［${focus.reasonCode}］` : ''}；签名数 ${focus.signatureCount ?? '—'}；认领 ${focus.claimedAt}；签名 ${focus.signedAt ?? '—'}；首次广播放行 ${focus.broadcastReleasedAt ?? '—'}` : '无记录'}`,
    `签名认领尝试：${report.attempts.length ? report.attempts.map((a) => `${a.state}${a.reasonCode ? `［${a.reasonCode}］` : ''}@${a.unlockId}`).join('，') : '无'}`,
    `runId：${focus?.runId ?? '—'}；unlockId：${focus?.unlockId ?? '—'}`,
    `密钥来源：${focus?.keySource === 'TRONLINK' ? 'TronLink 密文（TRONLINK）' : (focus?.keySource ?? '—')}；密文版本：${shortVersion(focus?.sourceVersion)}`,
    `配置版本：签名 ${focus?.configVersion ?? '—'}；解锁 ${u?.configVersion ?? '—'}；进程 ${r?.configVersion ?? '—'}；进程配置摘要 ${shortVersion(r?.configDigest)}`,
    `账户：${u ? ownerText(u.ownerHex41) : '—'}`,
    `服务进程：${r ? `实例 ${r.instanceId}；启动 ${r.startedAt}；${r.endState ? `结束 ${r.endState} ${r.endedAt ?? r.endDetectedAt ?? ''}` : '运行中或未正常结束'}；广播 ${r.broadcastEnabled ? '启用' : '未启用'}` : '无记录'}`,
    `解锁：${u ? `${u.unlockedAt} → 到期 ${u.expiresAt}；锁定 ${u.lockedAt ?? '—'}${u.lockReason ? `［${u.lockReason}］` : ''}${u.endState === 'PROCESS_INTERRUPTED' ? `；${LOCK_REASON_TEXT.PROCESS_INTERRUPTED} ${u.endDetectedAt}` : ''}` : '无记录'}`,
  );
  out.push(report.verdict === 'COMPLETE'
    ? '结论：记录一致（本机审计记录，不是链上提供的密钥来源证明）'
    : `结论：来源记录不完整（${report.problems.join('；') || '原因未知'}）`);
  return out;
}
