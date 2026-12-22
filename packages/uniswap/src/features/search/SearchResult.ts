/*
 * Represents the search result types that are saved in Redux and are used in legacy mobile search.
 *
 * For now are 1:1 with the types in new search's OnchainItemListOptions
 *
 * WEB-6283 (https://linear.app/uniswap/issue/WEB-6283): Target shape is "SearchResultType + stable identifiers only".
 * Persist only: type + address (or stable pool identifiers for pools). All other data (currencyInfo, primaryENSName,
 * ENS name, symbol, name, logoUrl, etc.) is dynamic and should be re-fetched when the result is used.
 */
import {
  FeeData,
  ProtocolVersion,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { SafetyInfo } from 'uniswap/src/features/dataApi/types'
import { ENS_SUFFIX } from 'uniswap/src/features/ens/constants'
import { UNITAG_SUBDOMAIN, UNITAG_SUFFIX } from 'uniswap/src/features/unitags/constants'
import { CurrencyId } from 'uniswap/src/types/currency'

export type SearchResult =
  | TokenSearchResult
  | WalletSearchResult
  | EtherscanSearchResult
  | NFTCollectionSearchResult
  | PoolSearchResultStored

export type InterfaceSearchResult = TokenSearchResult | PoolSearchResultHydrated
/** Search history persisted in Redux/storage (stored state boundary). */
export type StoredSearchResult = SearchResult

export enum SearchResultType {
  ENSAddress = 0,
  Token = 1,
  Etherscan = 2,
  NFTCollection = 3,
  Unitag = 4,
  WalletByAddress = 5,
  Pool = 6,
}

export interface SearchResultBase {
  type: SearchResultType
  searchId?: string
}

/** WEB-6283: Persist only type, chainId, address. Re-fetch symbol/name/logoUrl/safetyInfo/feeData at use site. */
export interface TokenSearchResult extends SearchResultBase {
  type: SearchResultType.Token
  chainId: UniverseChainId
  address: Address | null
  /** @deprecated WEB-5131 / WEB-6283 - Re-fetch at calltime */
  symbol?: string
  /** @deprecated WEB-6283 - Re-fetch at calltime */
  name?: string | null
  /** @deprecated WEB-6283 - Re-fetch at calltime */
  logoUrl?: string | null
  /** @deprecated WEB-6283 - Re-fetch at calltime */
  safetyInfo?: SafetyInfo | null
  /** @deprecated WEB-6283 - Re-fetch at calltime */
  feeData?: FeeData | null
}

/** WEB-6283: Minimal shape to persist for token results. All other fields re-fetch at use site. */
export type TokenSearchResultStored = Pick<TokenSearchResult, 'type' | 'chainId' | 'address'>

/** Stored token search row with stable list key (recent search / selector tests). */
export type TokenSearchResultStoredWithId = TokenSearchResultStored & { searchId: string }

export function isTokenSearchResult(x: SearchResult): x is TokenSearchResult {
  return x.type === SearchResultType.Token
}

export interface PoolSearchResultStored extends SearchResultBase {
  type: SearchResultType.Pool
  chainId: UniverseChainId
  poolId: string
  /** WEB-6283: stored identifier for pool hydration in recent search list. */
  protocolVersion: ProtocolVersion
  /** WEB-6283: stored identifier for pool hydration in recent search list. */
  hookAddress?: Address
  /** WEB-6283: stored identifier for pool hydration in recent search list. */
  feeTier: number
  /** WEB-6283: stored identifier for pool hydration in recent search list. */
  token0CurrencyId: CurrencyId
  /** WEB-6283: stored identifier for pool hydration in recent search list. */
  token1CurrencyId: CurrencyId
}

export interface PoolSearchResultHydrated extends PoolSearchResultStored {
  /** @deprecated WEB-6283 - Display-only; do not persist. */
  token0Symbol?: string
  /** @deprecated WEB-6283 - Display-only; do not persist. */
  token1Symbol?: string
  /** @deprecated WEB-6283 - Display-only; do not persist. */
  tvlUSD?: number
  /** @deprecated WEB-6283 - Display-only; do not persist. */
  volume24hUSD?: number
  /** @deprecated WEB-6283 - Display-only; do not persist. */
  liquidityChange24hPercent?: number
  /** @deprecated WEB-6283 - Display-only; do not persist. */
  apr24hPercent?: number
}

export function isPoolSearchResult(x: SearchResult): x is PoolSearchResultStored {
  return x.type === SearchResultType.Pool
}

/** WEB-6283: Persist only type, chainId, address. Re-fetch name/imageUrl/isVerified at use site. */
export interface NFTCollectionSearchResult extends SearchResultBase {
  type: SearchResultType.NFTCollection
  chainId: UniverseChainId
  address: Address
  /** @deprecated WEB-6283 - Re-fetch at calltime. Optional to allow minimal stored shape. */
  name?: string
  /** @deprecated WEB-6283 - Re-fetch at calltime. Optional to allow minimal stored shape. */
  imageUrl?: string | null
  /** @deprecated WEB-6283 - Re-fetch at calltime. Optional to allow minimal stored shape. */
  isVerified?: boolean
}

export function isNFTCollectionSearchResult(x: SearchResult): x is NFTCollectionSearchResult {
  return x.type === SearchResultType.NFTCollection
}

/** WEB-6283: Already minimal (type + address). */
export interface EtherscanSearchResult extends SearchResultBase {
  type: SearchResultType.Etherscan
  address: Address
}

export function isEtherscanSearchResult(x: SearchResult): x is EtherscanSearchResult {
  return x.type === SearchResultType.Etherscan
}

/** Stored form of WalletOption for search history (WEB-6283). Convert via walletSearchHistoryAdapter. */
export type WalletSearchResult =
  | ENSAddressSearchResult
  | UnitagSearchResult
  | WalletByAddressSearchResult
/** Wallet entries as persisted in search history. */
export type StoredWalletSearchResult = WalletSearchResult

export function isWalletSearchResult(x: SearchResult): x is WalletSearchResult {
  return (
    x.type === SearchResultType.WalletByAddress ||
    x.type === SearchResultType.ENSAddress ||
    x.type === SearchResultType.Unitag
  )
}

/** WEB-6283: Already minimal (type + address). No dynamic fields. */
export interface WalletByAddressSearchResult extends SearchResultBase {
  type: SearchResultType.WalletByAddress
  address: Address
}

/** WEB-6283: Persist only type + address. ensName re-fetched at use site; optional to allow minimal stored shape. */
export interface ENSAddressSearchResult extends SearchResultBase {
  type: SearchResultType.ENSAddress
  address: Address
  isRawName?: boolean
  /** Optional when stored; hydrated at read time (useRecentlySearchedOptions). */
  ensName?: string
  primaryENSName?: string
}

/** WEB-6283: Persist only type + address. unitag re-fetched at use site; optional to allow minimal stored shape. */
export interface UnitagSearchResult extends SearchResultBase {
  type: SearchResultType.Unitag
  address: Address
  /** Optional when stored; hydrated at read time (useRecentlySearchedOptions). */
  unitag?: string
}

export function extractDomain(
  walletName: string,
  type: SearchResultType.Unitag | SearchResultType.ENSAddress,
): string {
  const index = walletName.indexOf('.')
  if (index === -1 || index === walletName.length - 1) {
    return type === SearchResultType.Unitag ? UNITAG_SUFFIX : ENS_SUFFIX
  }

  const domain = walletName.substring(index)
  return domain === UNITAG_SUBDOMAIN ? UNITAG_SUFFIX : domain
}

/** Runtime display shape after hydration/refetch at read time (hydrated state boundary). */
export type HydratedSearchResult =
  | TokenSearchResult
  | WalletSearchResult
  | EtherscanSearchResult
  | NFTCollectionSearchResult
  | PoolSearchResultHydrated
