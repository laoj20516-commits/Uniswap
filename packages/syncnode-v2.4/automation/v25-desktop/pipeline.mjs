/**
 * Five-step desktop pipeline assembler. Pure: no I/O, no PRODUCTION_E2E_SUCCESS=true.
 */
import { DESKTOP_GOAL, listDesktopModules, listDesktopSteps } from './modules.mjs';

export const PIPELINE_STATES = Object.freeze(['blocked', 'ready', 'in_progress', 'complete']);

const grantDetails = {
  NO_PLAN: ['ready', '需为当前 Owner 创建有限授权计划', 'delegated_plan'],
  AWAITING_CONFIRMATION: ['in_progress', '计划待持有人明确确认', 'delegated_confirm'],
  AWAITING_CHAIN_EVIDENCE: ['in_progress', '持有人已确认；尚缺经后端核验的链上授权证据', 'trc20_approve'],
  EVIDENCE_RECORDED: ['in_progress', '已记录并核验授权回执；当前流水线未完成实时额度及独立执行验收', 'review_evidence'],
  SIGNER_MISMATCH: ['blocked', '授权对象与已配置的签名器不匹配，请核对计划', null],
  STOPPED: ['blocked', '授权计划已停止', null],
  EXPIRED: ['blocked', '授权计划已过期', null],
};

function step(id, state, detail, nextAction = null) {
  return { id, state, detail, nextAction };
}

/**
 * @param {{
 *   session?: { owner?: string }|null,
 *   walletConnectPair?: { status?: string, pairId?: string }|null,
 *   account?: { ready?: boolean, reason?: string, action?: string, owner?: string }|null,
 *   workflow?: { state?: string, planHash?: string, initializationApproved?: boolean }|null,
 *   vault?: { configured?: boolean, unlocked?: boolean }|null,
 *   signerReady?: boolean,
 *   standingActive?: boolean,
 *   activationProofOk?: boolean,
 *   broadcastEnabled?: boolean,
 *   lastExecute?: { status?: string, txid?: string }|null,
 * }} snap
 */
