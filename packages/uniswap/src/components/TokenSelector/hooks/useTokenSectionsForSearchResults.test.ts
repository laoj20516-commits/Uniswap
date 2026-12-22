import { useTokenSectionsForSearchResults } from 'uniswap/src/components/TokenSelector/hooks/useTokenSectionsForSearchResults'
import type { OnchainItemSection } from 'uniswap/src/components/lists/OnchainItemList/types'
import type { TokenOption } from 'uniswap/src/components/lists/items/types'
import type { GqlResult } from 'uniswap/src/data/types'
import { useSearchTokensGql } from 'uniswap/src/features/dataApi/searchTokensGql'
import { useSearchTokensRest } from 'uniswap/src/features/dataApi/searchTokensRest'
import type { CurrencyInfo } from 'uniswap/src/features/dataApi/types'
import { FeatureFlags } from 'uniswap/src/features/gating/flags'
import { useFeatureFlag } from 'uniswap/src/features/gating/hooks'
import { renderHook } from 'uniswap/src/test/test-utils'

jest.mock('uniswap/src/features/gating/hooks', () => ({
  useFeatureFlag: jest.fn(),
}))
jest.mock('uniswap/src/features/dataApi/searchTokensGql', () => ({
  useSearchTokensGql: jest.fn(),
}))
jest.mock('uniswap/src/features/dataApi/searchTokensRest', () => ({
  useSearchTokensRest: jest.fn(),
}))
jest.mock('uniswap/src/components/TokenSelector/hooks/usePortfolioBalancesForAddressById', () => ({
  usePortfolioBalancesForAddressById: (): GqlResult<undefined> => ({
    data: undefined,
    error: undefined,
    refetch: jest.fn(),
    loading: false,
  }),
}))
jest.mock('uniswap/src/components/TokenSelector/hooks/usePortfolioTokenOptions', () => ({
  usePortfolioTokenOptions: (): GqlResult<TokenOption[]> => ({
    data: [],
    error: undefined,
    refetch: jest.fn(),
    loading: false,
  }),
}))
jest.mock('uniswap/src/features/bridging/hooks/tokens', () => ({
  useBridgingTokensOptions: (): GqlResult<undefined> => ({
    data: undefined,
    error: undefined,
    refetch: jest.fn(),
    loading: false,
  }),
}))
jest.mock('uniswap/src/components/TokenSelector/hooks/useCurrencyInfosToTokenOptions', () => ({
  useCurrencyInfosToTokenOptions: (): TokenOption[] => [],
}))
jest.mock('uniswap/src/components/lists/utils', () => ({
  useOnchainItemListSection: (): OnchainItemSection<TokenOption>[] | undefined => undefined,
}))

const mockUseFeatureFlag = useFeatureFlag as jest.Mock
const mockUseSearchTokensGql = useSearchTokensGql as jest.Mock
const mockUseSearchTokensRest = useSearchTokensRest as jest.Mock

type SearchTokensRestParams = Parameters<typeof useSearchTokensRest>[0]

function emptySearchGqlResult(): GqlResult<CurrencyInfo[]> {
  return {
    data: undefined,
    error: undefined,
    refetch: jest.fn(),
    loading: false,
  }
}

describe('useTokenSectionsForSearchResults', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockUseSearchTokensGql.mockReturnValue(emptySearchGqlResult())
    mockUseSearchTokensRest.mockReturnValue(emptySearchGqlResult())
  })

  it('should skip GraphQL search when search revamp is enabled', async () => {
    mockUseFeatureFlag.mockImplementation(
      (flag: FeatureFlags) => flag === FeatureFlags.SearchRevamp,
    )

    await renderHook(() =>
      useTokenSectionsForSearchResults(undefined, null, 'usdc', false, undefined),
    )

    expect(mockUseSearchTokensGql).toHaveBeenCalledWith('usdc', null, true)
    expect(mockUseSearchTokensRest).toHaveBeenCalledWith(
      expect.objectContaining<SearchTokensRestParams>({
        searchQuery: 'usdc',
        chainFilter: null,
        skip: false,
      }),
    )
  })

  it('should skip REST search when search revamp is disabled', async () => {
    mockUseFeatureFlag.mockReturnValue(false)

    await renderHook(() =>
      useTokenSectionsForSearchResults(undefined, null, 'usdc', false, undefined),
    )

    expect(mockUseSearchTokensGql).toHaveBeenCalledWith('usdc', null, false)
    expect(mockUseSearchTokensRest).toHaveBeenCalledWith(
      expect.objectContaining<SearchTokensRestParams>({
        searchQuery: 'usdc',
        chainFilter: null,
        skip: true,
      }),
    )
  })

  it('should skip both search backends when balances-only search is active', async () => {
    mockUseFeatureFlag.mockReturnValue(true)

    await renderHook(() =>
      useTokenSectionsForSearchResults(undefined, null, 'usdc', true, undefined),
    )

    expect(mockUseSearchTokensGql).toHaveBeenCalledWith('usdc', null, true)
    expect(mockUseSearchTokensRest).toHaveBeenCalledWith(
      expect.objectContaining<SearchTokensRestParams>({
        searchQuery: 'usdc',
        chainFilter: null,
        skip: true,
      }),
    )
  })
})
