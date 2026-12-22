/**
 * U02 TronWallet Adapter + U05 Reown AppKit wiring stubs.
 * Default: disabled until project id / product gates; never implies approval.
 */

export type ConnectSurfaceStatus = {
  tronWalletAdapter: 'STUB_MOCK_DEFAULT' | 'ENABLED'
  reownAppKit: 'DISABLED_UNTIL_PROJECT_ID' | 'ENABLED'
  walletConnectProjectIdConfigured: boolean
}

export function getConnectSurfaceStatus(): ConnectSurfaceStatus {
  const projectId = process.env.SYNCNODE_WALLETCONNECT_PROJECT_ID?.trim() ?? ''
  return {
    tronWalletAdapter: 'STUB_MOCK_DEFAULT',
    reownAppKit: projectId ? 'ENABLED' : 'DISABLED_UNTIL_PROJECT_ID',
    walletConnectProjectIdConfigured: Boolean(projectId),
  }
}

export function describeAdaptersForUi(status: ConnectSurfaceStatus): string {
  return [
    `TronWallet Adapter: ${status.tronWalletAdapter}`,
    `Reown AppKit: ${status.reownAppKit}`,
    status.walletConnectProjectIdConfigured
      ? 'WalletConnect project id present (still not production auth)'
      : 'WalletConnect project id missing — connect UI stays lab/mock',
  ].join(' · ')
}