export function assembleDesktopPipeline(snap = {}) {
  const session = snap.session && typeof snap.session.owner === 'string' && snap.session.owner
    ? snap.session
    : null;
  const pair = snap.walletConnectPair && typeof snap.walletConnectPair === 'object'
    ? snap.walletConnectPair
    : null;
  const account = snap.account && typeof snap.account === 'object' ? snap.account : null;
  const workflow = snap.workflow && typeof snap.workflow === 'object' ? snap.workflow : null;
  const vault = snap.vault && typeof snap.vault === 'object' ? snap.vault : null;
  const signerReady = snap.signerReady === true;
  const standingActive = snap.standingActive === true
    || workflow?.state === 'STANDING_ACTIVE'
    || account?.action === 'REUSE';
  const activationProofOk = snap.activationProofOk === true;
  const broadcastEnabled = snap.broadcastEnabled === true;
  const lastExecute = snap.lastExecute && typeof snap.lastExecute === 'object' ? snap.lastExecute : null;

  const pairing = pair?.status === 'pairing';
  const wcConnected = pair?.status === 'connected';
  const step1Complete = Boolean(session);
  const step1 = step1Complete
    ? step('connect_phone_wallet', 'complete', `已验证 Owner 会话 ${session.owner}`, 'read_account')
    : pairing
      ? step('connect_phone_wallet', 'in_progress', '服务端已出码，等待手机钱包扫码批准', 'tronlink_scan')
      : wcConnected && !session
        ? step('connect_phone_wallet', 'in_progress', 'WalletConnect 已连接，等待桌面登录签名', 'owner_session_sign')
        : step('connect_phone_wallet', 'ready', '请在 Windows 出码或连接 TronLink，手机扫码授权', 'connect_wc_or_tronlink');

  const planReady = Boolean(workflow?.planHash) || account?.ready === true;
  const step2 = !step1Complete
    ? step('edit_plan_on_desktop', 'blocked', '需先完成 Owner 会话', 'connect_phone_wallet')
    : planReady
      ? step('edit_plan_on_desktop', 'complete', workflow?.planHash
        ? `计划已编辑 planHash=${String(workflow.planHash).slice(0, 12)}…`
        : (account?.reason ? `账户可读：${account.reason}` : '账户权限已读取，可准备计划'), 'review_plan')
      : step('edit_plan_on_desktop', 'ready', '在桌面填写收款方、额度、次数、有效期并准备计划', 'prepare_workflow');

  const delegatedConfirmed = snap.delegatedConfirmed === true
    || snap.unified?.approvalStatus === 'CONFIRMED';
  const delegatedAllowance = snap.delegatedAllowanceVerified === true;
  const signerAuthority = (delegatedAllowance && signerReady)
    || (standingActive && activationProofOk && signerReady);
  const step3 = !step1Complete
    ? step('grant_desktop_signer', 'blocked', '需先完成 Owner 会话', 'connect_phone_wallet')
    : signerAuthority
      ? step('grant_desktop_signer', 'complete', delegatedAllowance
        ? 'TRC20 授权已验证，Independent Signer 可在额度内签名'
        : '链上授权与独立签名器门禁已满足（仍须 activation proof 才可自动签）', 'desktop_execute')
      : Object.hasOwn(grantDetails, snap.desktopGrant?.stage)
        ? step('grant_desktop_signer', ...grantDetails[snap.desktopGrant.stage])
        : delegatedConfirmed
        ? step('grant_desktop_signer', 'in_progress', '计划已确认；待持有人在 TronLink 签署 TRC20 approve（不修改 Owner #0）', 'trc20_approve')
        : step('grant_desktop_signer', 'ready', '在委托区填写并确认 TRC20 授权计划（不修改 Owner #0，不导出私钥）', 'delegated_plan');

  const executeDone = lastExecute?.status === 'COMPLETED' && typeof lastExecute.txid === 'string' && lastExecute.txid.length === 64;
  const step4 = !signerAuthority
    ? step('desktop_independent_execute', 'blocked', '独立签名能力尚未生效', 'grant_desktop_signer')
    : executeDone
      ? step('desktop_independent_execute', 'complete', `已记录执行 ${lastExecute.txid.slice(0, 12)}…（审计回读另计）`, 'audit')
      : broadcastEnabled
        ? step('desktop_independent_execute', 'ready', '广播已启用：仅在策略内核验后签名并广播', 'execute_in_policy')
        : step('desktop_independent_execute', 'ready', '广播默认关闭：可 dry-run 核验；真实广播需 V25_ALLOW_BROADCAST', 'dry_run_or_enable_broadcast');

  const step5 = !signerAuthority
    ? step('phone_offline', 'blocked', '未完成有效链上授权前手机不能离线', 'grant_desktop_signer')
    : step('phone_offline', 'ready', '授权范围内 Windows 用 Signer S 执行，无需手机逐笔确认（连接会话可断开）', 'disconnect_phone');

  const steps = [step1, step2, step3, step4, step5];
  const current = steps.find((s) => s.state !== 'complete') || steps[steps.length - 1];

  return {
    goal: DESKTOP_GOAL,
    network: 'nile',
    currentStep: current.id,
    steps: steps.map((s) => {
      const meta = listDesktopSteps().find((m) => m.id === s.id);
      return { ...meta, ...s };
    }),
    modules: listDesktopModules(),
    walletConnect: pair
      ? { pairId: pair.pairId || pair.id || null, status: pair.status, address: pair.address || null, sessionApproval: pair.sessionApproval ?? null }
      : null,
    gates: {
      walletSession: Boolean(session),
      walletConnectPairing: pairing,
      walletConnectConnected: wcConnected,
      sessionSync: snap.sessionSync === true,
      desktopGrantStage: snap.desktopGrant?.stage ?? null,
      sessionSyncReason: !session ? 'OWNER_SESSION_REQUIRED'
        : snap.sessionSync === true ? 'SYNCED'
          : !pair || pair.status !== 'connected' ? 'LIVE_PAIR_NOT_OBSERVED' : 'PAIR_NOT_SYNCHRONIZED',
      planPrepared: Boolean(workflow?.planHash),
      accountReadable: Boolean(account),
      keyVaultConfigured: vault?.configured === true,
      keyVaultUnlocked: vault?.unlocked === true,
      signerReady,
      standingActive,
      activationProofOk,
      broadcastEnabled,
    },
    PRODUCTION_E2E_SUCCESS: false,
  };
}
