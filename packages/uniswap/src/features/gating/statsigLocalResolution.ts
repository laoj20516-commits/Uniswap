import { LOCAL_STATSIG_CLIENT_SDK_KEY } from 'uniswap/src/features/gating/constants'
import {
  isLocalStatsigBackendMode,
  isProductionStatsigGatingProxyUrl,
  LOCAL_GATING_API_MOUNT,
  LOCAL_STATSIG_PROXY_MOUNT,
} from 'utilities/src/environment/statsigGatingEnv'
import { isLoopbackHttpOrigin } from 'utilities/src/format/isLoopbackHttpOrigin'

function isLocalStatsigProxyPath(proxyOverride: string): boolean {
  if (!proxyOverride || isProductionStatsigGatingProxyUrl(proxyOverride)) {
    return false
  }
  return (
    proxyOverride.includes('localhost') ||
    proxyOverride.includes('127.0.0.1') ||
    proxyOverride.endsWith(LOCAL_STATSIG_PROXY_MOUNT) ||
    (proxyOverride.includes(LOCAL_GATING_API_MOUNT) && isLocalStatsigBackendMode(proxyOverride))
  )
}

/**
 * Resolves Statsig client SDK key for `config.statsigApiKey`.
 * With no real API key, local dev must use {@link LOCAL_STATSIG_CLIENT_SDK_KEY} when proxy or backend targets loopback / `.../v1/statsig-proxy` (matches `config.ts` rules).
 * Production-shaped gating (`/api/gating` → Cloudflare gateway) requires an explicit Client SDK Key from Statsig console.
 */
export function resolveStatsigApiKeyFromInputs(input: {
  explicitApiKey: string
  proxyOverride: string
  backendBase: string
}): string {
  if (input.explicitApiKey) {
    return input.explicitApiKey
  }
  if (isLocalStatsigProxyPath(input.proxyOverride)) {
    return LOCAL_STATSIG_CLIENT_SDK_KEY
  }
  const { backendBase } = input
  const trimmed = backendBase.replace(/\/$/, '')
  const isLocalBackend = backendBase.length > 0 && isLoopbackHttpOrigin(trimmed)
  // Empty proxyOverride + loopback backend: legacy local `/v1/statsig-proxy` default (see config.ts).
  if (!input.proxyOverride && isLocalBackend) {
    return LOCAL_STATSIG_CLIENT_SDK_KEY
  }
  return ''
}
