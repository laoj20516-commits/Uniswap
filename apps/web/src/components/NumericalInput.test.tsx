import { Input } from 'components/NumericalInput'
import { screen } from 'test-utils/render'
import { renderAndFlush } from 'test-utils/renderAndFlush'

/**
 * Form-field identity closed-loop (Chrome Issues: id/name).
 * Use {@link renderAndFlush}: sync `render` leaves ConnectionProvider → useCsrfToken
 * setState outside act (jest-fail-on-console). Production CSRF path stays real (nock).
 */
describe('NumericalInput form-field identity closed-loop', () => {
  it('should always render non-empty id and name when none are provided', async () => {
    await renderAndFlush(<Input value="" onUserInput={jest.fn()} />)
    const input = screen.getByPlaceholderText('0')
    expect(input).toHaveAttribute('id', 'token-amount-input')
    expect(input).toHaveAttribute('name', 'token-amount-input')
  })

  it('should not treat empty-string id/name as present', async () => {
    await renderAndFlush(<Input value="" onUserInput={jest.fn()} id="" name="" />)
    const input = screen.getByPlaceholderText('0')
    expect(input.getAttribute('id')?.trim().length).toBeGreaterThan(0)
    expect(input.getAttribute('name')?.trim().length).toBeGreaterThan(0)
  })

  it('should honor explicit id and derive matching name', async () => {
    await renderAndFlush(<Input value="1" onUserInput={jest.fn()} id="currency-input-panel" />)
    const input = screen.getByDisplayValue('1')
    expect(input).toHaveAttribute('id', 'currency-input-panel')
    expect(input).toHaveAttribute('name', 'currency-input-panel')
  })
})
