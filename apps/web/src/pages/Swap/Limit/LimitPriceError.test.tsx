import { LimitPriceErrorType } from 'components/CurrencyInputPanel/LimitPriceInputPanel/useCurrentPriceAdjustment'
import { LimitPriceError } from 'pages/Swap/Limit/LimitPriceError'
import { screen } from 'test-utils/render'
import { renderAndFlush } from 'test-utils/renderAndFlush'
import { DAI, USDC_MAINNET } from 'uniswap/src/constants/tokens'

describe('LimitPriceError', () => {
  it.each([
    [true, 10, /Buying USDC above market price/i, /10% higher than market/i],
    [false, 10, /Selling DAI below market price/i, /10% lower than market/i],
    [true, -10, /Buying USDC above market price/i, /10% higher than market/i],
    [false, -10, /Selling DAI below market price/i, /10% lower than market/i],
  ])(
    'renders the limit price error correctly, inverted %p change %p',
    async (inverted, change, titlePattern, descriptionPattern) => {
      await renderAndFlush(
        <LimitPriceError
          inputCurrency={DAI}
          outputCurrency={USDC_MAINNET}
          priceInverted={inverted}
          priceAdjustmentPercentage={change}
          priceError={LimitPriceErrorType.BELOW_MARKET}
        />,
      )
      expect(screen.getByText(titlePattern)).toBeInTheDocument()
      expect(screen.getByText(descriptionPattern)).toBeInTheDocument()
    },
  )

  it('renders the limit price error correctly when there is a calculation error', async () => {
    await renderAndFlush(
      <LimitPriceError
        inputCurrency={DAI}
        outputCurrency={USDC_MAINNET}
        priceInverted={false}
        priceAdjustmentPercentage={0}
        priceError={LimitPriceErrorType.CALCULATION_ERROR}
      />,
    )
    expect(screen.getByText(/Market price not available/i)).toBeInTheDocument()
    expect(screen.getByText(/unable to calculate the current market price/i)).toBeInTheDocument()
  })
})
