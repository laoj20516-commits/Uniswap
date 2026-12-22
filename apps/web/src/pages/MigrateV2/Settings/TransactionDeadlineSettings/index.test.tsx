import { DEFAULT_DEADLINE_FROM_NOW } from 'constants/misc'
import TransactionDeadlineSettings from 'pages/MigrateV2/Settings/TransactionDeadlineSettings'
import store from 'state'
import { updateUserDeadline } from 'state/user/reducer'
import { fireEvent, screen } from 'test-utils/render'
import { renderAndFlush } from 'test-utils/renderAndFlush'

const renderTransactionDeadlineSettings = async () => {
  await renderAndFlush(<TransactionDeadlineSettings />)
}

const getDeadlineInput = () => screen.queryByTestId('deadline-input') as HTMLInputElement

describe('TransactionDeadlineSettings', () => {
  describe('input', () => {
    // Restore to default transaction deadline before each unit test
    beforeEach(() => {
      store.dispatch(updateUserDeadline({ userDeadline: DEFAULT_DEADLINE_FROM_NOW }))
    })
    it('is not expanded by default', async () => {
      await renderTransactionDeadlineSettings()
      const input = getDeadlineInput()
      expect(input).toBeInTheDocument()
      expect(input.parentElement?.offsetHeight).toBe(0)
    })
    it('is expanded by default when custom deadline is set', async () => {
      store.dispatch(updateUserDeadline({ userDeadline: DEFAULT_DEADLINE_FROM_NOW * 2 }))
      await renderTransactionDeadlineSettings()
      expect(getDeadlineInput()).not.toBeNull()
    })
    it('does not render default deadline as a value, but a placeholder', async () => {
      await renderTransactionDeadlineSettings()
      expect(getDeadlineInput().value).toBe('')
    })
    it('renders custom deadline above the input', async () => {
      await renderTransactionDeadlineSettings()

      fireEvent.change(getDeadlineInput(), { target: { value: '50' } })

      expect(screen.queryAllByText('50m').length).toEqual(1)
    })
    it('marks deadline as invalid if it is greater than 4320m (3 days) or 0m', async () => {
      await renderTransactionDeadlineSettings()

      const input = getDeadlineInput()
      fireEvent.change(input, { target: { value: '4321' } })
      fireEvent.change(input, { target: { value: '0' } })
      fireEvent.blur(input)

      expect(input.value).toBe('')
    })
    it('clears errors on blur and overwrites incorrect value with the latest correct value', async () => {
      await renderTransactionDeadlineSettings()

      const input = getDeadlineInput()
      fireEvent.change(input, { target: { value: '5' } })
      fireEvent.change(input, { target: { value: '4321' } })

      // Label renders latest correct value, at this point input is higlighted as invalid
      expect(screen.queryAllByText('5m').length).toEqual(1)

      fireEvent.blur(input)

      expect(input.value).toBe('5')
    })
    it('does not accept non-numerical values', async () => {
      await renderTransactionDeadlineSettings()

      const input = getDeadlineInput()
      fireEvent.change(input, { target: { value: 'c' } })

      expect(input.value).toBe('')
    })
  })
})
