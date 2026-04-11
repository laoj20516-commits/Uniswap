import { GqlSearchToken } from 'graphql/data/SearchTokens'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { SearchResultType, TokenSearchResult } from 'uniswap/src/features/search/SearchResult'
import { tokenAddressOrNativeAddress } from 'uniswap/src/features/search/utils'
import { getAddress } from 'viem'

/** WEB-6283: Navbar search only needs type + chainId + address; Redux normalizes via `addToSearchHistory`. */
export const searchTokenToTokenSearchResult = (
  searchToken: GqlSearchToken & { chainId: UniverseChainId; address: string },
): TokenSearchResult => {
  const rawAddress = tokenAddressOrNativeAddress(searchToken.address, searchToken.chainId)
  return {
    type: SearchResultType.Token,
    chainId: searchToken.chainId,
    address: rawAddress ? getAddress(rawAddress) : null,
  }
}
