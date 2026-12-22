import 'test-utils/tokens/mocks'

import { CurrencyAmount, Price } from '@uniswap/sdk-core'
import { LimitPriceInputPanel } from 'components/CurrencyInputPanel/LimitPriceInputPanel/LimitPriceInputPanel'
import { LimitContext } from 'state/limit/LimitContext'
import { MultichainContext } from 'state/multichain/types'
import { SwapAndLimitContext } from 'state/swap/types'
import { screen } from 'test-utils/render'
import { renderAndFlush } from 'test-utils/renderAndFlush'
import userEvent from '@testing-library/user-event'
import { DAI, USDC_MAINNET, nativeOnChain } from 'uniswap/src/constants/tokens'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { LimitsExpiry } from 'uniswap/src/types/limits'
import { SwapTab } from 'uniswap/src/types/screens/interface'
import JSBI from 'jsbi'

const mockMultichainContextValue = {
  reset: jest.fn(),
  setSelectedChainId: jest.fn(),
  setIsUserSelectedToken: jest.fn(),
  isSwapAndLimitContext: true,
  isUserSelectedToken: false,
  isMultichainContext: true,
}

const mockSwapAndLimitContextValue = {
  currencyState: {
    inputCurrency: DAI,
    outputCurrency: null,
  },
  prefilledState: {},
  setCurrencyState: jest.fn(),
  currentTab: SwapTab.Limit,
  setCurrentTab: jest.fn(),
}

const mockLimitContextValue = {
  limitState: {
    inputAmount: '',
    limitPrice: '100',
    outputAmount: '',
    expiry: LimitsExpiry.Day,
    isInputAmountFixed: true,
    limitPriceEdited: false,
    limitPriceInverted: false,
  },
  setLimitState: jest.fn(),
  derivedLimitInfo: {
    currencyBalances: {},
    parsedAmounts: {},
  },
}

describe('LimitPriceInputPanel', () => {
  it('should render the component with no currencies selected', async () => {
    const onCurrencySelect = jest.fn()
    await renderAndFlush(<LimitPriceInputPanel onCurrencySelect={onCurrencySelect} />)
    expect(screen.getByText('Limit price')).toBeVisible()
    expect(screen.getByPlaceholderText('0')).toBeVisible()
    const priceInput = screen.getByPlaceholderText('0')
    expect(priceInput).toHaveAttribute('id', 'limit-price-input')
    expect(priceInput).toHaveAttribute('name', 'limit-price-input')
    expect(screen.getByText('Market')).toBeVisible()
    expect(screen.getByText('+1%')).toBeVisible()
    expect(screen.getByText('+5%')).toBeVisible()
    expect(screen.getByText('+10%')).toBeVisible()
    // TODO(WEB-7196): re-enable snapshot test once VisuallyHidden issue is resolved
    // expect(result.container.firstChild).toMatchSnapshot()
  })

  it('should render correct subheader with inputCurrency defined, but no price', async () => {
    const onCurrencySelect = jest.fn()
    await renderAndFlush(
      <MultichainContext.Provider value={mockMultichainContextValue}>
        <SwapAndLimitContext.Provider value={mockSwapAndLimitContextValue}>
          <LimitPriceInputPanel onCurrencySelect={onCurrencySelect} />
        </SwapAndLimitContext.Provider>
      </MultichainContext.Provider>,
    )
    expect(screen.getByText('Limit price')).toBeVisible()
    expect(screen.getByPlaceholderText('0')).toBeVisible()
    // TODO(WEB-7196): re-enable snapshot test once VisuallyHidden issue is resolved
    // expect(result.container.firstChild).toMatchSnapshot()
  })

  it('should render correct subheader with input currency and limit price defined', async () => {
    const onCurrencySelect = jest.fn()
    await renderAndFlush(
      <MultichainContext.Provider value={mockMultichainContextValue}>
        <SwapAndLimitContext.Provider value={mockSwapAndLimitContextValue}>
          <LimitContext.Provider value={mockLimitContextValue}>
            <LimitPriceInputPanel onCurrencySelect={onCurrencySelect} />
          </LimitContext.Provider>
        </SwapAndLimitContext.Provider>
      </MultichainContext.Provider>,
    )
    expect(screen.getByText('DAI')).toBeVisible()
    expect(screen.getByPlaceholderText('0')).toBeVisible()
  })

  it('should render the output currency when defined', async () => {
    const onCurrencySelect = jest.fn()
    const { container } = await renderAndFlush(
      <MultichainContext.Provider value={mockMultichainContextValue}>
        <SwapAndLimitContext.Provider
          value={{
            ...mockSwapAndLimitContextValue,
            currencyState: {
              ...mockSwapAndLimitContextValue.currencyState,
              outputCurrency: USDC_MAINNET,
            },
          }}
        >
          <LimitContext.Provider value={mockLimitContextValue}>
            <LimitPriceInputPanel onCurrencySelect={onCurrencySelect} />
          </LimitContext.Provider>
        </SwapAndLimitContext.Provider>
      </MultichainContext.Provider>,
    )
    expect(screen.getByText('DAI')).toBeVisible()
    expect(container.querySelector('.token-symbol-container')).toHaveTextContent('USDC')
    expect(screen.getByPlaceholderText('0')).toBeVisible()
  })

  it('should apply Trading API midPriceFormatted when Market preset is selected', async () => {
    const onCurrencySelect = jest.fn()
    const setLimitState = jest.fn()
    const eth = nativeOnChain(UniverseChainId.Mainnet)
    // Price that would format to a different SwapTradeAmount than the API mid string.
    const marketPrice = new Price({
      baseAmount: CurrencyAmount.fromRawAmount(eth, JSBI.exponentiate(JSBI.BigInt(10), JSBI.BigInt(18))),
      quoteAmount: CurrencyAmount.fromRawAmount(
        USDC_MAINNET,
        JSBI.BigInt('1877340000'), // 1877.34 USDC (6 decimals)
      ),
    })
    const apiMid = '1877.35'

    await renderAndFlush(
      <MultichainContext.Provider value={mockMultichainContextValue}>
        <SwapAndLimitContext.Provider
          value={{
            ...mockSwapAndLimitContextValue,
            currencyState: {
              inputCurrency: eth,
              outputCurrency: USDC_MAINNET,
            },
          }}
        >
          <LimitContext.Provider
            value={{
              ...mockLimitContextValue,
              setLimitState,
              limitState: {
                ...mockLimitContextValue.limitState,
                limitPrice: '1900',
                limitPriceEdited: true,
              },
              derivedLimitInfo: {
                ...mockLimitContextValue.derivedLimitInfo,
                marketPrice,
                marketMidPriceStrings: { straight: apiMid, inverted: '0.000532' },
              },
            }}
          >
            <LimitPriceInputPanel onCurrencySelect={onCurrencySelect} />
          </LimitContext.Provider>
        </SwapAndLimitContext.Provider>
      </MultichainContext.Provider>,
    )

    await userEvent.click(screen.getByText('Market'))

    expect(setLimitState).toHaveBeenCalled()
    const updater = setLimitState.mock.calls.find((call) => typeof call[0] === 'function')?.[0]
    expect(updater).toBeDefined()
    expect(updater(mockLimitContextValue.limitState)).toMatchObject({
      limitPrice: apiMid,
      limitPriceEdited: true,
    })
  })
})
