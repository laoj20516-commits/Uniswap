import { act, fireEvent } from '@testing-library/react-native'
import { MenuContent } from 'uniswap/src/components/menus/ContextMenuContent.native'
import { ON_PRESS_EVENT_PAYLOAD } from 'uniswap/src/test/fixtures'
import { renderWithProviders } from 'uniswap/src/test/render'

/** Flush Tamagui / RN Animated timers after interactions (same pattern as ContextMenuV2.web.test). */
function flushInteractionTimers(): void {
  act(() => {
    jest.advanceTimersByTime(300)
  })
}

describe('MenuContent (native)', () => {
  beforeEach(() => {
    jest.useFakeTimers({ advanceTimers: true })
  })

  afterEach(() => {
    act(() => {
      jest.runOnlyPendingTimers()
    })
    jest.useRealTimers()
  })

  it('renders option labels in a Flex shell (no web div)', () => {
    const { getByText } = renderWithProviders(
      <MenuContent
        items={[
          { label: 'First', onPress: jest.fn() },
          { label: 'Second', onPress: jest.fn() },
        ]}
      />,
    )

    flushInteractionTimers()
    expect(getByText('First')).toBeTruthy()
    expect(getByText('Second')).toBeTruthy()
  })

  it('should invoke onPress and onPressAny when a row is pressed', () => {
    const onPress = jest.fn()
    const onPressAny = jest.fn()
    const { getByText } = renderWithProviders(
      <MenuContent items={[{ label: 'Tap me', onPress }]} onPressAny={onPressAny} />,
    )

    act(() => {
      fireEvent.press(getByText('Tap me'), ON_PRESS_EVENT_PAYLOAD)
      jest.advanceTimersByTime(300)
    })

    expect(onPress).toHaveBeenCalledTimes(1)
    expect(onPressAny).toHaveBeenCalledWith({
      name: 'Tap me',
      index: 0,
      indexPath: [0],
    })
  })
})
