import '@testing-library/jest-native'

import { ReactElement, ReactNode } from 'react'
// Avoid `ui/src` barrel: it pulls Unicon → react-native-skia (ESM), which Jest does not transform.
// eslint-disable-next-line @typescript-eslint/no-restricted-imports -- RN test primitives for option rows
import { Text } from 'react-native'
import { ActionSheetDropdown } from 'uniswap/src/components/dropdowns/ActionSheetDropdown'
import { MenuItemProp } from 'uniswap/src/components/modals/ActionSheetModal'
import { ON_PRESS_EVENT_PAYLOAD } from 'uniswap/src/test/fixtures'
import { act, fireEvent, render, screen, waitFor } from 'uniswap/src/test/test-utils'

jest.mock('react-native', () => {
  const actualReactNative = jest.requireActual('react-native')

  // Extend the View component to mock measureInWindow
  const MockedView = actualReactNative.View

  MockedView.prototype.measureInWindow = (
    callback: (x: number, y: number, width: number, height: number) => void,
  ): void => {
    // Provide mock measurements
    const mockX = 0
    const mockY = 0
    const mockWidth = 100
    const mockHeight = 50
    callback(mockX, mockY, mockWidth, mockHeight)
  }

  return actualReactNative
})

// `ActionSheetDropdown` imports Portal / AnimatePresence from `ui/src/tamagui/*` (webpack-safe).
// Mock those modules here — mocking `tamagui` no longer affects them.
jest.mock('ui/src/tamagui/portal', () => ({
  Portal: ({ children }: { children: ReactNode }): ReactNode => children,
}))
jest.mock('ui/src/tamagui/animatePresence', () => ({
  // Real AnimatePresence keeps nodes mounted through exit animations; Reanimated/Moti stubs never
  // finish, so `waitFor` on removal times out. Sync passthrough matches closed/open props only.
  AnimatePresence: ({ children }: { children: ReactNode }): ReactNode => children,
}))

const createOption = (key: string, label: string): MenuItemProp => ({
  key,
  onPress: jest.fn(),
  render: () => <Text>{label}</Text>,
})

const options: MenuItemProp[] = [
  createOption('option1', 'Option 1'),
  createOption('option2', 'Option 2'),
  createOption('option3', 'Option 3'),
]

/**
 * Mount + flush `useTimeout(..., 0)` in ActionSheetBackdropWithContent.
 * Fake timers + `runOnlyPendingTimers` inside `act` keeps `setShouldRender(true)` inside `act`
 * (a bare `setTimeout(0)` flush can still leave that update outside `act`).
 */
function renderActionSheet(ui: ReactElement): ReturnType<typeof render> {
  jest.useFakeTimers()
  try {
    const utils = render(ui)
    act(() => {
      jest.runOnlyPendingTimers()
    })
    return utils
  } finally {
    jest.useRealTimers()
  }
}

const openDropdown = async (): Promise<void> => {
  const toggle = screen.getByTestId('dropdown-toggle')

  await act(async () => {
    fireEvent.press(toggle, ON_PRESS_EVENT_PAYLOAD)
  })

  // Wait until is open
  await waitFor(() => expect(screen.queryByTestId('dropdown-content')).toBeTruthy())
}

describe(ActionSheetDropdown, () => {
  it('should render', () => {
    const tree = renderActionSheet(<ActionSheetDropdown options={options} />)

    expect(tree).toMatchSnapshot()
  })

  it('opens the dropdown when the toggle is pressed', async () => {
    renderActionSheet(<ActionSheetDropdown options={options} />)

    // Should be closed by default
    expect(screen.queryByTestId('dropdown-content')).toBeNull()

    await openDropdown()

    // Should render all options
    options.forEach(({ key }) => expect(screen.queryByTestId(key)).toBeTruthy())
  })

  it('closes the dropdown after pressing on a backdrop', async () => {
    const { getByTestId } = renderActionSheet(<ActionSheetDropdown options={options} />)
    await openDropdown()

    const backdrop = getByTestId('dropdown-backdrop')

    await act(async () => {
      fireEvent.press(backdrop, ON_PRESS_EVENT_PAYLOAD)
    })

    await waitFor(() => {
      expect(screen.queryByTestId('dropdown-content')).toBeNull()
    })
  })

  it('closes the dropdown after pressing on an option', async () => {
    const { getByTestId } = renderActionSheet(<ActionSheetDropdown options={options} />)

    await openDropdown()

    const option = getByTestId('option1')

    await act(async () => {
      fireEvent.press(option, ON_PRESS_EVENT_PAYLOAD)
    })

    await waitFor(() => {
      expect(screen.queryByTestId('dropdown-content')).toBeNull()
    })
  })

  it('calls the onPress function of the option after pressing on an option', async () => {
    const { getByTestId } = renderActionSheet(<ActionSheetDropdown options={options} />)

    await openDropdown()

    const option = getByTestId('option3')

    await act(async () => {
      fireEvent.press(option, ON_PRESS_EVENT_PAYLOAD)
    })

    await waitFor(() => {
      // Should call the onPress function of the option
      expect(options[2]?.onPress).toHaveBeenCalledTimes(1)
    })
  })
})
