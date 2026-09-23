/**
 * WalletConnect HTTP upstream proxy toggles (backend `/api/walletconnect-*`, `/api/web3modal`).
 * Node-safe: only uses {@link nodeProcessEnv} (no platform `env` barrel).
 */
import { isNodeDevelopmentEnv, readProcessEnvVar } from 'utilities/src/environment/nodeProcessEnv'

const WALLETCONNECT_PULSE_PROXY_ENABLED_KEY = 'WALLETCONNECT_PULSE_PROXY_ENABLED'

/**
 * Pulse telemetry proxy. Off in local dev unless `WALLETCONNECT_PULSE_PROXY_ENABLED` is set;
 * production defaults on unless explicitly `0`.
 */
export function isWalletConnectPulseProxyEnabled(): boolean {
  const enabled = readProcessEnvVar(WALLETCONNECT_PULSE_PROXY_ENABLED_KEY)
  if (enabled === '0') {
    return false
  }
  if (isNodeDevelopmentEnv() && enabled == null) {
    return false
  }
  return true
}

/**
 * Verify + Web3Modal are required for first WalletConnect connect (QR modal).
 * Always proxied in development; in production follows {@link isWalletConnectPulseProxyEnabled}.
 */
export function isWalletConnectVerifyWeb3ModalProxyEnabled(): boolean {
  return isNodeDevelopmentEnv() || isWalletConnectPulseProxyEnabled()
}
