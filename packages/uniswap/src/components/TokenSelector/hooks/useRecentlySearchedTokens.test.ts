import { renderHook } from '@testing-library/react-native'
import { useSelector } from 'react-redux'
import { useRecentlySearchedTokens } from 'uniswap/src/components/TokenSelector/hooks/useRecentlySearchedTokens'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import {
  SearchResultType,
  type TokenSearchResultStoredWithId,
} from 'uniswap/src/features/search/SearchResult'
import { useCurrencyInfos } from 'uniswap/src/features/tokens/useCurrencyInfo'
import { buildCurrencyId, buildNativeCurrencyId } from 'uniswap/src/utils/currencyId'

jest.mock('react-redux', () => ({
  useSelector: jest.fn(),
}))

jest.mock('uniswap/src/features/tokens/useCurrencyInfo', () => ({
  useCurrencyInfos: jest.fn(() => []),
}))

const mockedUseSelector = jest.mocked(useSelector)
const mockedUseCurrencyInfos = jest.mocked(useCurrencyInfos)

function tokenRow(
  overrides: Partial<Pick<TokenSearchResultStoredWithId, 'chainId' | 'address' | 'searchId'>>,
): TokenSearchResultStoredWithId {
  return {
    type: SearchResultType.Token,
    chainId: UniverseChainId.Mainnet,
    address: null,
    searchId: 's1',
    ...overrides,
  }
}

describe('useRecentlySearchedTokens (WEB-5131)', () => {
  beforeEach(() => {
    mockedUseCurrencyInfos.mockReturnValue([])
  })

  it('should call useCurrencyInfos with cache-and-network refetch for minimal stored rows', () => {
    const addr = '0x0000000000000000000000000000000000000001'
    mockedUseSelector.mockReturnValue([
      tokenRow({ chainId: UniverseChainId.Mainnet, address: addr as `0x${string}`, searchId: '1' }),
      tokenRow({ chainId: UniverseChainId.ArbitrumOne, address: null, searchId: '2' }),
    ])

    renderHook(() => useRecentlySearchedTokens(null))

    expect(mockedUseCurrencyInfos).toHaveBeenCalledWith(
      [
        buildCurrencyId(UniverseChainId.Mainnet, addr),
        buildNativeCurrencyId(UniverseChainId.ArbitrumOne),
      ],
      { refetch: true },
    )
  })

  it('should filter by chainFilter and slice to numberOfResults', () => {
    const a = '0x0000000000000000000000000000000000000001'
    const b = '0x0000000000000000000000000000000000000002'
    mockedUseSelector.mockReturnValue([
      tokenRow({ chainId: UniverseChainId.Mainnet, address: a as `0x${string}`, searchId: '1' }),
      tokenRow({ chainId: UniverseChainId.Base, address: b as `0x${string}`, searchId: '2' }),
      tokenRow({ chainId: UniverseChainId.Mainnet, address: null, searchId: '3' }),
    ])

    renderHook(() => useRecentlySearchedTokens(UniverseChainId.Mainnet, 1))

    expect(mockedUseCurrencyInfos).toHaveBeenCalledWith(
      [buildCurrencyId(UniverseChainId.Mainnet, a)],
      {
        refetch: true,
      },
    )
  })

  it('should pass empty ids when history has no token rows', () => {
    mockedUseSelector.mockReturnValue([])

    renderHook(() => useRecentlySearchedTokens(null))

    expect(mockedUseCurrencyInfos).toHaveBeenCalledWith([], { refetch: true })
  })
})
