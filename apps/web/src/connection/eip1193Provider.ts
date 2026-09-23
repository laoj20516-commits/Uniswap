/**
 * EIP-1193 / EIP-6963 provider discovery (MetaMask + wagmi injected connector alignment).
 * @see https://eips.ethereum.org/EIPS/eip-1193
 * @see https://eips.ethereum.org/EIPS/eip-6963
 * @see https://github.com/wevm/wagmi/blob/main/packages/core/src/connectors/injected.ts (`unstable_shimAsyncInject`)
 */

export const EIP6963_ANNOUNCE_PROVIDER = 'eip6963:announceProvider'
export const EIP6963_REQUEST_PROVIDER = 'eip6963:requestProvider'
export const ETHEREUM_INITIALIZED_EVENT = 'ethereum#initialized'

/** Default wait aligned with wagmi `unstable_shimAsyncInject` (1000ms). */
export const EIP1193_ASYNC_INJECT_PROBE_MS = 1000

/** True when an EIP-1193 provider is present on `window.ethereum`. */
export function isBrowserEthereumProviderAvailable(): boolean {
  if (typeof window === 'undefined') {
    return false
  }
  return typeof window.ethereum !== 'undefined' && window.ethereum != null
}

/** EIP-6963: ask installed wallets to announce (wagmi injected connector also listens). */
export function requestEip6963Providers(): void {
  if (typeof window === 'undefined') {
    return
  }
  window.dispatchEvent(new Event(EIP6963_REQUEST_PROVIDER))
}

/**
 * Wait for async injection (`ethereum#initialized`) or EIP-6963 announce, up to `timeoutMs`.
 * Resolves `true` when `window.ethereum` becomes available.
 */
export function waitForEip1193Provider(options?: { timeoutMs?: number }): Promise<boolean> {
  const timeoutMs = options?.timeoutMs ?? EIP1193_ASYNC_INJECT_PROBE_MS
  if (typeof window === 'undefined') {
    return Promise.resolve(false)
  }
  if (isBrowserEthereumProviderAvailable()) {
    return Promise.resolve(true)
  }

  return new Promise((resolve) => {
    let settled = false
    const finish = () => {
      if (settled) {
        return
      }
      settled = true
      window.removeEventListener(ETHEREUM_INITIALIZED_EVENT, onProviderSignal)
      window.removeEventListener(EIP6963_ANNOUNCE_PROVIDER, onProviderSignal)
      clearTimeout(timer)
      resolve(isBrowserEthereumProviderAvailable())
    }
    const onProviderSignal = () => finish()

    window.addEventListener(ETHEREUM_INITIALIZED_EVENT, onProviderSignal)
    window.addEventListener(EIP6963_ANNOUNCE_PROVIDER, onProviderSignal)
    requestEip6963Providers()

    const timer = setTimeout(finish, timeoutMs)
  })
}
