import { LOCAL_STATSIG_CLIENT_SDK_KEY } from 'uniswap/src/features/gating/constants'
import { isLoopbackHttpOrigin } from 'uniswap/src/utils/isLoopbackHttpOrigin'

/**
 * Resolves Statsig client SDK key for `config.statsigApiKey`.
 * With no real API key, local dev must use {@link LOCAL_STATSIG_CLIENT_SDK_KEY} when proxy or backend targets loopback / `.../v1/statsig-proxy` (matches `config.ts` rules).
 */
export function resolveStatsigApiKeyFromInputs(input: {
  explicitApiKey: string
  proxyOverride: string
  backendBase: string
}): string {
  if (input.explicitApiKey) {
    return input.explicitApiKey
  }
  const { proxyOverride } = input
  const isLocalProxy =
    Boolean(proxyOverride) &&
    (proxyOverride.includes('localhost') || proxyOverride.endsWith('/v1/statsig-proxy'))
  if (isLocalProxy) {
    return LOCAL_STATSIG_CLIENT_SDK_KEY
  }
  const { backendBase } = input
  const trimmed = backendBase.replace(/\/$/, '')
  const isLocalBackend = backendBase.length > 0 && isLoopbackHttpOrigin(trimmed)
  return isLocalBackend ? LOCAL_STATSIG_CLIENT_SDK_KEY : ''
}
