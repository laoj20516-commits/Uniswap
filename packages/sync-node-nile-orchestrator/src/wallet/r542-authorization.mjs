import { PINNED_PROBE } from './pinned-evidence.mjs';

/**
 * R5.42 first-run stages. Checklist only — does not perform KeyVault/crypto or chain writes.
 * Completing a stage requires explicit host evidence; loading capability JSON never auto-completes
 * KeyVault / Active / USDT production gates.
 */
export const R542_STAGES = Object.freeze([
  Object.freeze({ id: 'wizard-open', title: '打开 SyncNode 首次授权向导', host: 'syncnode' }),
  Object.freeze({ id: 'connect-tronlink', title: '连接 TronLink（TIP-6963 / eth_requestAccounts）', host: 'tronlink' }),
  Object.freeze({ id: 'unlock-wallet', title: '持有人输入钱包解锁口令（官方 UI）', host: 'tronlink' }),
  Object.freeze({ id: 'official-identity', title: '完成 TronLink 官方身份验证', host: 'tronlink' }),
  Object.freeze({ id: 'export-v3', title: '授权导出加密 V3 Keystore', host: 'tronlink' }),
  Object.freeze({ id: 'handoff-windows', title: '加密交接至 Windows', host: 'syncnode' }),
  Object.freeze({ id: 'verify-keystore', title: '验证 Keystore 解密口令及 MAC', host: 'windows' }),
  Object.freeze({ id: 'recover-address', title: '恢复钱包地址', host: 'windows' }),
  Object.freeze({ id: 'assert-wallet-a', title: '验证地址等于钱包 A', host: 'windows' }),
  Object.freeze({ id: 'read-owner-permission', title: '核对链上 Owner 权限', host: 'nile-readonly' }),
  Object.freeze({ id: 'init-owner-keyvault', title: '初始化本地 Owner KeyVault', host: 'windows' }),
  Object.freeze({ id: 'vault-roundtrip', title: '加密读回与签名能力验证', host: 'windows' }),
  Object.freeze({ id: 'configure-signer-s', title: '配置 Independent Signer S', host: 'windows' }),
  Object.freeze({ id: 'approve-active', title: '持有人批准 Active 权限更新', host: 'owner-sign' }),
  Object.freeze({ id: 'permission-readback', title: 'Nile 链上权限回读（真实 permission_id）', host: 'nile' }),
  Object.freeze({ id: 'daily-mode', title: '进入日常一键交易模式', host: 'syncnode' }),
]);

const STAGE_IDS = new Set(R542_STAGES.map(s => s.id));
const TERMINAL_OK = new Set(['completed']);

export class R542AuthorizationEngine {
  #stages = new Map();
  #ownerBase58;
  #adapterSnapshot = null;
  #flags;

  constructor({
    ownerBase58 = PINNED_PROBE.ownerBase58,
    adapterSnapshot = null,
    production = null,
  } = {}) {
    this.#ownerBase58 = ownerBase58;
    this.#adapterSnapshot = adapterSnapshot;
    this.#flags = {
      ownerKeyVaultReady: production?.ownerKeyVaultReady === true,
      independentSignerReady: production?.independentSignerReady === true,
      activePermissionOnChain: production?.activePermissionOnChain === true,
      deviceApprovalWired: production?.deviceApprovalWired === true,
      realSignatureVerified: production?.realSignatureVerified === true,
      realBroadcastVerified: production?.realBroadcastVerified === true,
    };
    for (const s of R542_STAGES) {
      this.#stages.set(s.id, { id: s.id, status: 'pending', evidence: null, at: null });
    }
    this.#seedFromAdapter();
  }

  #seedFromAdapter() {
    const snap = this.#adapterSnapshot;
    if (!snap) return;
    if (snap.connectVerified) {
      this.#mark('connect-tronlink', 'completed', 'pinned evidence: rpc.eth_requestAccounts verified (historical)');
    }
    if (snap.genesisReadVerified) {
      // Informational only — not a first-run stage id; keep for audit via snapshot
    }
  }

  #mark(id, status, evidence, at = Date.now()) {
    if (!STAGE_IDS.has(id)) throw Error(`Unknown stage ${id}`);
    if (!['pending', 'ready', 'blocked', 'completed', 'failed'].includes(status)) throw Error('Invalid stage status');
    if ((status === 'completed' || status === 'failed') && (typeof evidence !== 'string' || !evidence.trim())) {
      throw Error('Evidence required for completed/failed');
    }
    this.#stages.set(id, { id, status, evidence: evidence ?? null, at });
  }

  complete(id, evidence) { this.#mark(id, 'completed', evidence); return this.status(); }
  fail(id, evidence) { this.#mark(id, 'failed', evidence); return this.status(); }
  block(id, evidence) { this.#mark(id, 'blocked', evidence); return this.status(); }
  ready(id, evidence = null) { this.#mark(id, 'ready', evidence); return this.status(); }

  setProductionFlags(flags = {}) {
    this.#flags = { ...this.#flags, ...Object.fromEntries(
      Object.entries(flags).filter(([, v]) => typeof v === 'boolean'),
    ) };
    return this.status();
  }

  assertWalletA(address) {
    if (address !== this.#ownerBase58) throw Error(`OWNER_MISMATCH: ${address} !== ${this.#ownerBase58}`);
    this.complete('assert-wallet-a', `address matches pinned wallet A ${this.#ownerBase58}`);
    return true;
  }

  /** Daily one-click is closed until every production flag is true AND prior stages completed. */
  dailyModeAllowed() {
    const required = [
      'connect-tronlink', 'verify-keystore', 'recover-address', 'assert-wallet-a',
      'read-owner-permission', 'init-owner-keyvault', 'vault-roundtrip',
      'configure-signer-s', 'approve-active', 'permission-readback',
    ];
    for (const id of required) {
      if (!TERMINAL_OK.has(this.#stages.get(id).status)) return false;
    }
    return this.#flags.ownerKeyVaultReady
      && this.#flags.independentSignerReady
      && this.#flags.activePermissionOnChain
      && this.#flags.deviceApprovalWired
      && this.#flags.realSignatureVerified;
  }

  openDailyMode(evidence) {
    if (!this.dailyModeAllowed()) {
      throw Error('DAILY_MODE_BLOCKED: production first-run gates incomplete (KeyVault / Active / DeviceApproval / real signature)');
    }
    this.complete('daily-mode', evidence);
    return this.status();
  }

  status() {
    const stages = R542_STAGES.map(s => ({ ...s, ...this.#stages.get(s.id) }));
    return Object.freeze({
      schema: 1,
      kind: 'syncnode-r542-authorization',
      ownerBase58: this.#ownerBase58,
      productionFlags: Object.freeze({ ...this.#flags }),
      adapterSnapshot: this.#adapterSnapshot ? Object.freeze({ ...this.#adapterSnapshot }) : null,
      stages: Object.freeze(stages),
      dailyModeAllowed: this.dailyModeAllowed(),
      note: 'Capability evidence alone never sets KeyVault/Active/USDT production flags.',
    });
  }
}
