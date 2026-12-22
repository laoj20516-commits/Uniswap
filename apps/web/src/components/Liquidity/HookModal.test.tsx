import { HookModal } from 'components/Liquidity/HookModal'
import { TOKEN_SELECTOR_WEB_MAX_WIDTH } from 'uniswap/src/components/TokenSelector/TokenSelector'
import { ModalName } from 'uniswap/src/features/telemetry/events'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'
import { act, screen, within } from 'test-utils/render'
import { renderAndFlush } from 'test-utils/renderAndFlush'
import userEvent from '@testing-library/user-event'
import { getValidAddress } from 'uniswap/src/utils/addresses'

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

jest.mock('uniswap/src/features/telemetry/Trace', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => children,
}))

jest.mock('components/Modal/GetHelpHeader', () => ({
  GetHelpHeader: ({ closeModal }: { closeModal: () => void }) => (
    <button type="button" data-testid="get-help-close" onClick={closeModal}>
      close
    </button>
  ),
}))

jest.mock('uniswap/src/components/text/LearnMoreLink', () => ({
  LearnMoreLink: () => <a href="/learn">learn</a>,
}))

jest.mock('theme/components/CopyHelper', () => ({
  CopyHelper: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
}))

const mockRecordModalRender = jest.fn()

function MockModal({
  children,
  isModalOpen,
  onClose,
  maxWidth,
  name,
  analyticsProperties,
}: {
  children: React.ReactNode
  isModalOpen?: boolean
  onClose?: () => void
  maxWidth?: number
  name?: string
  analyticsProperties?: Record<string, unknown>
}) {
  mockRecordModalRender({ isModalOpen, maxWidth, name, analyticsProperties })

  if (!isModalOpen) {
    return null
  }

  return (
    <div
      data-testid="hook-modal-shell"
      data-max-width={maxWidth}
      data-modal-name={name}
      data-has-dangerous={String(analyticsProperties?.hasDangerous)}
    >
      <button type="button" data-testid="modal-overlay-close" onClick={onClose}>
        overlay
      </button>
      {children}
    </div>
  )
}

jest.mock('uniswap/src/components/modals/Modal', () => ({
  __esModule: true,
  Modal: MockModal,
}))

jest.mock('ui/src/animations/components/HeightAnimator', () => ({
  HeightAnimator: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="height-animator">{children}</div>
  ),
}))

// Use validated (non-checksummed) addresses so the last 4 hex digits match flag fixtures in `utils.test.ts`.
const SAFE_HOOK_ADDRESS = getValidAddress('0x1234567890123456789012345678901234560000')!
const DANGEROUS_HOOK_ADDRESS = getValidAddress('0x1234567890123456789012345678901234560200')!
const MULTI_FLAG_HOOK_ADDRESS = getValidAddress('0x123456789012345678901234567890123456789A')!

async function renderHookModal(
  overrides: Partial<{
    isOpen: boolean
    address: Address
    onClose: () => void
    onClearHook: () => void
    onContinue: () => void
  }> = {},
) {
  const onClose = overrides.onClose ?? jest.fn()
  const onClearHook = overrides.onClearHook ?? jest.fn()
  const onContinue = overrides.onContinue ?? jest.fn()

  const address = overrides.address ?? SAFE_HOOK_ADDRESS
  const hookModalProps = {
    address,
    onClose,
    onClearHook,
    onContinue,
    isOpen: overrides.isOpen ?? true,
  }

  const view = await renderAndFlush(<HookModal {...hookModalProps} />)

  return {
    onClose,
    onClearHook,
    onContinue,
    view,
    rerender: async (isOpen: boolean) => {
      await act(async () => {
        view.rerender(<HookModal {...hookModalProps} isOpen={isOpen} />)
      })
    },
  }
}

