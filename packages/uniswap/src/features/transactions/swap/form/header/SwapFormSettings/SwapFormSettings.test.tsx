import { act, fireEvent, screen, waitFor } from '@testing-library/react-native'
import type { ComponentProps, JSX } from 'react'
import * as blurBeforeOverlay from 'ui/src/components/modal/blurActiveElementBeforeOverlay'
import { useAccountMeta } from 'uniswap/src/contexts/UniswapContext'
import { AccountType } from 'uniswap/src/features/accounts/types'
import { TransactionSettingsContextProvider } from 'uniswap/src/features/transactions/components/settings/contexts/TransactionSettingsContext'
import {
  initialTransactionSettingsState,
  TransactionSettingKey,
} from 'uniswap/src/features/transactions/components/settings/slice'
import type { TransactionSettingConfig } from 'uniswap/src/features/transactions/components/settings/types'
import { SwapFormSettings } from 'uniswap/src/features/transactions/swap/form/header/SwapFormSettings/SwapFormSettings'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'
import { renderWithProviders } from 'uniswap/src/test/render'
import { dismissNativeKeyboard } from 'utilities/src/device/keyboard/dismissNativeKeyboard'

jest.mock('ui/src/components/icons/CloseIconWithHover', () => ({
  CloseIconWithHover: (): null => null,
}))

jest.mock('utilities/src/platform', () => ({
  ...jest.requireActual<typeof import('utilities/src/platform')>('utilities/src/platform'),
  isInterface: jest.fn(() => true),
  isMobileApp: jest.fn(() => false),
  isExtension: jest.fn(() => false),
  isMobileWeb: jest.fn(() => false),
}))

jest.mock('utilities/src/device/keyboard/dismissNativeKeyboard', () => ({
  dismissNativeKeyboard: jest.fn(),
}))

jest.mock('uniswap/src/contexts/UniswapContext', () => ({
  ...jest.requireActual<typeof import('uniswap/src/contexts/UniswapContext')>(
    'uniswap/src/contexts/UniswapContext',
  ),
  useAccountMeta: jest.fn(),
}))

jest.mock(
  'uniswap/src/features/transactions/components/settings/TransactionSettingsModal/TransactionSettingsModal',
  () => {
    const { Text } = require('react-native')
    return {
      TransactionSettingsModal: ({
        isOpen,
        onClose,
      }: {
        isOpen: boolean
        onClose: () => void
      }): JSX.Element | null =>
        isOpen ? (
          <Text testID="transaction-settings-modal-open" onPress={onClose}>
            settings-open
          </Text>
        ) : null,
    }
  },
)

jest.mock(
  'uniswap/src/features/transactions/swap/form/header/SwapFormSettings/SlippageWarningModal',
  () => {
    const { Text } = require('react-native')
    return {
      __esModule: true,
      default: ({ isOpen }: { isOpen: boolean }): JSX.Element | null =>
        isOpen ? <Text testID="slippage-warning-modal">slippage-warning</Text> : null,
    }
  },
)

jest.mock('uniswap/src/features/transactions/modals/ViewOnlyModal', () => {
  const { Text } = require('react-native')
  return {
    ViewOnlyModal: ({ isOpen }: { isOpen: boolean }): JSX.Element | null =>
      isOpen ? <Text testID="view-only-modal">view-only</Text> : null,
  }
})

// `jest-setup.js` stubs this context; restore the real provider for integration-style tests here.
jest.mock(
  'uniswap/src/features/transactions/components/settings/contexts/TransactionSettingsContext',
  () =>
    jest.requireActual(
      'uniswap/src/features/transactions/components/settings/contexts/TransactionSettingsContext',
    ),
)

const mockSettings: TransactionSettingConfig[] = [
  {
    renderTitle: () => 'Slippage',
    Control: () => null,
  },
]

function renderSwapFormSettings(
  props?: Partial<ComponentProps<typeof SwapFormSettings>> & {
    settingKey?: TransactionSettingKey
    preloadedSlippage?: Partial<typeof initialTransactionSettingsState>
  },
): ReturnType<typeof renderWithProviders> {
  const {
    settingKey = TransactionSettingKey.Swap,
    preloadedSlippage,
    ...swapFormSettingsProps
  } = props ?? {}

  return renderWithProviders(
    <TransactionSettingsContextProvider settingKey={settingKey} autoSlippageTolerance={0.5}>
      <SwapFormSettings settings={mockSettings} {...swapFormSettingsProps} />
    </TransactionSettingsContextProvider>,
    {
      preloadedState: {
        transactionSettings: {
          [TransactionSettingKey.Swap]: {
            ...initialTransactionSettingsState,
            autoSlippageTolerance: 0.5,
            ...preloadedSlippage,
          },
          [TransactionSettingKey.LP]: initialTransactionSettingsState,
        },
      },
    },
  )
}

