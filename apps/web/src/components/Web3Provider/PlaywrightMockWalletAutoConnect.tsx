/**
 * Formerly: silent `wagmi connect()` for the Anvil mock connector when the URL omitted
 * `eagerlyConnect=false`. That diverged from production (land disconnected → Connect →
 * WalletModal) and re-connected immediately after Disconnect (`isConnected` → effect).
 *
 * Production closed loop is mandatory: harness uses `eagerlyConnect=false` +
 * {@link connectMockWalletViaModal}. This component is intentionally a no-op.
 */
export function PlaywrightMockWalletAutoConnect(): null {
  return null
}
