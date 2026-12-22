/**
 * Authority layers for TRON Delegated Execution.
 * Passkey ≠ TRC20 Approve ≠ Independent Signer. None may substitute another.
 */

export const BRANCH = 'TRON_DELEGATED_EXECUTION';

/** Official Nile USDT (hex41), same pin as unified-workflow policy. */
export const NILE_USDT_HEX41 = '41eca9bc828a3005b9a3b909f2cc5c2a54794de05f';
export const NILE_NETWORK = 'nile';
export const NILE_CHAIN_ID = 3448148188;
export const NILE_TRONSCAN = 'https://nile.tronscan.org';
export const TRON_DOCS = {
  developers: 'https://developers.tron.network/',
  tronweb: 'https://github.com/tronprotocol/tronweb',
  walletCli: 'https://github.com/tronprotocol/wallet-cli',
  walletAdapter: 'https://github.com/tronweb3/tronwallet-adapter',
  tronlink: 'https://docs.tronlink.org/',
  nileScan: NILE_TRONSCAN,
};

export const SPEND_LAYERS = Object.freeze({
  Passkey: { canSpendToken: false, role: '业务身份认证' },
  DeviceApproval: { canSpendToken: false, role: '设备认证与授权计划绑定' },
  WalletConnect: { canSpendToken: false, role: '钱包连接及签名请求' },
  TronLinkUnlock: { canSpendToken: false, role: '钱包解锁 / 首次链上授权签名入口' },
  Trc20Approve: { canSpendToken: true, role: '链上代币支出授权（额度内）' },
  IndependentSigner: { canSpendToken: true, role: '对自身发起的交易签名' },
  ApproveAndSigner: { canSpendToken: true, role: 'Approve + Signer 同时满足时执行' },
});

export const OWNER_MIGRATION_REQUIRED = Object.freeze({
  exportV3Keystore: false,
  recoverOwnerPrivateKey: false,
  ownerKeyVault: false,
  mutateAccountPermission: false,
  addActive3: false,
  ictrlNavigation: false,
});

export const HARD_LIMITS = Object.freeze({
  firstOnChainApproveWithoutHolder: false,
  permanentIrrevocableApprove: false,
  policyEqualsContractConstraint: false,
  PRODUCTION_E2E_SUCCESS: false,
});

export function canIndependentlySpend(layers = {}) {
  return layers.trc20Approve === true && layers.independentSigner === true;
}

export function assertNotOwnerMigrationPath(flags = {}) {
  const hits = Object.entries(OWNER_MIGRATION_REQUIRED)
    .filter(([key]) => flags[key] === true)
    .map(([key]) => key);
  if (hits.length) {
    const error = new Error('DELEGATED_PATH_REJECTS_OWNER_MIGRATION');
    error.code = 'DELEGATED_PATH_REJECTS_OWNER_MIGRATION';
    error.hits = hits;
    throw error;
  }
}
