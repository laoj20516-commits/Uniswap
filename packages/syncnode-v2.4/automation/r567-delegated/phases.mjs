import { BRANCH, HARD_LIMITS, OWNER_MIGRATION_REQUIRED, SPEND_LAYERS } from './authority.mjs';

export const DELEGATED_PHASES = Object.freeze([
  { id: 'P01', title: '现有源码及接口审查' },
  { id: 'P02', title: 'V2.4 / V2.5 会话统一' },
  { id: 'P03', title: 'Passkey 与 DeviceApproval 集成' },
  { id: 'P04', title: 'WalletConnect 钱包能力验证' },
  { id: 'P05', title: '授权计划展示与持有人确认' },
  { id: 'P06', title: 'Nile 链上授权验证' },
  { id: 'P07', title: 'Independent Signer 与策略引擎集成' },
  { id: 'P08', title: '手机离线执行测试' },
  { id: 'P09', title: '授权撤销与异常停止测试' },
  { id: 'P10', title: '完整生产验收' },
]);

function phase(id, state, detail) {
  const meta = DELEGATED_PHASES.find((p) => p.id === id);
  return { ...meta, state, detail };
}

/**
 * @param {{
 *   walletSession?: boolean,
 *   deviceBound?: boolean,
 *   passkeyIdentity?: boolean,
 *   walletConnectCapable?: boolean,
 *   planConfirmed?: boolean,
 *   allowanceVerified?: boolean,
 *   signerReady?: boolean,
 *   policyReady?: boolean,
 *   revokeProbe?: boolean,
 *   nileE2eEvidence?: boolean,
 * }} snap
 */
export function assembleDelegatedPhases(snap = {}) {
  const p01 = phase('P01', 'complete', 'TRC20 Approve 分支已与 Owner 迁移解耦；官方 TRON/TronLink/TronWeb 接口为审查依据');
  const p02 = snap.walletSession
    ? phase('P02', 'complete', snap.sessionSync === true
      ? 'V2.4 Relay 与 V2.5 已对齐同一钱包会话'
      : 'V2.5 会话存在；等待桌面观察同一 WalletConnect pairId')
    : phase('P02', 'ready', '请在 Windows /workflow/ 完成 WalletConnect 或 TronLink 登录');
  const p03 = !snap.walletSession
    ? phase('P03', 'blocked', '需先统一会话')
    : snap.deviceBound
      ? phase('P03', 'complete', 'DeviceApproval 已绑定；Passkey 仅身份层，不能支出')
      : phase('P03', 'complete', '会话已有。Passkey/DeviceApproval 不支出；继续持有人确认 TRC20 计划');
  const p04 = snap.walletConnectCapable
    ? phase('P04', 'complete', 'WalletConnect 可请求 tron_signMessage / tron_signTransaction')
    : snap.walletSession
      ? phase('P04', 'in_progress', '会话可用；仍须验证 WC 签名能力或 TronLink 首次 Approve')
      : phase('P04', 'blocked', '需先完成会话');
  const p05 = snap.planConfirmed
    ? phase('P05', 'complete', '持有人已确认授权计划（首次链上 Approve 不可跳过）')
    : p02.state === 'complete'
      ? phase('P05', 'ready', '展示计划：spender=独立签名器、USDT 额度、收款白名单（服务端约束）')
      : phase('P05', 'blocked', '需先完成会话');
  const p06 = snap.allowanceVerified
    ? phase('P06', 'complete', 'Nile allowance(owner, spender) 已回读且覆盖计划额度')
    : snap.planConfirmed
      ? phase('P06', 'ready', '持有人须在 TronLink 签署 TRC20 approve；服务端回读 Nile')
      : phase('P06', 'blocked', '需先持有人确认计划');
  const p07 = snap.signerReady && snap.policyReady && snap.allowanceVerified
    ? phase('P07', 'complete', '独立签名器 + 服务端策略已接；可 dry-run')
    : snap.allowanceVerified
      ? phase('P07', 'in_progress', '额度已验证；等待 Signer S 与策略门禁')
      : phase('P07', 'blocked', '需先完成链上 Approve 回读');
  const p08 = p07.state === 'complete'
    ? phase('P08', 'ready', '手机可离线：后续 transferFrom 由 Signer S 签名（广播默认关）')
    : phase('P08', 'blocked', '需先完成 Signer 与策略集成');
  const p09 = snap.revokeProbe
    ? phase('P09', 'complete', '已探测 approve(0) / 策略停止（模拟或链上）')
    : p07.state === 'complete'
      ? phase('P09', 'ready', '可探测撤销：USDT approve(spender,0) 或服务端停用计划')
      : phase('P09', 'blocked', '需先具备执行能力');
  const p10 = snap.nileE2eEvidence === true
    ? phase('P10', 'complete', '仅在独立 Nile 证据包写入后标记；本组装器不自动完成')
    : phase('P10', 'blocked', '完整生产验收未宣称');

  const phases = [p01, p02, p03, p04, p05, p06, p07, p08, p09, p10];
  const current = phases.find((p) => p.state !== 'complete') || p10;
  return {
    branch: BRANCH,
    currentPhase: current.id,
    phases,
    spendLayers: SPEND_LAYERS,
    ownerMigrationRequired: OWNER_MIGRATION_REQUIRED,
    HARD_LIMITS,
    PRODUCTION_E2E_SUCCESS: HARD_LIMITS.PRODUCTION_E2E_SUCCESS,
  };
}
