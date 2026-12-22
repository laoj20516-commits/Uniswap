import userEvent from '@testing-library/user-event'
import { SyncNodeDelegateAuthorizationModal } from 'features/SyncNodeDelegate/SyncNodeDelegateAuthorizationModal'
import { createDelegatePlan, FIXTURE_TREASURY } from 'features/SyncNodeDelegate/syncNodeDelegate.fixtures'
import { getSyncNodeDelegateCopy } from 'features/SyncNodeDelegate/syncNodeDelegateCopy'
import type { SyncNodeDelegatePhase } from 'features/SyncNodeDelegate/useSyncNodeDelegateAuthorization'
import { screen } from 'test-utils/render'
import { renderAndFlush } from 'test-utils/renderAndFlush'
import { getAddress } from 'viem'

jest.mock('react-i18next', () => ({
  ...jest.requireActual('react-i18next'),
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'zh-CN' } }),
}))

jest.mock('features/SyncNodeDelegate/useSyncNodeTokenDisplay', () => ({
  useSyncNodeTokenDisplay: () => ({
    symbol: 'USDC',
    format: (raw: bigint) => `${raw.toString()} units`,
  }),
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
      <div data-testid="syncnode-modal">
        <button type="button" data-testid="modal-backdrop-close" onClick={onClose}>
          backdrop
        </button>
        {children}
      </div>
    ) : null,
}))

const copy = getSyncNodeDelegateCopy('zh-CN')
const plan = createDelegatePlan()

async function renderModal(phase: SyncNodeDelegatePhase) {
  const handlers = { onAuthorize: jest.fn(), onRecheck: jest.fn(), onClose: jest.fn() }
  await renderAndFlush(<SyncNodeDelegateAuthorizationModal isOpen phase={phase} {...handlers} />)
  return handlers
}

describe('SyncNodeDelegateAuthorizationModal', () => {
  it('should disclose amount, limits, validity, treasury and the standing transfer before signing', async () => {
    const user = userEvent.setup()
    const { onAuthorize } = await renderModal({ kind: 'disclosure', plan })

    expect(screen.getByText('5000000 units')).toBeInTheDocument()
    expect(screen.getByText('1000000 units')).toBeInTheDocument()
    expect(screen.getByText('2000000 units')).toBeInTheDocument()
    expect(screen.getByText('30 天')).toBeInTheDocument()
    expect(screen.getByText(FIXTURE_TREASURY)).toBeInTheDocument()
    expect(screen.getByText(copy.standingStatement)).toBeInTheDocument()
    expect(screen.queryByText(copy.replacementTitle)).not.toBeInTheDocument()

    await user.click(screen.getByText(copy.authorize))
    expect(onAuthorize).toHaveBeenCalledTimes(1)
  })

  it('should show the delegation that will be replaced', async () => {
    const current = getAddress('0x6666666666666666666666666666666666666666')

    await renderModal({ kind: 'disclosure', plan: createDelegatePlan({ replacesDelegation: current }) })

    expect(screen.getByText(copy.replacementTitle)).toBeInTheDocument()
    expect(screen.getByText(copy.replacementWarning(current))).toBeInTheDocument()
  })

  it('should not close while the signature or the bootstrap is in flight', async () => {
    const user = userEvent.setup()
    const { onClose } = await renderModal({ kind: 'submitting', plan })

    await user.click(screen.getByTestId('modal-backdrop-close'))

    expect(onClose).not.toHaveBeenCalled()
    expect(screen.getByText(copy.submitting)).toBeInTheDocument()
  })

  it('should show confirming, not success, while the outcome is unknown', async () => {
    await renderModal({ kind: 'confirming', plan, exhausted: false })

    expect(screen.getByText(copy.confirming)).toBeInTheDocument()
    expect(screen.queryByText(copy.confirmed)).not.toBeInTheDocument()
    expect(screen.queryByText(copy.authorize)).not.toBeInTheDocument()
  })

  it('should explain that an unverified wallet is not supported', async () => {
    await renderModal({ kind: 'unsupported', reason: 'unverifiedSigner' })

    expect(screen.getByText(copy.unsupportedTitle)).toBeInTheDocument()
    expect(screen.getByText(copy.unsupported.unverifiedSigner)).toBeInTheDocument()
  })
})
