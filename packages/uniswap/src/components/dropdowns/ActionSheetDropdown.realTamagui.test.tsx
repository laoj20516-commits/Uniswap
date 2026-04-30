import '@testing-library/jest-native'

import { ReactElement } from 'react'
// eslint-disable-next-line @typescript-eslint/no-restricted-imports -- RN test primitives for option rows
import { Text } from 'react-native'
import { ActionSheetDropdown } from 'uniswap/src/components/dropdowns/ActionSheetDropdown'
import { MenuItemProp } from 'uniswap/src/components/modals/ActionSheetModal'
import { ON_PRESS_EVENT_PAYLOAD } from 'uniswap/src/test/fixtures'
import { act, fireEvent, render, screen, waitFor } from 'uniswap/src/test/test-utils'

/**
 * No `jest.mock('tamagui')` here — unlike `ActionSheetDropdown.test.tsx`, this file exercises real
 * `Portal` / `AnimatePresence` so we do not ship a green test suite that mocks away webpack footguns.
 */
jest.mock('react-native', () => {
  const actualReactNative = jest.requireActual('react-native')
  const MockedView = actualReactNative.View
  MockedView.prototype.measureInWindow = (
    callback: (x: number, y: number, width: number, height: number) => void,
  ): void => {
    callback(0, 0, 100, 50)
  }
  return actualReactNative
})

const createOption = (key: string, label: string): MenuItemProp => ({
  key,
  onPress: jest.fn(),
  render: () => <Text>{label}</Text>,
})

const options: MenuItemProp[] = [createOption('option1', 'Option 1')]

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

describe('ActionSheetDropdown (real Tamagui Portal / AnimatePresence)', () => {
  it('opens dropdown content with unmocked tamagui', async () => {
    renderActionSheet(<ActionSheetDropdown options={options} />)

    expect(screen.queryByTestId('dropdown-content')).toBeNull()

    await act(async () => {
      fireEvent.press(screen.getByTestId('dropdown-toggle'), ON_PRESS_EVENT_PAYLOAD)
    })

    await waitFor(() => expect(screen.getByTestId('dropdown-content')).toBeTruthy())
  })
})
