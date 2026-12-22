import { renderHook } from '@testing-library/react-native'
import { Token } from '@uniswap/sdk-core'
import { useAllCommonBaseCurrencies } from 'uniswap/src/components/TokenSelector/hooks/useAllCommonBaseCurrencies'
import { useQuickSelectExcludedTokens } from 'uniswap/src/components/TokenSelector/hooks/useQuickSelectExcludedTokens'
import {
  USDC_MAINNET,
  USDT,
  USDT_UNICHAIN,
  WBTC,
  WRAPPED_NATIVE_CURRENCY,
} from 'uniswap/src/constants/tokens'
import type { GqlResult } from 'uniswap/src/data/types'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import type { CurrencyInfo } from 'uniswap/src/features/dataApi/types'
import type { QuickSelectExcludedTokenItem } from 'uniswap/src/features/gating/quickSelectExcludedTokens'
import { useSwapOutputQuickSelectTokens } from 'uniswap/src/features/transactions/swap/form/body/DefaultTokenOptions/TokenOptions/useSwapOutputQuickSelectTokens'
import { benignSafetyInfo } from 'uniswap/src/test/fixtures/wallet/currencies'

type UseAllCommonBaseCurrenciesResult = ReturnType<typeof useAllCommonBaseCurrencies>
type UseQuickSelectExcludedTokensResult = ReturnType<typeof useQuickSelectExcludedTokens>

const mockUseAllCommonBaseCurrencies = jest.fn<UseAllCommonBaseCurrenciesResult, []>()
const mockUseQuickSelectExcludedTokens = jest.fn<UseQuickSelectExcludedTokensResult, []>()

jest.mock('uniswap/src/components/TokenSelector/hooks/useAllCommonBaseCurrencies', () => ({
  useAllCommonBaseCurrencies: (): UseAllCommonBaseCurrenciesResult =>
    mockUseAllCommonBaseCurrencies(),
}))

jest.mock('uniswap/src/components/TokenSelector/hooks/useQuickSelectExcludedTokens', () => ({
  ...jest.requireActual('uniswap/src/components/TokenSelector/hooks/useQuickSelectExcludedTokens'),
  useQuickSelectExcludedTokens: (): UseQuickSelectExcludedTokensResult =>
    mockUseQuickSelectExcludedTokens(),
}))

jest.mock('uniswap/src/features/chains/hooks/useEnabledChains', () => ({
  useEnabledChains: jest.fn(() => ({
    defaultChainId: 1,
    isTestnetModeEnabled: false,
  })),
}))

jest.mock('uniswap/src/features/transactions/swap/contexts/SwapFormContext', () => ({
  useSwapFormContext: jest.fn(),
}))

jest.mock('utilities/src/platform', () => ({
  ...jest.requireActual('utilities/src/platform'),
  isInterfaceDesktop: false,
  isHoverable: false,
}))

import { useSwapFormContext } from 'uniswap/src/features/transactions/swap/contexts/SwapFormContext'
import { getDefaultInputCurrency } from 'uniswap/src/features/transactions/swap/contexts/swapFormDefaults'
import { createMockSwapFormContextState } from 'uniswap/src/test/fixtures/transactions/swapFormContext'

const mockedSwapForm = jest.mocked(useSwapFormContext)

function currencyInfoFor(token: Token): CurrencyInfo {
  return {
    currency: token,
    currencyId: `${token.chainId}-${token.isNative ? 'native' : token.address}`,
    logoUrl: null,
    safetyInfo: benignSafetyInfo,
  }
}

function mainnetQuickSelectCurrencies(): CurrencyInfo[] {
  const eth = new Token(
    UniverseChainId.Mainnet,
    '0x0000000000000000000000000000000000000000',
    18,
    'ETH',
    'Ether',
  )
  const weth = WRAPPED_NATIVE_CURRENCY[UniverseChainId.Mainnet]!
  return [
    currencyInfoFor(eth),
    currencyInfoFor(USDC_MAINNET),
    currencyInfoFor(USDT),
    currencyInfoFor(WBTC),
    currencyInfoFor(weth),
  ]
}

