import { CHAIN_META_BY_CHAIN } from '../../../types/chainInfo.types.js'
import { Chain } from '../../../types/chain.js'

/** Explore URL slug → GraphQL `Chain` (urlParam is lowercase; not `urlParam.toUpperCase()`). */
const URL_PARAM_TO_GRAPHQL_CHAIN = new Map<string, Chain>(
  Object.entries(CHAIN_META_BY_CHAIN).flatMap(([chainKey, meta]) => {
    const urlParam = meta?.urlParam
    return urlParam ? [[urlParam, chainKey as Chain] as const] : []
  }),
)

// Frontend Unichain Sepolia urlParam; GraphQL enum is ASTROCHAIN_SEPOLIA.
URL_PARAM_TO_GRAPHQL_CHAIN.set('unichain_sepolia', Chain.AstrochainSepolia)

export function exploreUrlParamToGraphqlChain(urlParam: string): Chain | null {
  const trimmed = (urlParam ?? '').trim()
  if (!trimmed) {
    return null
  }
  return URL_PARAM_TO_GRAPHQL_CHAIN.get(trimmed) ?? null
}

export function isValidExploreChainUrlParam(urlParam: string): boolean {
  return exploreUrlParamToGraphqlChain(urlParam) != null
}
