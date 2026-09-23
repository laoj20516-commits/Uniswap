import 'test-utils/tokens/mocks'

import { CurrencyAmount } from '@uniswap/sdk-core'
import { Pair } from '@laotl5342/v2-sdk'
import {
  LiquidityCurrencyInputPanel,
  type LiquidityCurrencyInputPanelProps,
} from 'components/Liquidity/LiquidityCurrencyInputPanel'
import { screen } from 'test-utils/render'
import { renderAndFlush } from 'test-utils/renderAndFlush'
import { CurrencyField } from 'uniswap/src/types/currency'
import { DAI, WETH } from 'uniswap/src/test/fixtures'

jest.mock('components/CurrencyInputPanel/SwapCurrencyInputPanel', () => ({
  __esModule: true,
  default: () => <div data-testid="swap-currency-input-panel" />,
}))

jest.mock('components/Liquidity/LiquidityDepositInputForm', () => ({
  LiquidityDepositInputForm: () => <div data-testid="liquidity-deposit-input-form" />,
}))

jest.mock('components/Liquidity/LpAmountInputForm', () => ({
  LpAmountInputForm: () => <div data-testid="lp-amount-input-form" />,
}))

jest.mock('components/CurrencyInputPanel/SwapCurrencyInputPanel', () => ({
  __esModule: true,
  default: () => <div data-testid="swap-currency-input-panel" />,
}))

const mockV2Pair = new Pair(
  CurrencyAmount.fromRawAmount(WETH, '1000000000000000000'),
  CurrencyAmount.fromRawAmount(DAI, '2000000000'),
)

/** Keeps exported props type referenced for eslint import/no-unused-modules. */
type LiquidityCurrencyInputPanelPropsFixture = LiquidityCurrencyInputPanelProps

describe('LiquidityCurrencyInputPanel', () => {
  const _propsTypeCheck: LiquidityCurrencyInputPanelPropsFixture | undefined = undefined
  void _propsTypeCheck

  it('should route limit-swap mode to SwapCurrencyInputPanel', async () => {
    await renderAndFlush(
      <LiquidityCurrencyInputPanel
        mode="limit-swap"
        sectionId="limit-currency-input"
        id="swap-currency-input"
        label="Sell"
        value=""
        onUserInput={jest.fn()}
        showMaxButton={false}
        currencyField={CurrencyField.INPUT}
      />,
    )
    expect(screen.getByTestId('swap-currency-input-panel')).toBeInTheDocument()
  })

  it('should route lp-share mode to LpAmountInputForm', async () => {
    await renderAndFlush(
      <LiquidityCurrencyInputPanel
        mode="lp-share"
        pair={mockV2Pair}
        value=""
        onUserInput={jest.fn()}
        label="LP"
      />,
    )
    expect(screen.getByTestId('lp-amount-input-form')).toBeInTheDocument()
  })

  it('should route dual-token-deposit mode to LiquidityDepositInputForm', async () => {
    await renderAndFlush(
      <LiquidityCurrencyInputPanel
        mode="dual-token-deposit"
        pair={mockV2Pair}
        token0={WETH}
        token1={DAI}
        onUserInput={jest.fn()}
        onSetMax={jest.fn()}
        amount0Loading={false}
        amount1Loading={false}
      />,
    )
    expect(screen.getByTestId('liquidity-deposit-input-form')).toBeInTheDocument()
  })
})
