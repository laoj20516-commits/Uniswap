import userEvent from '@testing-library/user-event'
import { SettingsToggle } from 'components/AccountDrawer/SettingsToggle'
import { screen } from 'test-utils/render'
import { renderAndFlush } from 'test-utils/renderAndFlush'

describe('SettingsToggle', () => {
  it('Updates value on click', async () => {
    const user = userEvent.setup()
    let mockActive = false
    const mockToggle = jest.fn().mockImplementation(() => (mockActive = !mockActive))
    await renderAndFlush(
      <SettingsToggle
        dataid="testId"
        title="Test toggle"
        description="Test description"
        isActive={mockActive}
        toggle={mockToggle}
      />,
    )

    expect(mockActive).toBeFalsy()
    expect(screen.getByText('Test toggle')).toBeInTheDocument()
    expect(screen.getByText('Test description')).toBeInTheDocument()

    await user.click(screen.getByRole('switch'))
    expect(mockToggle).toHaveBeenCalledTimes(1)
    expect(mockActive).toBeTruthy()

    await user.click(screen.getByRole('switch'))
    expect(mockToggle).toHaveBeenCalledTimes(2)
    expect(mockActive).toBeFalsy()
  })
})