describe('HookModal', () => {
  beforeEach(() => {
    mockRecordModalRender.mockClear()
  })

  it('should render null when address is empty', async () => {
    await renderAndFlush(
      <HookModal
        isOpen
        address={undefined}
        onClose={jest.fn()}
        onClearHook={jest.fn()}
        onContinue={jest.fn()}
      />,
    )

    expect(mockRecordModalRender).not.toHaveBeenCalled()
    expect(screen.queryByTestId('hook-modal-shell')).not.toBeInTheDocument()
  })

  it('should pass currency-selector modal width and hook analytics to Modal', async () => {
    await renderHookModal({ address: SAFE_HOOK_ADDRESS })

    expect(mockRecordModalRender).toHaveBeenCalledWith(
      expect.objectContaining({
        name: ModalName.Hook,
        maxWidth: TOKEN_SELECTOR_WEB_MAX_WIDTH,
        isModalOpen: true,
        analyticsProperties: expect.objectContaining({
          hook_address: SAFE_HOOK_ADDRESS,
          hasDangerous: false,
        }),
      }),
    )
  })

  it('should not render modal shell when closed', async () => {
    await renderHookModal({ isOpen: false })

    expect(screen.queryByTestId('hook-modal-shell')).not.toBeInTheDocument()
  })

  it('should show safe hook copy and enable continue without disclaimer', async () => {
    const user = userEvent.setup()
    const { onContinue, onClose } = await renderHookModal({ address: SAFE_HOOK_ADDRESS })

    expect(screen.getByText('position.addingHook')).toBeInTheDocument()
    expect(screen.queryByText('position.hook.disclaimer')).not.toBeInTheDocument()

    await user.click(screen.getByTestId(TestID.HookModalContinueButton))

    expect(onContinue).toHaveBeenCalledTimes(1)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('should require disclaimer before continue when hook has dangerous flags', async () => {
    const user = userEvent.setup()
    const { onContinue } = await renderHookModal({ address: DANGEROUS_HOOK_ADDRESS })

    expect(screen.getByText('position.hook.warningHeader')).toBeInTheDocument()
    expect(mockRecordModalRender.mock.calls.at(-1)?.[0].analyticsProperties).toMatchObject({
      hasDangerous: true,
    })

    // Button hosts `testID` on HostTestableButtonShell, which mirrors disabled as `aria-disabled`.
    const continueButton = screen.getByTestId(TestID.HookModalContinueButton)
    expect(continueButton).toHaveAttribute('aria-disabled', 'true')

    await user.click(screen.getByRole('checkbox'))
    expect(continueButton).not.toHaveAttribute('aria-disabled', 'true')

    await user.click(continueButton)
    expect(onContinue).toHaveBeenCalledTimes(1)
  })

  it('should reset disclaimer when modal closes and reopens', async () => {
    const user = userEvent.setup()
    const { rerender } = await renderHookModal({ address: DANGEROUS_HOOK_ADDRESS })
    const modal = () => within(screen.getByTestId('hook-modal-shell'))

    await user.click(modal().getByRole('checkbox'))
    expect(modal().getByTestId(TestID.HookModalContinueButton)).not.toHaveAttribute(
      'aria-disabled',
      'true',
    )

    await rerender(false)
    await rerender(true)

    expect(modal().getByTestId(TestID.HookModalContinueButton)).toHaveAttribute(
      'aria-disabled',
      'true',
    )
    expect(modal().getByRole('checkbox')).not.toBeChecked()
  })

  it('should call onClearHook and onClose when remove hook is pressed', async () => {
    const user = userEvent.setup()
    const { onClearHook, onClose } = await renderHookModal()

    await user.click(screen.getByRole('button', { name: 'position.removeHook' }))

    expect(onClearHook).toHaveBeenCalledTimes(1)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('should toggle hook property details when flags are present', async () => {
    const user = userEvent.setup()
    const { rerender } = await renderHookModal({ address: MULTI_FLAG_HOOK_ADDRESS })
    const modal = () => within(screen.getByTestId('hook-modal-shell'))

    expect(modal().getByText('position.addingHook.viewProperties')).toBeInTheDocument()
    expect(modal().queryByText('position.addingHook.hideProperties')).not.toBeInTheDocument()

    await user.click(modal().getByText('position.addingHook.viewProperties'))

    expect(modal().queryByText('position.addingHook.hideProperties')).toBeInTheDocument()
    expect(modal().queryByText('position.addingHook.viewProperties')).not.toBeInTheDocument()

    await rerender(false)
    await rerender(true)

    expect(modal().getByText('position.addingHook.viewProperties')).toBeInTheDocument()
    expect(modal().queryByText('position.addingHook.hideProperties')).not.toBeInTheDocument()
  })
})
