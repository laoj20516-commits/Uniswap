/**
 * SyncNode V2.5 desktop independent authorization — module map.
 * Does not add a fifth process. Each entry points at existing V2.4/V2.5 sources.
 * imToken is discovery-only until a dedicated adapter exists.
 */

export const DESKTOP_GOAL = 'DESKTOP_INDEPENDENT_AUTH_AND_EXECUTE';

export const DESKTOP_STEPS = Object.freeze([
  {
    id: 'connect_phone_wallet',
    title: '连接手机钱包',
    summary: '服务端 WalletConnect 出码 → 手机扫码授权 → 桌面 Owner 会话 → 读地址/资产/网络',
  },
  {
    id: 'edit_plan_on_desktop',
    title: '服务端提前编辑交易',
    summary: '桌面配置 Owner/Active 计划、独立签名器、TRC20 USDT、额度与有效期',
  },
  {
    id: 'grant_desktop_signer',
    title: '建立桌面端签名能力',
    summary: '持有人授予链上 Active 权限；服务端验证授权与独立签名器能力',
  },
  {
    id: 'desktop_independent_execute',
    title: '桌面端独立执行',
    summary: '策略内自动编辑、核验、签名、广播（默认关）、回读与审计',
  },
  {
    id: 'phone_offline',
    title: '手机离线运行',
    summary: '授权生效后手机可退出；Windows 在授权范围内独立执行，无需逐笔手机确认',
  },
]);

/** @type {readonly { id: string, title: string, implements: string, source: string, status: 'wired'|'partial'|'not_wired' }[]} */
export const DESKTOP_MODULES = Object.freeze([
  {
    id: 'WalletConnect',
    title: 'WalletConnect',
    implements: '扫码连接、服务端 SignClient 会话',
    source: 'automation/r566/walletconnect-server-pair.mjs + web/v25/walletconnect.mjs + web/pwa/wc-nile-app.js',
    status: 'wired',
  },
  {
    id: 'WalletAdapter',
    title: 'Wallet Adapter',
    implements: 'TronLink Provider；WalletConnect Nile；imToken 仅 TIP-6963 发现槽',
    source: 'web/v25/tronlink.mjs + web/v25/walletconnect.mjs + sync-node-nile-orchestrator/src/wallet/discovery.mjs',
    status: 'partial',
  },
  {
    id: 'AccountReader',
    title: 'Account Reader',
    implements: '地址、余额、Owner/Active 权限（Nile 只读）',
    source: 'GET /api/account + GET /api/r565/nile-account + services.readAccount',
    status: 'wired',
  },
  {
    id: 'TransactionBuilder',
    title: 'Transaction Builder',
    implements: '提前编辑权限变更与 USDT 计划',
    source: 'POST /api/workflows (engine.prepareActivation) + unified-workflow',
    status: 'wired',
  },
  {
    id: 'AuthorizationManager',
    title: 'Authorization Manager',
    implements: '授权范围、有效期、DeviceApproval、登录验签',
    source: 'R5.35 unified + /api/session + automation/r548',
    status: 'wired',
  },
  {
    id: 'LocalKeyVault',
    title: 'Local KeyVault',
    implements: 'PASSWORD_V1 本地加密托管（明文不落盘）',
    source: 'sync-node-tron/.../owner-key-vault.mjs + POST /api/owner-vault/password/unlock',
    status: 'wired',
  },
  {
    id: 'IndependentSigner',
    title: 'Independent Signer',
    implements: '已授权交易由 Signer S 签名；须 assertSignerActivationProof',
    source: 'automation/r565/signer-activation.mjs + local signer adapters',
    status: 'wired',
  },
  {
    id: 'PolicyEngine',
    title: 'Policy Engine',
    implements: '金额、地址、次数、fee_limit；Nile-only',
    source: 'unified-workflow/policy.mjs + automation/r562/plan-check.mjs + r565/gate.mjs',
    status: 'wired',
  },
  {
    id: 'TransactionRelay',
    title: 'Transaction Relay',
    implements: '已签名交易广播（默认关闭）',
    source: 'engine execute/broadcast + V25_ALLOW_BROADCAST',
    status: 'partial',
  },
  {
    id: 'AuditEngine',
    title: 'Audit Engine',
    implements: '链上回读与证据 JSON（不宣称 PRODUCTION_E2E_SUCCESS）',
    source: 'engine reconcile + r549 confirm-receipt + workflow evidence',
    status: 'wired',
  },
  {
    id: 'ApprovalRobot',
    title: 'Approval Robot',
    implements: '自动核验与调度；无授权则 OWNER_AUTHORIZATION_REQUIRED',
    source: 'automation/r562',
    status: 'wired',
  },
  {
    id: 'DesktopUI',
    title: 'Desktop UI',
    implements: 'Windows V2.5 /workflow/ 统一管理',
    source: 'web/v25/index.html + web/v25/app.mjs',
    status: 'wired',
  },
  {
    id: 'DockerTest',
    title: 'Docker Test',
    implements: '隔离模拟（≠ Nile 验收）',
    source: 'automation/r562/docker',
    status: 'partial',
  },
  {
    id: 'ProductionAPI',
    title: 'Production API',
    implements: 'V2.5 HTTPS 接口 + 本流水线状态',
    source: 'server/v25-workflow.mjs + GET /api/v25/desktop-pipeline',
    status: 'wired',
  },
]);

export function listDesktopModules() {
  return DESKTOP_MODULES.map((m) => ({ ...m }));
}

export function listDesktopSteps() {
  return DESKTOP_STEPS.map((s) => ({ ...s }));
}
