/**
 * Native vs wrapped-native display — production parity with frontend:
 * - packages/uniswap/src/features/dataApi/utils.ts (`gqlTokenToCurrencyInfo`)
 * - packages/uniswap/src/constants/addresses.ts (`getNativeAddress`)
 * - packages/uniswap/src/features/chains/chainInfo.ts (`nativeCurrency` / `wrappedNativeCurrency`)
 *
 * Rules:
 * - **Native (ETH, POL, …)**: symbol/name/lookup address from `getNativeCurrencyByChain` (0xeeee… on most EVM chains).
 * - **Resolver parent `Token.address`** for native: `TokenStandard.Native` (`'NATIVE'`), not WETH contract.
 * - **Wire JSON `Token.address`** (client field): `null`/`undefined` — `Token.address` resolver runs
 *   `AddressValidator.sanitize('NATIVE')` → null. UI maps missing address to `NATIVE_CHAIN_ID` for row keys
 *   (`SuggestionRow`, Playwright `searchbar-token-row-${chain}-NATIVE`).
 * - **Wrapped native (WETH)**: real wrapped contract address + WETH symbol; never treat as native unless input is a native placeholder.
 * - **Trading API** still uses `0x0000…` via quote/trading layers (`NATIVE_ADDRESS_FOR_TRADING_API`); this module is GraphQL/local-data only.
 */

import type { Maybe } from '../../constants/chainAddresses.js'
import {
  getNativeCurrencyByChain,
  getWrappedNativeAddressByChainIdSync,
} from '../../constants/chainAddresses.js'
import type { Chain } from '../../types/chain.js'
import { Chain as ChainEnum } from '../../types/chain.js'
import type { LocalTokenDataSource } from '../../types/dataSource.types.js'
import { GraphQLTypename, TokenStandard } from '../../types/graphql.js'
import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import { currencyFromChainAndAddress, isNativeCurrency } from '../utils/currencyResolver.js'
import { AddressValidator } from '../utils/validation.js'

/** Bump when native parent / wire shape changes (invalidates stale searchTokens cache). */
export const GRAPHQL_NATIVE_DISPLAY_CACHE_VERSION = 'nativeV1'

/** Mainnet-first when injecting native rows for short queries (e.g. `eth`). */
const NATIVE_SEARCH_CHAIN_PRIORITY: Chain[] = [
  ChainEnum.Ethereum,
  ChainEnum.Polygon,
  ChainEnum.Arbitrum,
  ChainEnum.Optimism,
  ChainEnum.Base,
  ChainEnum.Bnb,
  ChainEnum.Avalanche,
  ChainEnum.Blast,
  ChainEnum.Zora,
  ChainEnum.Zksync,
  ChainEnum.Unichain,
  ChainEnum.Worldchain,
  ChainEnum.Soneium,
  ChainEnum.Solana,
]

export type GraphQLNativeTokenDisplay = {
  symbol: string
  name: string
  /** Lookup / local-data address (chainInfo.nativeCurrency.address) */
  lookupAddress: string
  /** GraphQL schema address for native tokens */
  schemaAddress: typeof TokenStandard.Native
}

export function sortChainsForNativeSearch(chains: Chain[]): Chain[] {
  const requested = chains.filter(Boolean)
  if (requested.length === 0) {
    return [ChainEnum.Ethereum]
  }
  const seen = new Set<Chain>()
  const ordered: Chain[] = []
  for (const chain of NATIVE_SEARCH_CHAIN_PRIORITY) {
    if (requested.includes(chain)) {
      ordered.push(chain)
      seen.add(chain)
    }
  }
  for (const chain of requested) {
    if (!seen.has(chain)) {
      ordered.push(chain)
    }
  }
  return ordered
}

/**
 * Mirrors frontend `gqlTokenToCurrencyInfo` native detection:
 * standard === Native | missing address | NATIVE placeholder | isNativeCurrency(currency).
 */
export function resolveGraphQLNativeTokenInput(
  chain: Chain,
  address?: Maybe<string>,
  standard?: Maybe<string>,
): boolean {
  if (standard === TokenStandard.Native || standard === 'NATIVE') {
    return true
  }
  if (AddressValidator.isChainOnlyForLookup(address)) {
    return true
  }
  const currency = currencyFromChainAndAddress(chain, address ?? undefined)
  return currency !== null && isNativeCurrency(currency)
}

export function getGraphQLNativeTokenDisplay(chain: Chain): GraphQLNativeTokenDisplay | null {
  const native = getNativeCurrencyByChain(chain)
  if (!native) {
    return null
  }
  const lookupAddress = chain === ChainEnum.Solana ? native.address : native.address.toLowerCase()
  return {
    symbol: native.symbol,
    name: native.name,
    lookupAddress,
    schemaAddress: TokenStandard.Native,
  }
}