function gqlResult<T>(data: T, loading = false): GqlResult<T> {
  return { data, loading, error: undefined, refetch: jest.fn() }
}

describe('useSwapOutputQuickSelectTokens', () => {
  beforeEach(() => {
    mockUseQuickSelectExcludedTokens.mockReturnValue([])
    mockUseAllCommonBaseCurrencies.mockReturnValue(gqlResult(mainnetQuickSelectCurrencies()))
    mockedSwapForm.mockReturnValue(
      createMockSwapFormContextState({
        input: getDefaultInputCurrency(UniverseChainId.Mainnet),
      }),
    )
  })

  it('should return mainnet common tokens in stable order when input is mainnet ETH', () => {
    const { result } = renderHook(() => useSwapOutputQuickSelectTokens(true))

    expect(result.current.numberOfOptions).toBe(5)
    expect(result.current.allCurrencyInfos.map((c) => c.currency.symbol)).toEqual([
      'ETH',
      'USDC',
      'USDT',
      'WBTC',
      'WETH',
    ])
    expect(result.current.layoutVariant).toBe('mobile-inline')
    expect(result.current.maxTokens).toBe(5)
  })

  it('should use defaultChainId when input is undefined', () => {
    mockedSwapForm.mockReturnValue(createMockSwapFormContextState({ input: undefined }))

    const { result } = renderHook(() => useSwapOutputQuickSelectTokens(true))

    expect(result.current.numberOfOptions).toBe(5)
  })

  it('should return empty when disabled', () => {
    const { result } = renderHook(() => useSwapOutputQuickSelectTokens(false))

    expect(result.current.allCurrencyInfos).toEqual([])
    expect(result.current.isLoading).toBe(false)
  })

  it('should return empty tokens and isLoading true while common bases are loading', () => {
    mockUseAllCommonBaseCurrencies.mockReturnValue(gqlResult(undefined, true))

    const { result } = renderHook(() => useSwapOutputQuickSelectTokens(true))

    expect(result.current.isLoading).toBe(true)
    expect(result.current.allCurrencyInfos).toEqual([])
    expect(result.current.numberOfOptions).toBe(0)
  })

  it('should populate tokens after loading completes', () => {
    mockUseAllCommonBaseCurrencies.mockReturnValue(gqlResult(undefined, true))
    const { result, rerender } = renderHook(() => useSwapOutputQuickSelectTokens(true))

    expect(result.current.allCurrencyInfos).toEqual([])

    mockUseAllCommonBaseCurrencies.mockReturnValue(gqlResult(mainnetQuickSelectCurrencies(), false))
    rerender({})

    expect(result.current.isLoading).toBe(false)
    expect(result.current.numberOfOptions).toBe(5)
  })

  it('should omit tokens excluded by Statsig quick_select_excluded_tokens', () => {
    const excludedMainnetUsdt: QuickSelectExcludedTokenItem[] = [
      { chainId: UniverseChainId.Mainnet, address: USDT.address },
    ]
    mockUseQuickSelectExcludedTokens.mockReturnValue(excludedMainnetUsdt)

    const { result } = renderHook(() => useSwapOutputQuickSelectTokens(true))

    expect(result.current.allCurrencyInfos.map((c) => c.currency.symbol)).toEqual([
      'ETH',
      'USDC',
      'WBTC',
      'WETH',
    ])
  })

  it('should only exclude matching chainId (Unichain USDT default does not affect mainnet USDT)', () => {
    const excludedUnichainUsdt: QuickSelectExcludedTokenItem[] = [
      { chainId: UniverseChainId.Unichain, address: USDT_UNICHAIN.address },
    ]
    mockUseQuickSelectExcludedTokens.mockReturnValue(excludedUnichainUsdt)

    const { result } = renderHook(() => useSwapOutputQuickSelectTokens(true))

    expect(result.current.allCurrencyInfos.map((c) => c.currency.symbol)).toContain('USDT')
  })
})
