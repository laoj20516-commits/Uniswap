import { renderHook } from '@testing-library/react-native'
import { useAllCommonBaseCurrencies } from 'uniswap/src/components/TokenSelector/hooks/useAllCommonBaseCurrencies'
import { useCurrencies } from 'uniswap/src/components/TokenSelector/hooks/useCurrencies'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { buildNativeCurrencyId, buildWrappedNativeCurrencyId } from 'uniswap/src/utils/currencyId'

jest.mock('uniswap/src/components/TokenSelector/hooks/useCurrencies', () => ({
  useCurrencies: jest.fn(() => ({
    data: [],
    loading: false,
    error: undefined,
    refetch: jest.fn(),
  })),
}))

jest.mock('uniswap/src/features/chains/hooks/useEnabledChains', () => ({
  useEnabledChains: (): { isTestnetModeEnabled: boolean } => ({ isTestnetModeEnabled: false }),
}))

const mockUseCurrencies = useCurrencies as jest.MockedFunction<typeof useCurrencies>

describe('useAllCommonBaseCurrencies', () => {
  beforeEach(() => {
    mockUseCurrencies.mockClear()
  })

  it('requests native and wrapped mainnet for quick-select (matches official)', () => {
    renderHook(() => useAllCommonBaseCurrencies())
    const [currencyIds] = mockUseCurrencies.mock.calls[0] ?? []
    expect(currencyIds).toContain(buildNativeCurrencyId(UniverseChainId.Mainnet))
    expect(currencyIds).toContain(buildWrappedNativeCurrencyId(UniverseChainId.Mainnet))
  })
})
