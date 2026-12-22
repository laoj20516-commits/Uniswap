import { readReactAppEnvVar } from 'utilities/src/environment/reactAppRuntimeEnv'

const PULSE_ORIGIN = 'https://pulse.walletconnect.org'
const LOCAL_PULSE_BASE = '/api/walletconnect-pulse'

/**
 * Rewrites WalletConnect Pulse telemetry to the local backend proxy (`/api/walletconnect-pulse`),
 * avoiding direct DNS to `pulse.walletconnect.org` in constrained networks.
 *
 * Exported for unit tests only; production entry still invokes this from `sideEffects.ts`.
 */
export function installWalletConnectPulseRequestRewrite(): void {
  if (typeof window === 'undefined') {
    return
  }
  if (readReactAppEnvVar('REACT_APP_WALLETCONNECT_PULSE_PROXY_DISABLED') === '1') {
    return
  }

  if (typeof window.fetch === 'function') {
    const originalFetch = window.fetch.bind(window)
    window.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
      if (typeof input === 'string' && input.startsWith(PULSE_ORIGIN)) {
        return originalFetch(input.replace(PULSE_ORIGIN, LOCAL_PULSE_BASE), init)
      }
      if (input instanceof URL && input.origin === PULSE_ORIGIN) {
        return originalFetch(input.href.replace(PULSE_ORIGIN, LOCAL_PULSE_BASE), init)
      }
      if (typeof Request !== 'undefined' && input instanceof Request && input.url.startsWith(PULSE_ORIGIN)) {
        const proxiedUrl = input.url.replace(PULSE_ORIGIN, LOCAL_PULSE_BASE)
        const proxiedRequest = new Request(proxiedUrl, input)
        return originalFetch(proxiedRequest, init)
      }
      return originalFetch(input, init)
    }) as typeof window.fetch
  }

  if (typeof XMLHttpRequest !== 'undefined') {
    const originalOpen = XMLHttpRequest.prototype.open
    XMLHttpRequest.prototype.open = function (
      method: string,
      url: string | URL,
      async?: boolean,
      username?: string | null,
      password?: string | null,
    ): void {
      let nextUrl = url
      if (typeof url === 'string' && url.startsWith(PULSE_ORIGIN)) {
        nextUrl = url.replace(PULSE_ORIGIN, LOCAL_PULSE_BASE)
      } else if (url instanceof URL && url.origin === PULSE_ORIGIN) {
        nextUrl = url.href.replace(PULSE_ORIGIN, LOCAL_PULSE_BASE)
      }
      return originalOpen.call(this, method, nextUrl as string, async ?? true, username ?? null, password ?? null)
    }
  }
}
