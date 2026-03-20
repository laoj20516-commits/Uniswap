import { GqlSearchToken } from 'graphql/data/SearchTokens'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { getCurrencySafetyInfo } from 'uniswap/src/features/dataApi/utils'
import { SearchResultType, TokenSearchResult } from 'uniswap/src/features/search/SearchResult'
import { tokenAddressOrNativeAddress } from 'uniswap/src/features/search/utils'
import { getAddress } from 'viem'

export const searchTokenToTokenSearchResult = (
  searchToken: GqlSearchToken & { chainId: UniverseChainId; address: string },
): TokenSearchResult => {
  const rawAddress = tokenAddressOrNativeAddress(searchToken.address, searchToken.chainId)
  return {
    type: SearchResultType.Token,
    chainId: searchToken.chainId,
    symbol: searchToken.symbol ?? '',
    address: rawAddress ? getAddress(rawAddress) : null,
    name: searchToken.name ?? null,
    logoUrl: searchToken.project?.logo?.url ?? null,
    safetyInfo: getCurrencySafetyInfo(searchToken.project?.safetyLevel, searchToken.protectionInfo),
    feeData: searchToken.feeData ?? null,
  }
}
