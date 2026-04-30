import { SettingsToggle } from 'components/AccountDrawer/SettingsToggle'
import { act } from 'test-utils/render'
import { renderAndFlush } from 'test-utils/renderAndFlush'

describe('SettingsToggle', () => {
  it('Updates value on click', async () => {
    let mockActive = false
    const mockToggle = jest.fn().mockImplementation(() => (mockActive = !mockActive))
    const component = await renderAndFlush(
      <SettingsToggle
        dataid="testId"
        title="Test toggle"
        description="Test description"
        isActive={mockActive}
        toggle={mockToggle}
      />,
    )

    expect(mockActive).toBeFalsy()
    expect(component.container).toHaveTextContent('Test toggle')
    expect(component.container).toHaveTextContent('Test description')

    act(() => component.getByTestId('testId').click())
    expect(mockToggle).toHaveBeenCalledTimes(1)
    expect(mockActive).toBeTruthy()

    act(() => component.getByTestId('testId').click())
    expect(mockToggle).toHaveBeenCalledTimes(2)
    expect(mockActive).toBeFalsy()
  })
})
