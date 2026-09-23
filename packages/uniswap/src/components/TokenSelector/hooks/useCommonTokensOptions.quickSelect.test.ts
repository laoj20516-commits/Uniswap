import { renderHook } from '@testing-library/react-native'
import { useCommonTokensOptions } from 'uniswap/src/components/TokenSelector/hooks/useCommonTokensOptions'
import type { GqlResult } from 'uniswap/src/data/types'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import type { CurrencyInfo } from 'uniswap/src/features/dataApi/types'
import { DEFAULT_QUICK_SELECT_EXCLUDED_TOKENS } from 'uniswap/src/features/gating/configs'
import type { QuickSelectExcludedTokenItem } from 'uniswap/src/features/gating/quickSelectExcludedTokens'

const mockUseQuickSelectExcludedTokens = jest.fn<QuickSelectExcludedTokenItem[], []>()
jest.mock('uniswap/src/components/TokenSelector/hooks/useQuickSelectExcludedTokens', () => ({
  ...jest.requireActual('uniswap/src/components/TokenSelector/hooks/useQuickSelectExcludedTokens'),
  useQuickSelectExcludedTokens: (): QuickSelectExcludedTokenItem[] =>
    mockUseQuickSelectExcludedTokens(),
}))

jest.mock('uniswap/src/components/TokenSelector/hooks/usePortfolioBalancesForAddressById', () => ({
  usePortfolioBalancesForAddressById: (): GqlResult<undefined> => ({
    data: undefined,
    error: undefined,
    refetch: jest.fn(),
    loading: false,
  }),
}))

jest.mock('uniswap/src/components/TokenSelector/hooks/useAllCommonBaseCurrencies', () => {
  const { Token: SdkToken } = require('@uniswap/sdk-core')
  const { UniverseChainId: ChainId } = require('uniswap/src/features/chains/types')
  const usdt = new SdkToken(
    ChainId.Unichain,
    '0x588CE4F028D8E7B53B687865D6A67B3A54C75518',
    6,
    'USDT',
    'Tether USD',
  )
  const weth = new SdkToken(
    ChainId.Unichain,
    '0x4200000000000000000000000000000000000006',
    18,
    'WETH',
    'Wrapped Ether',
  )
  return {
    useAllCommonBaseCurrencies: (): GqlResult<CurrencyInfo[]> => ({
      data: [
        { currency: usdt, currencyId: '130-usdt', logoUrl: null },
        { currency: weth, currencyId: '130-weth', logoUrl: null },
      ],
      error: undefined,
      refetch: jest.fn(),
      loading: false,
    }),
  }
})

describe('useCommonTokensOptions WEB-6284 quick-select exclusion', () => {
  beforeEach(() => {
    mockUseQuickSelectExcludedTokens.mockReturnValue(DEFAULT_QUICK_SELECT_EXCLUDED_TOKENS)
  })

  it('should omit USDT on Unichain from common token options but keep other tokens', () => {
    const { result } = renderHook(() => useCommonTokensOptions(undefined, UniverseChainId.Unichain))

    const symbols = result.current.data?.map((opt) => opt.currencyInfo?.currency.symbol)
    expect(symbols).not.toContain('USDT')
    expect(symbols).toContain('WETH')
  })
})
