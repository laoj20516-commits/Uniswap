/**
 * P2 product gates — Ledger / EVM stay off until an explicit product ticket enables them.
 * Do not import Ledger WebHID or EvmWallet into the Node service path by default.
 */

export function isLedgerSigningEnabled(env = process.env) {
  return env.SYNCNODE_TRONLINK_LEDGER === '1' || env.SYNCNODE_TRONLINK_LEDGER === 'true';
}

export function isEvmWalletEnabled(env = process.env) {
  return env.SYNCNODE_TRONLINK_EVM === '1' || env.SYNCNODE_TRONLINK_EVM === 'true';
}

export function assertLedgerProductGate(env = process.env) {
  if (!isLedgerSigningEnabled(env)) {
    const err = new Error(
      'Ledger signing is gated (P2). Set SYNCNODE_TRONLINK_LEDGER=1 only with DeviceApproval + WebHID host product ticket.',
    );
    err.code = 'PRODUCT_GATE_LEDGER';
    throw err;
  }
}

export function assertEvmProductGate(env = process.env) {
  if (!isEvmWalletEnabled(env)) {
    const err = new Error(
      'EvmWallet path is gated (P2). Set SYNCNODE_TRONLINK_EVM=1 only with an approved EVM product ticket.',
    );
    err.code = 'PRODUCT_GATE_EVM';
    throw err;
  }
}
