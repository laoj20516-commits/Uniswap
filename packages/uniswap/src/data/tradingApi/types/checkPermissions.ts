export type CheckPermissionsRequest = {
  chainId: number
  walletAddress: string
  tokens?: string[]
}

export type CheckPermissionsResult = {
  token: string
  isPermissioned: boolean
  adapterAddress?: string | null
  isAllowed?: boolean
  kycUrl?: string | null
}

export type CheckPermissionsResponse = {
  requestId: string
  results: CheckPermissionsResult[]
}

/** Trading API header value for permissioned-pool routing (upstream Universal Router 2.2.0). */
export const UNIVERSAL_ROUTER_VERSION_PERMISSIONED = '2.2.0' as const

export type TradingApiUniversalRouterVersion = '1.2' | '2.0' | typeof UNIVERSAL_ROUTER_VERSION_PERMISSIONED
