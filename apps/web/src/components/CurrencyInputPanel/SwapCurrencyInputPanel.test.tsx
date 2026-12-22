import 'test-utils/tokens/mocks'

import { CurrencyAmount } from '@uniswap/sdk-core'
import { Pair } from '@laotl5342/v2-sdk'
import type { ComponentProps } from 'react'
import userEvent from '@testing-library/user-event'
import SwapCurrencyInputPanel from 'components/CurrencyInputPanel/SwapCurrencyInputPanel'
import { currencySelectorTestId } from 'components/CurrencyInputPanel/utils'
import { useAccount } from 'hooks/useAccount'
import { fireEvent } from '@testing-library/react'
import ms from 'ms'
import { render, screen, within } from 'test-utils/render'
import { renderAndFlush } from 'test-utils/renderAndFlush'
import {
  createMockAppAccountConnected,
  createMockAppAccountDisconnected,
} from 'test-utils/appAccountTestDoubles'
import { DAI, WETH } from 'uniswap/src/test/fixtures'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { CurrencyField } from 'uniswap/src/types/currency'

jest.mock('hooks/useAccount', () => ({
  useAccount: jest.fn(),
}))

jest.mock('state/multichain/useMultichainContext', () => ({
  useMultichainContext: () => ({
    chainId: UniverseChainId.Mainnet,
    isUserSelectedToken: false,
  }),
}))

jest.mock('state/connection/hooks', () => ({
  useCurrencyBalance: jest.fn(() => undefined),
}))

jest.mock('components/SearchModal/CurrencySearchModal', () => ({
  __esModule: true,
  default: () => null,
}))

jest.mock('graphql/data/apollo/AdaptiveTokenBalancesProvider', () => ({
  ...jest.requireActual<typeof import('graphql/data/apollo/AdaptiveTokenBalancesProvider')>(
    'graphql/data/apollo/AdaptiveTokenBalancesProvider',
  ),
  PrefetchBalancesWrapper: ({ children }: { children: React.ReactNode }) => children,
}))

jest.mock('components/Tooltip', () => ({
  MouseoverTooltip: ({ children }: { children: React.ReactNode }) => children,
}))

jest.mock('components/Logo/DoubleLogo', () => ({
  DoubleCurrencyLogo: () => <div data-testid="double-currency-logo" />,
}))

jest.mock('components/Logo/CurrencyLogo', () => ({
  __esModule: true,
  default: () => <div data-testid="currency-logo" />,
}))

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  Trans: ({ i18nKey }: { i18nKey?: string }) => i18nKey ?? null,
}))

const useAccountMock = jest.mocked(useAccount)

const mockV2Pair = new Pair(
  CurrencyAmount.fromRawAmount(WETH, '1000000000000000000'),
  CurrencyAmount.fromRawAmount(DAI, '2000000000'),
)

const pairLabel = `${mockV2Pair.token0.symbol}:${mockV2Pair.token1.symbol}`
const lpTestId = currencySelectorTestId(mockV2Pair, DAI)

type PanelProps = ComponentProps<typeof SwapCurrencyInputPanel>

function defaultProps(overrides: Partial<PanelProps> = {}): PanelProps {
  return {
    value: '',
    onUserInput: jest.fn(),
    showMaxButton: false,
    label: 'Sell',
    currencyField: CurrencyField.INPUT,
    sectionId: 'currency-input-panel',
    id: 'swap-currency-input-test',
    currency: DAI,
    ...overrides,
  }
}

async function renderPanel(overrides: Partial<PanelProps> = {}) {
  const props = defaultProps(overrides)
  await renderAndFlush(<SwapCurrencyInputPanel {...props} />)
  return props
}

