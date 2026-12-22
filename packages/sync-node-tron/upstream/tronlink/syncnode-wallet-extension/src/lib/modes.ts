/** Runtime mode — real wallet path never implied by UI alone. */
export type WalletMode = 'MOCK' | 'REAL_CONNECT'

export const BROADCAST_ENABLED = false
export const REAL_WALLET_V3_IMPORT_ALLOWED = false

export function getWalletMode(): WalletMode {
  const raw = (process.env.SYNCNODE_WALLET_MODE ?? 'MOCK').toUpperCase()
  return raw === 'REAL_CONNECT' ? 'REAL_CONNECT' : 'MOCK'
}

export function assertMockOrGated(mode: WalletMode): void {
  if (mode === 'REAL_CONNECT' && !REAL_WALLET_V3_IMPORT_ALLOWED) {
    throw new Error(
      'REAL_CONNECT gated: REAL_WALLET_V3_IMPORT_ALLOWED=false. Use MOCK mode.',
    )
  }
}