export function isWrappedNativeContractAddress(chainId: number, address: string): boolean {
  const wrapped = getWrappedNativeAddressByChainIdSync(chainId)
  if (!wrapped || !address) {
    return false
  }
  const a = address.trim()
  const w = wrapped.trim()
  if (w.startsWith('0x') && a.startsWith('0x')) {
    return a.toLowerCase() === w.toLowerCase()
  }
  return a === w
}

/** Local JSON row used for metadata lookup — native symbol/name/address, not WETH. */
export function applyGraphQLNativeDisplayToLocalToken(
  chain: Chain,
  token: LocalTokenDataSource,
): LocalTokenDataSource {
  const display = getGraphQLNativeTokenDisplay(chain)
  if (!display) {
    return token
  }
  return {
    ...token,
    symbol: display.symbol,
    name: display.name,
    address: display.lookupAddress,
    standard: display.schemaAddress,
    __typename: token.__typename ?? GraphQLTypename.Token,
  }
}

/** GraphQL `Token` parent — enforce native schema address + chainInfo labels. */
export function applyGraphQLNativeDisplayToToken(
  chain: Chain,
  token: ResolversParentTypes['Token'],
): ResolversParentTypes['Token'] {
  const display = getGraphQLNativeTokenDisplay(chain)
  if (!display) {
    return token
  }
  return {
    ...token,
    symbol: display.symbol,
    name: display.name,
    address: display.schemaAddress,
  }
}

/**
 * Final GraphQL Token parent for any resolver entry point.
 * Parent uses schema address `NATIVE`; wire JSON `Token.address` resolves to null via sanitize.
 *
 * Upstream Token.address is Maybe = string | undefined — coerce boundary null before emit.
 */
export function finalizeGraphQLTokenParent(
  chain: Chain,
  token: ResolversParentTypes['Token'],
): ResolversParentTypes['Token'] {
  const address =
    token.address == null
      ? undefined
      : typeof token.address === 'string'
      ? token.address.trim() === '' || token.address.trim().toLowerCase() === 'null'
        ? undefined
        : token.address
      : undefined
  const normalized: ResolversParentTypes['Token'] =
    address === token.address ? token : { ...token, address }

  if (
    !resolveGraphQLNativeTokenInput(
      chain,
      normalized.address ?? undefined,
      normalized.standard ?? undefined,
    )
  ) {
    return normalized
  }
  return {
    ...applyGraphQLNativeDisplayToToken(chain, normalized),
    standard: TokenStandard.Native,
    id: `${chain}:${TokenStandard.Native}`,
  }
}

function searchQueryMatchesNativeDisplay(
  searchQuery: string,
  display: GraphQLNativeTokenDisplay,
): boolean {
  const trimmedQuery = searchQuery.trim().toLowerCase()
  if (!trimmedQuery) {
    return false
  }
  const symbolLower = display.symbol.toLowerCase()
  const nameLower = display.name.toLowerCase()
  return (
    symbolLower.includes(trimmedQuery) ||
    nameLower.includes(trimmedQuery) ||
    trimmedQuery.includes(symbolLower)
  )
}

/** Ensure short navbar queries (e.g. `eth`) include canonical native tokens with schema address `NATIVE`. */
export function ensureNativeTokensForSearchQuery(
  searchQuery: string,
  chains: Chain[] | undefined,
  tokens: Array<ResolversParentTypes['Token'] | null>,
): ResolversParentTypes['Token'][] {
  const trimmedQuery = searchQuery.trim()
  const ensured = tokens.filter((token): token is ResolversParentTypes['Token'] => token != null)
  if (!trimmedQuery) {
    return ensured
  }

  const chainsToCheck = sortChainsForNativeSearch(chains?.length ? chains : [ChainEnum.Ethereum])
  const injected: ResolversParentTypes['Token'][] = []

  for (const chain of chainsToCheck) {
    const display = getGraphQLNativeTokenDisplay(chain)
    if (!display || !searchQueryMatchesNativeDisplay(trimmedQuery, display)) {
      continue
    }

    const alreadyPresent =
      injected.some(
        (token) =>
          token.chain === chain &&
          (token.address === TokenStandard.Native ||
            resolveGraphQLNativeTokenInput(
              chain,
              token.address ?? undefined,
              token.standard ?? undefined,
            )),
      ) ||
      ensured.some(
        (token) =>
          token.chain === chain &&
          (token.address === TokenStandard.Native ||
            resolveGraphQLNativeTokenInput(
              chain,
              token.address ?? undefined,
              token.standard ?? undefined,
            )),
      )
    if (alreadyPresent) {
      continue
    }

    injected.push(
      finalizeGraphQLTokenParent(chain, {
        id: `${chain}:${TokenStandard.Native}`,
        chain,
        address: display.lookupAddress,
        symbol: display.symbol,
        name: display.name,
        decimals: 18,
        standard: TokenStandard.Native,
        __typename: GraphQLTypename.Token,
      } as ResolversParentTypes['Token']),
    )
  }

  return [...injected, ...ensured]
}
