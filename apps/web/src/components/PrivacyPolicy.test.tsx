import { PrivacyPolicyModal } from 'components/PrivacyPolicy'
import { useModalState } from 'hooks/useModalState'
import { screen } from 'test-utils/render'
import { renderAndFlush } from 'test-utils/renderAndFlush'
import userEvent from '@testing-library/user-event'
import { SharedEventName } from 'uniswap/src/features/telemetry/events'
import { ModalName } from 'uniswap/src/features/telemetry/events'
import { sendAnalyticsEvent } from 'uniswap/src/features/telemetry/send'

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}))

jest.mock('hooks/useModalState', () => ({
  useModalState: jest.fn(),
}))

jest.mock('uniswap/src/features/telemetry/send', () => ({
  sendAnalyticsEvent: jest.fn(),
}))

jest.mock('uniswap/src/components/modals/Modal', () => ({
  Modal: ({
    children,
    isModalOpen,
    onClose,
  }: {
    children: React.ReactNode
    isModalOpen?: boolean
    onClose?: () => void
  }) =>
    isModalOpen ? (
      <div data-testid="privacy-policy-modal">
        <button type="button" data-testid="modal-backdrop-close" onClick={onClose}>
          backdrop
        </button>
        {children}
      </div>
    ) : null,
}))

jest.mock('ui/src/components/modal/AdaptiveWebModal', () => ({
  ModalCloseIcon: ({ onClose }: { onClose: () => void }) => (
    <button type="button" data-testid="privacy-modal-close" onClick={onClose}>
      close
    </button>
  ),
}))

const useModalStateMock = jest.mocked(useModalState)
const sendAnalyticsEventMock = jest.mocked(sendAnalyticsEvent)

describe('PrivacyPolicyModal', () => {
  const closeModal = jest.fn()

  beforeEach(() => {
    jest.clearAllMocks()
    useModalStateMock.mockReturnValue({
      isOpen: true,
      openModal: jest.fn(),
      closeModal,
      onClose: closeModal,
      toggleModal: jest.fn(),
    })
  })

  it('should render legal header and third-party API sections when open', async () => {
    const { container } = await renderAndFlush(<PrivacyPolicyModal />)

    expect(screen.getByTestId('privacy-policy-modal')).toBeInTheDocument()
    const scrollWrapper = container.querySelector('[draggable]')
    expect(scrollWrapper).not.toBeNull()
    expect(scrollWrapper).toHaveProperty('draggable', true)
    expect(screen.getByText('common.legalAndPrivacy')).toBeInTheDocument()
    expect(screen.getByText('privacy.uniswaptos')).toBeInTheDocument()
    expect(screen.getByText('common.privacyPolicy')).toBeInTheDocument()
    expect(screen.getByText('privacy.thirdPartyApis')).toBeInTheDocument()
    expect(screen.getByText('Auto Router')).toBeInTheDocument()
    expect(screen.getByText('Infura')).toBeInTheDocument()
    expect(screen.getByText('TRM Labs')).toBeInTheDocument()
    expect(screen.getByText('Google Analytics & Amplitude')).toBeInTheDocument()
  })

  it('should log page view analytics when modal opens', async () => {
    await renderAndFlush(<PrivacyPolicyModal />)

    expect(sendAnalyticsEventMock).toHaveBeenCalledWith(SharedEventName.PAGE_VIEWED, {
      modal: ModalName.Legal,
    })
  })

  it('should call closeModal when close icon is pressed', async () => {
    const user = userEvent.setup()
    await renderAndFlush(<PrivacyPolicyModal />)

    await user.click(screen.getByTestId('privacy-modal-close'))

    expect(closeModal).toHaveBeenCalledTimes(1)
  })

  it('should call closeModal when modal backdrop requests close', async () => {
    const user = userEvent.setup()
    await renderAndFlush(<PrivacyPolicyModal />)

    await user.click(screen.getByTestId('modal-backdrop-close'))

    expect(closeModal).toHaveBeenCalledTimes(1)
  })

  it('should not render when modal is closed', async () => {
    useModalStateMock.mockReturnValue({
      isOpen: false,
      openModal: jest.fn(),
      closeModal,
      onClose: closeModal,
      toggleModal: jest.fn(),
    })

    await renderAndFlush(<PrivacyPolicyModal />)

    expect(screen.queryByTestId('privacy-policy-modal')).not.toBeInTheDocument()
    expect(sendAnalyticsEventMock).not.toHaveBeenCalled()
  })
})
