import { act, fireEvent, screen } from '@testing-library/react-native'
import { ClaimUnitagContent } from 'uniswap/src/features/unitags/ClaimUnitagContent'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'
import { renderWithProviders } from 'uniswap/src/test/render'
import { MobileScreens } from 'uniswap/src/types/screens/mobile'
import { ONE_SECOND_MS } from 'utilities/src/time/time'

jest.mock('uniswap/src/features/unitags/hooks/useCanClaimUnitagName', () => ({
  getUnitagFormatError: jest.fn(() => undefined),
  useCanClaimUnitagName: jest.fn(() => ({
    error: undefined,
    loading: false,
    available: true,
  })),
}))

jest.mock('uniswap/src/features/unitags/UnitagInfoModal', () => ({
  UnitagInfoModal: (): null => null,
}))

jest.mock('uniswap/src/features/telemetry/send', () => ({
  sendAnalyticsEvent: jest.fn(),
}))

describe('ClaimUnitagContent', () => {
  beforeEach(() => {
    jest.useFakeTimers()
  })

  afterEach(() => {
    jest.useRealTimers()
    jest.clearAllMocks()
  })

  it('should expose a single Continue pressable host', () => {
    renderWithProviders(<ClaimUnitagContent entryPoint={MobileScreens.Home} />)

    expect(screen.getAllByTestId(TestID.Continue)).toHaveLength(1)
  })

  it('should keep Continue disabled when unitag input is empty', () => {
    renderWithProviders(<ClaimUnitagContent entryPoint={MobileScreens.Home} />)

    expect(screen.getByTestId(TestID.Continue)).toBeDisabled()
  })

  it('should call onComplete when Continue is pressed for an available unitag', async () => {
    const onComplete = jest.fn()
    renderWithProviders(
      <ClaimUnitagContent entryPoint={MobileScreens.Home} onComplete={onComplete} />,
    )

    fireEvent.changeText(screen.getByTestId(TestID.WalletNameInput), 'alice')

    await act(async () => {
      jest.advanceTimersByTime(700)
    })

    const continueButton = screen.getByTestId(TestID.Continue)
    expect(continueButton).not.toBeDisabled()
    fireEvent.press(continueButton)

    await act(async () => {
      // navigateWithAnimation waits initialDelay + translateYDuration
      jest.advanceTimersByTime(ONE_SECOND_MS + ONE_SECOND_MS / 2)
    })

    expect(onComplete).toHaveBeenCalledWith('alice')
    expect(screen.getAllByTestId(TestID.Continue)).toHaveLength(1)
  })
})
