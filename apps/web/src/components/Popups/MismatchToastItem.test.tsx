import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MismatchToastItem } from 'components/Popups/MismatchToastItem'
import { useAccount } from 'hooks/useAccount'
import { useModalState } from 'hooks/useModalState'
import { createMockAppAccountConnected } from 'test-utils/appAccountTestDoubles'
import { renderAndFlush } from 'test-utils/renderAndFlush'
import { getAddress } from 'viem'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { InterfaceEventNameLocal } from 'uniswap/src/features/telemetry/events'
import { sendAnalyticsEvent } from 'uniswap/src/features/telemetry/send.web'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

jest.mock('hooks/useAccount', () => ({
  useAccount: jest.fn(),
}))

jest.mock('hooks/useModalState', () => ({
  useModalState: jest.fn(),
}))

jest.mock('uniswap/src/features/telemetry/send.web', () => ({
  sendAnalyticsEvent: jest.fn(),
}))

const useAccountMock = jest.mocked(useAccount)
const useModalStateMock = jest.mocked(useModalState)
const sendAnalyticsEventMock = jest.mocked(sendAnalyticsEvent)

describe('MismatchToastItem', () => {
  const openModal = jest.fn()
  const onDismiss = jest.fn()

  beforeEach(() => {
    openModal.mockClear()
    onDismiss.mockClear()
    sendAnalyticsEventMock.mockClear()
    useAccountMock.mockReturnValue(
      createMockAppAccountConnected({
        address: getAddress('0x0000000000000000000000000000000000000001'),
        chainId: UniverseChainId.Mainnet,
      }),
    )
    useModalStateMock.mockReturnValue({
      isOpen: false,
      openModal,
      closeModal: jest.fn(),
      onClose: jest.fn(),
      toggleModal: jest.fn(),
    })
  })

  it('should expose a single mismatch toast test id', async () => {
    await renderAndFlush(<MismatchToastItem onDismiss={onDismiss} />)

    expect(screen.getAllByTestId(TestID.MismatchToast)).toHaveLength(1)
    const toast = screen.getByTestId(TestID.MismatchToast)
    expect(within(toast).getByText('Limited wallet support')).toBeInTheDocument()
    expect(within(toast).getByText('Some features are not supported by your connected wallet.')).toBeInTheDocument()
    expect(within(toast).getByText('View details')).toBeInTheDocument()
  })

  it('should open the mismatch modal and dismiss when View details is clicked', async () => {
    const user = userEvent.setup()
    await renderAndFlush(<MismatchToastItem onDismiss={onDismiss} />)

    await user.click(within(screen.getByTestId(TestID.MismatchToast)).getByText('View details'))

    expect(openModal).toHaveBeenCalledTimes(1)
    expect(onDismiss).toHaveBeenCalledTimes(1)
    expect(sendAnalyticsEventMock).toHaveBeenCalledWith(
      InterfaceEventNameLocal.LimitedWalletSupportToastLearnMoreButtonClicked,
      { chainId: UniverseChainId.Mainnet },
    )
    expect(sendAnalyticsEventMock).not.toHaveBeenCalledWith(
      InterfaceEventNameLocal.LimitedWalletSupportToastDismissed,
      expect.anything(),
    )
  })

  it('should dismiss without opening the modal when Close is clicked', async () => {
    const user = userEvent.setup()
    await renderAndFlush(<MismatchToastItem onDismiss={onDismiss} />)

    await user.click(within(screen.getByTestId(TestID.MismatchToast)).getByLabelText('Close'))

    expect(openModal).not.toHaveBeenCalled()
    expect(onDismiss).toHaveBeenCalledTimes(1)
    expect(sendAnalyticsEventMock).toHaveBeenCalledWith(
      InterfaceEventNameLocal.LimitedWalletSupportToastDismissed,
      { chainId: UniverseChainId.Mainnet },
    )
  })
})
