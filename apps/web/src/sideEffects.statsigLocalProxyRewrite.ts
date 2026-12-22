import {
  isReactAppGatingUseLocalEnabled,
  isReactAppStatsigDisabled,
  LOCAL_STATSIG_PROXY_MOUNT,
} from 'utilities/src/environment/statsigGatingEnv'
import { isNodeDevelopmentEnv } from 'utilities/src/environment/nodeProcessEnv'
import { readReactAppEnvVar } from 'utilities/src/environment/reactAppRuntimeEnv'

const LOCAL_STATSIG_PROXY_BASE = LOCAL_STATSIG_PROXY_MOUNT

/** Default Statsig JS client hosts (see `@statsig/client-core` NetworkDefault). */
const STATSIG_CLOUD_ORIGINS = [
  'https://prodregistryv2.org',
  'https://featureassets.org',
  'https://featuregates.org',
  'https://api.statsigcdn.com',
  'https://statsigapi.net',
] as const

function shouldInstallStatsigCloudRequestRewrite(): boolean {
  if (!isNodeDevelopmentEnv()) {
    return false
  }
  if (isReactAppStatsigDisabled()) {
    return false
  }
  if (readReactAppEnvVar('REACT_APP_STATSIG_CLOUD_REWRITE_DISABLED') === '1') {
    return false
  }
  if (isReactAppGatingUseLocalEnabled()) {
    return true
  }
  const proxyOverride = readReactAppEnvVar('REACT_APP_STATSIG_PROXY_URL_OVERRIDE')?.trim() ?? ''
  return proxyOverride.includes(LOCAL_STATSIG_PROXY_MOUNT)
}

/**
 * Rewrites stray Statsig cloud requests to the local backend proxy (`/v1/statsig-proxy`),
 * e.g. when bootstrap falls back to the official SDK or a client leaks `rgstr` / `initialize` hosts.
 *
 * Exported for unit tests only; production entry still invokes this from `sideEffects.ts`.
 */
export function rewriteStatsigCloudRequestUrl(url: string): string | undefined {
  for (const origin of STATSIG_CLOUD_ORIGINS) {
    if (!url.startsWith(origin)) {
      continue
    }
    const suffix = url.slice(origin.length)
    if (suffix.startsWith('/v1/')) {
      return `${LOCAL_STATSIG_PROXY_BASE}${suffix.slice(3)}`
    }
    return `${LOCAL_STATSIG_PROXY_BASE}${suffix}`
  }
  return undefined
}

export function installStatsigCloudRequestRewrite(): void {
  if (typeof window === 'undefined') {
    return
  }
  if (!shouldInstallStatsigCloudRequestRewrite()) {
    return
  }

  if (typeof window.fetch === 'function') {
    const originalFetch = window.fetch.bind(window)
    window.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
      const resolveUrl = (): string | undefined => {
        if (typeof input === 'string') {
          return input
        }
        if (input instanceof URL) {
          return input.href
        }
        if (typeof Request !== 'undefined' && input instanceof Request) {
          return input.url
        }
        return undefined
      }

      const url = resolveUrl()
      if (url) {
        const proxiedUrl = rewriteStatsigCloudRequestUrl(url)
        if (proxiedUrl) {
          if (typeof input === 'string') {
            return originalFetch(proxiedUrl, init)
          }
          if (input instanceof URL) {
            return originalFetch(proxiedUrl, init)
          }
          if (typeof Request !== 'undefined' && input instanceof Request) {
            // Rebuild Request at proxied URL. Passing a Request as RequestInit enumerates
            // `body` as ReadableStream and fails in Chromium without duplex:'half'.
            const rewrittenInit: RequestInit & { duplex?: 'half' } = {
              method: input.method,
              headers: input.headers,
              body: input.body,
              mode: input.mode,
              credentials: input.credentials,
              cache: input.cache,
              redirect: input.redirect,
              referrer: input.referrer,
              integrity: input.integrity,
              keepalive: input.keepalive,
              signal: input.signal,
            }
            if (
              typeof ReadableStream !== 'undefined' &&
              input.body instanceof ReadableStream
            ) {
              rewrittenInit.duplex = 'half'
            }
            return originalFetch(new Request(proxiedUrl, rewrittenInit), init)
          }
        }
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
      if (typeof url === 'string') {
        const proxied = rewriteStatsigCloudRequestUrl(url)
        if (proxied) {
          nextUrl = proxied
        }
      } else if (url instanceof URL) {
        const proxied = rewriteStatsigCloudRequestUrl(url.href)
        if (proxied) {
          nextUrl = proxied
        }
      }
      return originalOpen.call(this, method, nextUrl as string, async ?? true, username ?? null, password ?? null)
    }
  }
}