describe('SwapFormSettings', () => {
  beforeEach(() => {
    jest.useRealTimers()
    jest.clearAllMocks()
    jest.mocked(useAccountMeta).mockReturnValue({
      address: '0x1234567890123456789012345678901234567890',
      type: AccountType.SignerMnemonic,
    })
  })

  afterEach(() => {
    jest.useRealTimers()
  })

  it('should render the settings button for a standard wallet', async () => {
    renderSwapFormSettings()

    expect(await screen.findByTestId(TestID.SwapSettings)).toBeTruthy()
    expect(screen.queryByTestId('view-only-modal')).toBeNull()
  })

  it('should render ViewOnlyButton for a readonly wallet', async () => {
    jest.mocked(useAccountMeta).mockReturnValue({
      address: '0x1234567890123456789012345678901234567890',
      type: AccountType.Readonly,
    })

    renderSwapFormSettings()

    fireEvent.press(await screen.findByText('View-only'))
    expect(await screen.findByTestId('view-only-modal')).toBeTruthy()
    expect(screen.queryByTestId(TestID.SwapSettings)).toBeNull()
  })

  it('should open transaction settings and call blurActiveElementBeforeOverlay on first press', async () => {
    const blurSpy = jest.spyOn(blurBeforeOverlay, 'blurActiveElementBeforeOverlay')

    renderSwapFormSettings()

    fireEvent.press(await screen.findByTestId(TestID.SwapSettings))

    expect(await screen.findByTestId('transaction-settings-modal-open')).toBeTruthy()
    expect(blurSpy).toHaveBeenCalledTimes(1)
    expect(dismissNativeKeyboard).toHaveBeenCalled()
  })

  it('should notify onSettingsVisibilityChange when settings open and close', async () => {
    const onSettingsVisibilityChange = jest.fn()

    renderSwapFormSettings({ onSettingsVisibilityChange })

    fireEvent.press(await screen.findByTestId(TestID.SwapSettings))
    await waitFor(() => {
      expect(onSettingsVisibilityChange).toHaveBeenCalledWith(true)
    })

    fireEvent.press(screen.getByTestId('transaction-settings-modal-open'))
    await waitFor(() => {
      expect(onSettingsVisibilityChange).toHaveBeenCalledWith(false)
    })
  })

  it('should close settings without slippage warning when slippage is below threshold', async () => {
    renderSwapFormSettings({
      preloadedSlippage: {
        customSlippageTolerance: 5,
        slippageWarningModalSeen: false,
      },
    })

    fireEvent.press(await screen.findByTestId(TestID.SwapSettings))
    expect(await screen.findByTestId('transaction-settings-modal-open')).toBeTruthy()

    fireEvent.press(screen.getByTestId(TestID.SwapSettings))
    await waitFor(() => {
      expect(screen.queryByTestId('transaction-settings-modal-open')).toBeNull()
    })
    expect(screen.queryByTestId('slippage-warning-modal')).toBeNull()
  })

  it('should show slippage warning modal after closing settings with high custom slippage on web', async () => {
    const onSettingsVisibilityChange = jest.fn()

    const { store } = renderSwapFormSettings({
      onSettingsVisibilityChange,
      preloadedSlippage: {
        customSlippageTolerance: 25,
        slippageWarningModalSeen: false,
        autoSlippageTolerance: 0.5,
      },
    })

    fireEvent.press(await screen.findByTestId(TestID.SwapSettings))
    expect(await screen.findByTestId('transaction-settings-modal-open')).toBeTruthy()

    jest.useFakeTimers()
    fireEvent.press(screen.getByTestId(TestID.SwapSettings))
    act(() => {
      jest.advanceTimersByTime(80)
    })
    jest.useRealTimers()

    expect(await screen.findByTestId('slippage-warning-modal')).toBeTruthy()
    expect(onSettingsVisibilityChange).toHaveBeenCalledWith(false)
    expect(store.getState().transactionSettings.swap.slippageWarningModalSeen).toBe(true)
  })

  it('should not show custom slippage on the button when isBridgeTrade is true', async () => {
    renderSwapFormSettings({
      isBridgeTrade: true,
      preloadedSlippage: { customSlippageTolerance: 5 },
    })

    const settingsButton = await screen.findByTestId(TestID.SwapSettings)
    expect(settingsButton).toBeTruthy()
    expect(screen.queryByText('5%')).toBeNull()
  })
})
