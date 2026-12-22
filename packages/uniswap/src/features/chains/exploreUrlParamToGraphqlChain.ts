import { Chain } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import type { GqlChainId } from 'uniswap/src/features/chains/types'

/**
 * Explore URL slug (`ethereum`, `unichain_sepolia`, …) → GraphQL `Chain` enum.
 *
 * Leaf module for Cloudflare Pages Functions / Workers: must not import
 * `UNIVERSE_CHAIN_INFO` / `ui/src/assets` (PNG requires break Wrangler’s official bundler
 * unless Binary `rules` + ArrayBuffer semantics are adopted for the entire UI pack).
 *
 * Keep in sync with `UNIVERSE_CHAIN_INFO[*].urlParam` + `.backendChain.chain`, and with
 * `backend/.../exploreUrlParamToGraphqlChain.ts` (including AstrochainSepolia for Unichain Sepolia).
 */
const URL_PARAM_TO_GRAPHQL_CHAIN = new Map<string, GqlChainId>([
  ['ethereum', Chain.Ethereum],
  ['arbitrum', Chain.Arbitrum],
  ['avalanche', Chain.Avalanche],
  ['base', Chain.Base],
  ['blast', Chain.Blast],
  ['bnb', Chain.Bnb],
  ['celo', Chain.Celo],
  ['monad', Chain.Monad],
  ['optimism', Chain.Optimism],
  ['polygon', Chain.Polygon],
  ['ethereum_sepolia', Chain.EthereumSepolia],
  ['soneium', Chain.Soneium],
  ['unichain', Chain.Unichain],
  // Frontend urlParam; GraphQL enum is ASTROCHAIN_SEPOLIA (not UNICHAIN_SEPOLIA).
  ['unichain_sepolia', Chain.AstrochainSepolia],
  ['worldchain', Chain.Worldchain],
  ['zksync', Chain.Zksync],
  ['zora', Chain.Zora],
  ['solana', Chain.Solana],
])

export function exploreUrlParamToGraphqlChain(urlParam: string): GqlChainId | null {
  const trimmed = urlParam?.trim()
  if (!trimmed) {
    return null
  }
  return URL_PARAM_TO_GRAPHQL_CHAIN.get(trimmed) ?? null
}

export function isExploreChainUrlParam(urlParam: string): boolean {
  return exploreUrlParamToGraphqlChain(urlParam) != null
}
