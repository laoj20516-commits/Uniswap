import { DAI, USDC_MAINNET } from 'uniswap/src/constants/tokens'
import type { SwapFormContextState } from 'uniswap/src/features/transactions/swap/contexts/SwapFormContext'
import { getDefaultState } from 'uniswap/src/features/transactions/swap/contexts/swapFormDefaults'
import type { DerivedSwapInfo } from 'uniswap/src/features/transactions/swap/types/derivedSwapInfo'
import type { TradeWithStatus } from 'uniswap/src/features/transactions/swap/types/trade'
import { createMockDerivedSwapInfo } from 'uniswap/src/test/fixtures/transactions/swap'

type DerivedSwapInfoPatch = Omit<Partial<DerivedSwapInfo>, 'trade'> & {
  trade?: Partial<TradeWithStatus>
}

type SwapFormContextStateOverrides = Omit<Partial<SwapFormContextState>, 'derivedSwapInfo'> & {
  derivedSwapInfo?: DerivedSwapInfoPatch
}

function mergeDerivedSwapInfo(
  base: DerivedSwapInfo,
  patch?: DerivedSwapInfoPatch,
): DerivedSwapInfo {
  if (!patch) {
    return base
  }

  return {
    ...base,
    ...patch,
    trade: patch.trade ? { ...base.trade, ...patch.trade } : base.trade,
    currencies: patch.currencies ? { ...base.currencies, ...patch.currencies } : base.currencies,
    currencyAmounts: patch.currencyAmounts
      ? { ...base.currencyAmounts, ...patch.currencyAmounts }
      : base.currencyAmounts,
    currencyAmountsUSDValue: patch.currencyAmountsUSDValue
      ? { ...base.currencyAmountsUSDValue, ...patch.currencyAmountsUSDValue }
      : base.currencyAmountsUSDValue,
    currencyBalances: patch.currencyBalances
      ? { ...base.currencyBalances, ...patch.currencyBalances }
      : base.currencyBalances,
  }
}

export function createMockSwapFormContextState(
  overrides: SwapFormContextStateOverrides = {},
): SwapFormContextState {
  const defaultDerived = createMockDerivedSwapInfo(
    USDC_MAINNET,
    DAI,
    '1000000',
    '1000000000000000000',
  )
  const { derivedSwapInfo: derivedSwapInfoPatch, ...swapFormOverrides } = overrides
  const derivedSwapInfo = mergeDerivedSwapInfo(defaultDerived, derivedSwapInfoPatch)

  return {
    amountUpdatedTimeRef: { current: 0 },
    exactAmountFiatRef: { current: '' },
    exactAmountTokenRef: { current: '' },
    updateSwapForm: jest.fn(),
    ...getDefaultState(derivedSwapInfo.chainId),
    ...swapFormOverrides,
    derivedSwapInfo,
  }
}
