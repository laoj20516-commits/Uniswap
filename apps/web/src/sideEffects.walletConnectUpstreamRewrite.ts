import { readReactAppEnvVar } from 'utilities/src/environment'

function getUpstreamOriginRewrites(): ReadonlyArray<{ origin: string; localBase: string }> {
  const rewrites: Array<{ origin: string; localBase: string }> = [
    { origin: 'https://verify.walletconnect.org', localBase: '/api/walletconnect-verify' },
    { origin: 'https://verify.walletconnect.com', localBase: '/api/walletconnect-verify' },
    { origin: 'https://api.web3modal.org', localBase: '/api/web3modal' },
  ]
  if (readReactAppEnvVar('REACT_APP_WALLETCONNECT_PULSE_PROXY_DISABLED') !== '1') {
    rewrites.unshift({ origin: 'https://pulse.walletconnect.org', localBase: '/api/walletconnect-pulse' })
  }
  return rewrites
}

function rewriteWalletConnectUpstreamUrl(url: string): string {
  for (const { origin, localBase } of getUpstreamOriginRewrites()) {
    if (url.startsWith(origin)) {
      return url.replace(origin, localBase)
    }
  }
  return url
}

/**
 * Proxy paths are same-origin relatives (`/api/web3modal/...`). `new URL('/api/...')` throws;
 * `fetch` accepts relative strings and `Request` resolves them against the document base.
 */
function proxiedUrlForFetchInput(originalHref: string, proxied: string): string | URL {
  if (proxied === originalHref) {
    return originalHref
  }
  if (proxied.startsWith('/')) {
    return proxied
  }
  try {
    return new URL(proxied)
  } catch {
    return proxied
  }
}

function rewriteRequestUrl(input: RequestInfo | URL): RequestInfo | URL {
  if (typeof input === 'string') {
    return rewriteWalletConnectUpstreamUrl(input)
  }
  if (input instanceof URL) {
    const href = input.href
    const proxied = rewriteWalletConnectUpstreamUrl(href)
    if (proxied === href) {
      return input
    }
    return proxiedUrlForFetchInput(href, proxied)
  }
  if (typeof Request !== 'undefined' && input instanceof Request && input.url) {
    const proxied = rewriteWalletConnectUpstreamUrl(input.url)
    if (proxied === input.url) {
      return input
    }
    return new Request(proxied, input)
  }
  return input
}

/**
 * Rewrites WalletConnect / Reown upstream HTTP(S) to local backend proxies (same pattern as Pulse).
 * Without this, first wallet connect in constrained networks fails with ERR_CONNECTION_CLOSED on
 * verify.walletconnect.org and Connection request reset on the relay handshake.
 */
export function installWalletConnectUpstreamRequestRewrite(): void {
  if (typeof window === 'undefined') {
    return
  }
  if (readReactAppEnvVar('REACT_APP_WALLETCONNECT_UPSTREAM_PROXY_DISABLED') === '1') {
    return
  }

  if (typeof window.fetch === 'function') {
    const originalFetch = window.fetch.bind(window)
    window.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
      return originalFetch(rewriteRequestUrl(input), init)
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
      if (typeof url === 'string') {
        nextUrl = rewriteWalletConnectUpstreamUrl(url)
      } else if (url instanceof URL) {
        const proxied = rewriteWalletConnectUpstreamUrl(url.href)
        nextUrl = proxied === url.href ? url : proxied
      }
      return originalOpen.call(this, method, nextUrl as string, async ?? true, username ?? null, password ?? null)
    }
  }
}
