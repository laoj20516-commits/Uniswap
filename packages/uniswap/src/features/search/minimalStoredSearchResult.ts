/**
 * WEB-6283: Normalize any `SearchResult` to the minimal shape persisted in Redux / rehydrated storage.
 * Call sites may pass rich objects; `addToSearchHistory` should always store only stable identifiers.
 */
import type {
  EtherscanSearchResult,
  HydratedSearchResult,
  NFTCollectionSearchResult,
  PoolSearchResultStored,
  StoredSearchResult,
  TokenSearchResult,
} from 'uniswap/src/features/search/SearchResult'
import { SearchResultType } from 'uniswap/src/features/search/SearchResult'

export function toMinimalStoredSearchResult(
  result: HydratedSearchResult | StoredSearchResult,
): StoredSearchResult {
  switch (result.type) {
    case SearchResultType.Token: {
      const r = result as TokenSearchResult
      return {
        type: SearchResultType.Token,
        chainId: r.chainId,
        address: r.address,
      }
    }
    case SearchResultType.Pool: {
      const r = result as PoolSearchResultStored
      return {
        type: SearchResultType.Pool,
        chainId: r.chainId,
        poolId: r.poolId,
        protocolVersion: r.protocolVersion,
        feeTier: r.feeTier,
        token0CurrencyId: r.token0CurrencyId,
        token1CurrencyId: r.token1CurrencyId,
        ...(r.hookAddress !== undefined ? { hookAddress: r.hookAddress } : {}),
      }
    }
    case SearchResultType.NFTCollection: {
      const r = result as NFTCollectionSearchResult
      return {
        type: SearchResultType.NFTCollection,
        chainId: r.chainId,
        address: r.address,
      }
    }
    case SearchResultType.Etherscan: {
      const r = result as EtherscanSearchResult
      return {
        type: SearchResultType.Etherscan,
        address: r.address,
      }
    }
    case SearchResultType.ENSAddress:
      return {
        type: SearchResultType.ENSAddress,
        address: result.address,
      }
    case SearchResultType.Unitag:
      return {
        type: SearchResultType.Unitag,
        address: result.address,
      }
    case SearchResultType.WalletByAddress:
      return {
        type: SearchResultType.WalletByAddress,
        address: result.address,
      }
    default: {
      const exhaustive: never = result
      return exhaustive
    }
  }
}
