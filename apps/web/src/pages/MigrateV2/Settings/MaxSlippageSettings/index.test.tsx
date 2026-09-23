import { Percent } from '@uniswap/sdk-core'
import MaxSlippageSettings from 'pages/MigrateV2/Settings/MaxSlippageSettings'
import store from 'state'
import { updateUserSlippageTolerance } from 'state/user/reducer'
import { SlippageTolerance } from 'state/user/types'
import { fireEvent, screen } from 'test-utils/render'
import { renderAndFlush } from 'test-utils/renderAndFlush'

const AUTO_SLIPPAGE = new Percent(5, 10_000)

const renderSlippageSettings = async () => {
  await renderAndFlush(<MaxSlippageSettings autoSlippage={AUTO_SLIPPAGE} />)
}

// Switch to custom mode by tapping on `Custom` label
const switchToCustomSlippage = () => {
  fireEvent.click(screen.getByText('Custom'))
}

const getSlippageInput = () => screen.queryByTestId('slippage-input') as HTMLInputElement

describe('MaxSlippageSettings', () => {
  describe('input', () => {
    // Restore to default slippage before each unit test
    beforeEach(() => {
      store.dispatch(updateUserSlippageTolerance({ userSlippageTolerance: SlippageTolerance.Auto }))
    })
    it('is not expanded by default', async () => {
      await renderSlippageSettings()
      const input = getSlippageInput()
      expect(input).toBeInTheDocument()
      expect(input.parentElement?.offsetHeight).toBe(0)
    })
    it('is expanded by default when custom slippage is set', async () => {
      store.dispatch(updateUserSlippageTolerance({ userSlippageTolerance: 10 }))
      await renderSlippageSettings()
      expect(getSlippageInput()).not.toBeNull()
    })
    it('does not render auto slippage as a value, but a placeholder', async () => {
      await renderSlippageSettings()
      switchToCustomSlippage()

      expect(getSlippageInput().value).toBe('')
    })
    it('renders custom slippage above the input', async () => {
      await renderSlippageSettings()
      switchToCustomSlippage()

      fireEvent.change(getSlippageInput(), { target: { value: '0.5' } })

      expect(screen.queryAllByText('0.5%').length).toEqual(1)
    })
    it('updates input value on blur with the slippage in store', async () => {
      await renderSlippageSettings()
      switchToCustomSlippage()

      const input = getSlippageInput()
      fireEvent.change(input, { target: { value: '0.5' } })
      fireEvent.blur(input)

      expect(input.value).toBe('0.5')
    })
    it('clears errors on blur and overwrites incorrect value with the latest correct value', async () => {
      await renderSlippageSettings()
      switchToCustomSlippage()

      const input = getSlippageInput()
      fireEvent.change(input, { target: { value: '5' } })
      fireEvent.change(input, { target: { value: '50' } })
      fireEvent.change(input, { target: { value: '500' } })
      fireEvent.blur(input)

      expect(input.value).toBe('50')
    })
    it('does not allow to enter more than 2 digits after the decimal point', async () => {
      await renderSlippageSettings()
      switchToCustomSlippage()

      const input = getSlippageInput()
      fireEvent.change(input, { target: { value: '0.01' } })
      fireEvent.change(input, { target: { value: '0.011' } })

      expect(input.value).toBe('0.01')
    })
    it('does not accept non-numerical values', async () => {
      await renderSlippageSettings()
      switchToCustomSlippage()

      const input = getSlippageInput()
      fireEvent.change(input, { target: { value: 'c' } })

      expect(input.value).toBe('')
    })
    it('does not set slippage when user enters `.` value', async () => {
      await renderSlippageSettings()
      switchToCustomSlippage()

      const input = getSlippageInput()
      fireEvent.change(input, { target: { value: '.' } })
      expect(input.value).toBe('.')

      fireEvent.blur(input)
      expect(input.value).toBe('')
    })
  })
})