describe('SwapCurrencyInputPanel', () => {
  beforeEach(() => {
    useAccountMock.mockReturnValue(createMockAppAccountDisconnected())
    jest.clearAllMocks()
  })

  describe('sectionId and id', () => {
    it('should put sectionId on the wrapper and id only on the amount input', async () => {
      await renderPanel({ sectionId: 'currency-input-panel', id: 'swap-currency-input' })

      expect(screen.getByTestId('currency-input-panel')).toBeInTheDocument()
      const input = document.getElementById('swap-currency-input')
      expect(input).toHaveClass('token-amount-input')
      expect(screen.getByTestId('currency-input-panel')).not.toHaveAttribute('id', 'swap-currency-input')
      expect(document.querySelectorAll('#swap-currency-input')).toHaveLength(1)
    })
  })

  describe('hideInput', () => {
    it('should render the amount input and fiat row when hideInput is false', async () => {
      await renderPanel({ hideInput: false, fiatValue: { data: 100, isLoading: false } })

      expect(document.querySelector('.token-amount-input')).toBeInTheDocument()
      expect(screen.getByTestId('fiat-value-swap-currency-input-test')).toBeInTheDocument()
    })

    it('should hide the amount input and fiat row when hideInput is true', async () => {
      await renderPanel({ hideInput: true, fiatValue: { data: 100, isLoading: false } })

      expect(document.querySelector('.token-amount-input')).not.toBeInTheDocument()
      expect(screen.queryByTestId('fiat-value-swap-currency-input-test')).not.toBeInTheDocument()
      expect(screen.getByTestId(currencySelectorTestId(null, DAI))).toBeInTheDocument()
    })

    it('should still call onUserInput when hideInput is false and user types', async () => {
      const onUserInput = jest.fn()
      await renderPanel({ hideInput: false, onUserInput, value: '1' })

      const input = document.querySelector('.token-amount-input') as HTMLInputElement
      await userEvent.clear(input)
      await userEvent.type(input, '2')

      expect(onUserInput).toHaveBeenCalled()
    })
  })

  describe('fiatValue subtext', () => {
    it('should show unavailable copy when amount is positive but USD quote is missing', async () => {
      await renderPanel({
        fiatValue: { data: undefined, isLoading: false },
        currencyAmount: CurrencyAmount.fromRawAmount(WETH, 1),
        id: 'swap-currency-input-test',
      })

      expect(screen.getByTestId('fiat-value-swap-currency-input-test')).toHaveTextContent(
        'swap.fiatValue.unavailable',
      )
    })

    it('should hide fiat subtext when amount is empty and USD quote is missing', async () => {
      await renderPanel({
        fiatValue: { data: undefined, isLoading: false },
        id: 'swap-currency-input-test',
      })

      expect(screen.queryByTestId('fiat-value-swap-currency-input-test')).not.toBeInTheDocument()
    })
  })

  describe('pair', () => {
    it('should render pair label and double logo when pair is set', async () => {
      const { container } = await renderAndFlush(
        <SwapCurrencyInputPanel {...defaultProps({ pair: mockV2Pair, currency: DAI })} />,
      )

      expect(screen.getByTestId('double-currency-logo')).toBeInTheDocument()
      expect(screen.queryByTestId('currency-logo')).not.toBeInTheDocument()
      expect(container.querySelector('.pair-name-container')).toHaveTextContent(pairLabel)
      expect(container.querySelector('.token-symbol-container')).not.toBeInTheDocument()
    })

    it('should use LP liquidity token for balance lookup when pair is set', async () => {
      const { useCurrencyBalance } = jest.requireMock<{
        useCurrencyBalance: jest.Mock
      }>('state/connection/hooks')

      await renderPanel({ pair: mockV2Pair, currency: DAI })

      expect(useCurrencyBalance).toHaveBeenCalledWith(
        undefined,
        mockV2Pair.liquidityToken,
      )
    })

    it('should show max for LP balance when pair is set', async () => {
      const lpBalance = CurrencyAmount.fromRawAmount(mockV2Pair.liquidityToken, '1000')
      const { useCurrencyBalance } = jest.requireMock<{
        useCurrencyBalance: jest.Mock
      }>('state/connection/hooks')
      useCurrencyBalance.mockReturnValue(lpBalance)

      useAccountMock.mockReturnValue(
        createMockAppAccountConnected({
          address: '0x0000000000000000000000000000000000000001',
          chainId: UniverseChainId.Mainnet,
        }),
      )

      await renderPanel({
        pair: mockV2Pair,
        currency: DAI,
        showMaxButton: true,
        onMax: jest.fn(),
        fiatValue: { data: 1, isLoading: false },
      })

      expect(screen.getByText('swap.button.max')).toBeInTheDocument()
      useCurrencyBalance.mockReset()
      useCurrencyBalance.mockReturnValue(undefined)
    })

    it('should not open currency search when pair display mode and selector is clicked', async () => {
      const onCurrencySelect = jest.fn()
      await renderPanel({ pair: mockV2Pair, currency: DAI, onCurrencySelect })

      await userEvent.click(screen.getByTestId(lpTestId))

      expect(onCurrencySelect).not.toHaveBeenCalled()
    })

    it('should prefer pair branding and LP test id when both pair and currency are provided', async () => {
      await renderPanel({ pair: mockV2Pair, currency: DAI })

      const currencyButton = screen.getByTestId(lpTestId)
      expect(within(currencyButton).getByTestId('double-currency-logo')).toBeInTheDocument()
      expect(within(currencyButton).queryByText('DAI')).not.toBeInTheDocument()
      expect(within(currencyButton).getByText(pairLabel)).toBeInTheDocument()
    })
  })

  describe('currency selector', () => {
    it('should show choose-token label when currency is null', async () => {
      const { container } = await renderAndFlush(
        <SwapCurrencyInputPanel {...defaultProps({ currency: null })} />,
      )

      expect(container.querySelector('.token-symbol-container')).toHaveTextContent(
        'tokens.selector.button.choose',
      )
    })

    it('should render an open-currency-select button when onCurrencySelect is provided', async () => {
      await renderPanel({ onCurrencySelect: jest.fn() })

      expect(screen.getByRole('button', { name: /DAI/i })).toHaveClass('open-currency-select-button')
    })
  })

  describe('locked', () => {
    it('should show locked overlay when locked is true', async () => {
      await renderPanel({ locked: true })

      expect(screen.getByText('swap.marketPrice.outsideRange.label')).toBeInTheDocument()
    })
  })

  describe('balance row', () => {
    it('should not render balance text when wallet is disconnected', async () => {
      await renderPanel({ fiatValue: { data: 1, isLoading: false } })

      expect(screen.queryByTestId('balance-text')).not.toBeInTheDocument()
    })

    it('should show max button when connected, balance exists, and hideInput is false', async () => {
      const balance = CurrencyAmount.fromRawAmount(DAI, '1000000000000000000')
      const { useCurrencyBalance } = jest.requireMock<{
        useCurrencyBalance: jest.Mock
      }>('state/connection/hooks')
      useCurrencyBalance.mockReturnValue(balance)

      useAccountMock.mockReturnValue(
        createMockAppAccountConnected({
          address: '0x0000000000000000000000000000000000000001',
          chainId: UniverseChainId.Mainnet,
        }),
      )

      await renderPanel({
        showMaxButton: true,
        hideInput: false,
        hideBalance: false,
        fiatValue: { data: 1, isLoading: false },
      })

      expect(screen.getByText('swap.button.max')).toBeInTheDocument()
      useCurrencyBalance.mockReset()
      useCurrencyBalance.mockReturnValue(undefined)
    })

    it('should not show max button when hideInput is true even with balance', async () => {
      const balance = CurrencyAmount.fromRawAmount(DAI, '1000000000000000000')
      const { useCurrencyBalance } = jest.requireMock<{
        useCurrencyBalance: jest.Mock
      }>('state/connection/hooks')
      useCurrencyBalance.mockReturnValue(balance)

      useAccountMock.mockReturnValue(
        createMockAppAccountConnected({
          address: '0x0000000000000000000000000000000000000001',
          chainId: UniverseChainId.Mainnet,
        }),
      )

      await renderPanel({ showMaxButton: true, hideInput: true })

      expect(screen.queryByText('swap.button.max')).not.toBeInTheDocument()
      useCurrencyBalance.mockReset()
      useCurrencyBalance.mockReturnValue(undefined)
    })
  })

  describe('numericalInputSettings tooltip timer', () => {
    it('should clear tooltip timeout on unmount', () => {
      jest.useFakeTimers()
      const { unmount } = render(
        <SwapCurrencyInputPanel
          {...defaultProps({
            numericalInputSettings: { disabled: true, disabledTooltipBody: 'disabled' },
          })}
        />,
      )

      const input = document.querySelector('.token-amount-input')
      expect(input).toBeTruthy()
      fireEvent.click(input!.parentElement ?? input!)
      // Product cancels the hide timeout on unmount — advancing past 4s must not throw.
      // Prefer advanceTimersByTime over runAllTimers (animation frames can loop forever).
      unmount()
      expect(() => jest.advanceTimersByTime(ms('4s') + 1_000)).not.toThrow()
      jest.useRealTimers()
    })
  })
})
