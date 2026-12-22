/**
 * Etherscan API V2 helpers (unified multichain).
 *
 * Upstream `UniverseChainInfo.explorer` is `{ name, url }` only — no `apiURL`.
 * Local wallet ABI decode and backend scripts call V2 directly with `chainid`
 * (`EtherscanV2AbiFetcher` / `queryTokenFromEtherscan.mjs`).
 *
 * @see https://docs.etherscan.io/v2-migration
 */

export const ETHERSCAN_V2_API_BASE = 'https://api.etherscan.io/v2/api'

export type EtherscanV2QueryParams = {
  chainId: number
  module: string
  action: string
  apiKey?: string
  /** Extra query fields (e.g. address, contractaddress). */
  params?: Record<string, string>
}

/** Build a full Etherscan V2 GET URL. */
export function buildEtherscanV2ApiUrl({
  chainId,
  module,
  action,
  apiKey,
  params,
}: EtherscanV2QueryParams): string {
  const url = new URL(ETHERSCAN_V2_API_BASE)
  url.searchParams.set('chainid', String(chainId))
  url.searchParams.set('module', module)
  url.searchParams.set('action', action)
  if (params) {
    for (const [key, value] of Object.entries(params)) {
      if (value !== '') {
        url.searchParams.set(key, value)
      }
    }
  }
  if (apiKey) {
    url.searchParams.set('apikey', apiKey)
  }
  return url.toString()
}

export function buildEtherscanV2GetAbiUrl(
  chainId: number,
  address: string,
  apiKey?: string,
): string {
  return buildEtherscanV2ApiUrl({
    chainId,
    module: 'contract',
    action: 'getabi',
    apiKey,
    params: { address },
  })
}
