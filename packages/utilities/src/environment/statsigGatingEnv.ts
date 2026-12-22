/**
 * Statsig / gating env toggles (frontend). Node-safe: uses {@link readReactAppEnvVar} + {@link readProcessEnvVar}.
 *
 * Mirrors backend `GATING_USE_LOCAL` and production gateway at
 * `gating.interface.gateway.uniswap.org/v1/statsig-proxy`.
 */
import { readProcessEnvVar } from 'utilities/src/environment/nodeProcessEnv'
import { readReactAppEnvVar } from 'utilities/src/environment/reactAppRuntimeEnv'
import { isLoopbackHttpOrigin } from 'utilities/src/format/isLoopbackHttpOrigin'

export const REACT_APP_GATING_USE_LOCAL_KEY = 'REACT_APP_GATING_USE_LOCAL'
export const REACT_APP_STATSIG_DISABLED_KEY = 'REACT_APP_STATSIG_DISABLED'
export const GATING_USE_LOCAL_KEY = 'GATING_USE_LOCAL'

export const PRODUCTION_STATSIG_GATING_GATEWAY_HOST = 'gating.interface.gateway.uniswap.org'
export const LOCAL_GATING_API_MOUNT = '/api/gating'
export const LOCAL_STATSIG_PROXY_MOUNT = '/v1/statsig-proxy'

function parseEnvBoolean(value: string | undefined): boolean | undefined {
  if (value == null) {
    return undefined
  }
  const v = value.trim().toLowerCase()
  if (v === '1' || v === 'true' || v === 'yes') {
    return true
  }
  if (v === '0' || v === 'false' || v === 'no') {
    return false
  }
  return undefined
}

/** `REACT_APP_STATSIG_DISABLED=true` — no Statsig network (local mocks / FEATURE_FLAG_* only). */
export function isReactAppStatsigDisabled(): boolean {
  return readReactAppEnvVar(REACT_APP_STATSIG_DISABLED_KEY)?.toLowerCase() === 'true'
}

/** Frontend local gating toggle; `undefined` when unset. */
export function readReactAppGatingUseLocal(): boolean | undefined {
  return parseEnvBoolean(readReactAppEnvVar(REACT_APP_GATING_USE_LOCAL_KEY))
}

/** Backend `GATING_USE_LOCAL`; `undefined` when unset. */
export function readGatingUseLocal(): boolean | undefined {
  return parseEnvBoolean(readProcessEnvVar(GATING_USE_LOCAL_KEY))
}

export function isReactAppGatingUseLocalEnabled(): boolean {
  return readReactAppGatingUseLocal() === true
}

export function isReactAppGatingUseLocalExplicitlyDisabled(): boolean {
  return readReactAppGatingUseLocal() === false
}

export function isProductionStatsigGatingProxyUrl(proxyUrl: string): boolean {
  return proxyUrl.includes(PRODUCTION_STATSIG_GATING_GATEWAY_HOST)
}

export function isRelativeLocalStatsigProxyMount(proxyUrl: string): boolean {
  const trimmed = proxyUrl.trim()
  return trimmed.endsWith(LOCAL_STATSIG_PROXY_MOUNT) || trimmed.includes(LOCAL_GATING_API_MOUNT)
}

/**
 * True when the app should bootstrap Statsig from the local backend (`statsig.ts`) instead of
 * the official SDK network loop to Cloudflare / Statsig cloud.
 */
export function isLocalStatsigBackendMode(statsigProxyUrl: string | undefined): boolean {
  if (isReactAppStatsigDisabled()) {
    return false
  }

  const proxy = (statsigProxyUrl ?? '').trim()
  if (!proxy) {
    return false
  }

  if (isProductionStatsigGatingProxyUrl(proxy)) {
    return false
  }

  if (isReactAppGatingUseLocalExplicitlyDisabled()) {
    return false
  }
  if (isReactAppGatingUseLocalEnabled()) {
    return true
  }

  if (proxy.includes(LOCAL_GATING_API_MOUNT)) {
    return false
  }

  if (isRelativeLocalStatsigProxyMount(proxy)) {
    return true
  }

  try {
    const origin = new URL(proxy).origin
    return isLoopbackHttpOrigin(origin)
  } catch {
    return false
  }
}
