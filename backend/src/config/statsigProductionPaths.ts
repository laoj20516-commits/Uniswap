/**
 * Statsig / gating path contract aligned with production (app.uniswap.org) and local backend mounts.
 *
 * Production browser (no override): `https://gating.interface.gateway.uniswap.org/v1/statsig-proxy/*`
 * Local production-parity: `/api/gating/*` → backend → same upstream prefix.
 *
 * `sdk-config` exists only on local `/v1/statsig-proxy` (backend statsig.ts), not on production gateway.
 */
export const PRODUCTION_GATING_GATEWAY_HOST = 'gating.interface.gateway.uniswap.org'

export const PRODUCTION_STATSIG_PROXY_UPSTREAM_PREFIX = '/v1/statsig-proxy'

export const PRODUCTION_GATING_GATEWAY_BASE = `https://${PRODUCTION_GATING_GATEWAY_HOST}${PRODUCTION_STATSIG_PROXY_UPSTREAM_PREFIX}`

/** Browser → backend cloudflareGatewayProxy (see `.env.defaults` STATSIG_PROXY_URL_OVERRIDE=/api/gating). */
export const LOCAL_GATING_API_MOUNT = '/api/gating'

/** Local FEATURE_FLAG_* router; unused when frontend override is `/api/gating`. */
export const LOCAL_STATSIG_ROUTER_MOUNT = '/v1/statsig-proxy'

/** Statsig JS SDK endpoints used against production gateway (POST). */
export const STATSIG_SDK_ENDPOINTS = {
  initialize: 'initialize',
  checkGate: 'check_gate',
  getExperiment: 'get_experiment',
  getDynamicConfig: 'get_dynamic_config',
} as const

export type StatsigSdkEndpoint = (typeof STATSIG_SDK_ENDPOINTS)[keyof typeof STATSIG_SDK_ENDPOINTS]

export const STATSIG_SDK_TYPE_REACT_CLIENT = 'react-client'

export function isProductionGatingProxyOverride(override: string): boolean {
  const trimmed = override.trim()
  if (!trimmed) {
    return false
  }
  return (
    trimmed.includes(LOCAL_GATING_API_MOUNT) || trimmed.includes(PRODUCTION_GATING_GATEWAY_HOST)
  )
}

export function localGatingApiPath(endpoint: StatsigSdkEndpoint): string {
  return `${LOCAL_GATING_API_MOUNT}/${endpoint}`
}

export function productionGatingUpstreamPath(endpoint: StatsigSdkEndpoint): string {
  return `${PRODUCTION_STATSIG_PROXY_UPSTREAM_PREFIX}/${endpoint}`
}

export function resolveStatsigClientSdkKeyFromEnv(): string {
  return process.env.REACT_APP_STATSIG_API_KEY?.trim() || process.env.STATSIG_API_KEY?.trim() || ''
}

/**
 * When true, `/api/gating` is served by backend `statsig.ts` instead of Cloudflare Gateway.
 * Unset: `/api/gating` override → upstream Gateway (production parity); `/v1/statsig-proxy` → local in development.
 */
export function isGatingUseLocal(): boolean {
  const raw = (process.env.GATING_USE_LOCAL ?? '').trim().toLowerCase()
  if (['1', 'true', 'yes'].includes(raw)) {
    return true
  }
  if (['0', 'false', 'no'].includes(raw)) {
    return false
  }
  const override =
    process.env.REACT_APP_STATSIG_PROXY_URL_OVERRIDE?.trim() ||
    process.env.STATSIG_PROXY_URL_OVERRIDE?.trim() ||
    ''
  if (isProductionGatingProxyOverride(override)) {
    return false
  }
  return process.env.NODE_ENV === 'development'
}
