import { renderHook } from '@testing-library/react-native'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { useSwapFormContext } from 'uniswap/src/features/transactions/swap/contexts/SwapFormContext'
import { useChainId } from 'uniswap/src/features/transactions/swap/form/body/SwapTokenSelector/hooks/useChainId'
import { CurrencyField } from 'uniswap/src/types/currency'

jest.mock('uniswap/src/features/transactions/swap/contexts/SwapFormContext', () => ({
  useSwapFormContext: jest.fn(),
}))

jest.mock('uniswap/src/features/chains/hooks/useEnabledChains', () => ({
  useEnabledChains: jest.fn(() => ({
    isTestnetModeEnabled: false,
    defaultChainId: 1,
  })),
}))

const mockedUseSwapFormContext = jest.mocked(useSwapFormContext)

describe('useChainId', () => {
  it('should return undefined for output selector when output chain filter is unset on mainnet', () => {
    mockedUseSwapFormContext.mockReturnValue({
      filteredChainIds: { [CurrencyField.INPUT]: UniverseChainId.Mainnet },
      selectingCurrencyField: CurrencyField.OUTPUT,
      input: { chainId: UniverseChainId.Mainnet },
    } as ReturnType<typeof useSwapFormContext>)

    const { result } = renderHook(() => useChainId())

    expect(result.current).toBeUndefined()
  })

  it('should return persisted output chain filter when set', () => {
    mockedUseSwapFormContext.mockReturnValue({
      filteredChainIds: { [CurrencyField.OUTPUT]: UniverseChainId.Base },
      selectingCurrencyField: CurrencyField.OUTPUT,
      input: { chainId: UniverseChainId.Mainnet },
    } as ReturnType<typeof useSwapFormContext>)

    const { result } = renderHook(() => useChainId())

    expect(result.current).toBe(UniverseChainId.Base)
  })
})
