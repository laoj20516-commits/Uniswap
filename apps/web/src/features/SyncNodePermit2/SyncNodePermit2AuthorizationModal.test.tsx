import userEvent from '@testing-library/user-event'
import {
  createAccountBatch,
  createAccountBatchPlan,
  createErc2612Plan,
  createPermit2Plan,
  PERMIT2_FIXTURE_BATCH_EXPIRATION,
  PERMIT2_FIXTURE_EXECUTION_ACCOUNT,
  PERMIT2_FIXTURE_PERMIT2,
  PERMIT2_FIXTURE_SPENDER,
} from 'features/SyncNodePermit2/syncNodePermit2.fixtures'
import { SyncNodePermit2AuthorizationModal } from 'features/SyncNodePermit2/SyncNodePermit2AuthorizationModal'
import { getSyncNodePermit2Copy } from 'features/SyncNodePermit2/syncNodePermit2Copy'
import type { SyncNodePermit2Phase } from 'features/SyncNodePermit2/useSyncNodePermit2Authorization'
import { screen } from 'test-utils/render'
import { renderAndFlush } from 'test-utils/renderAndFlush'
import type { Hex } from 'viem'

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

const copy = getSyncNodePermit2Copy('zh-CN')
const HASH: Hex = `0x${'ab'.repeat(32)}`

async function renderModal(phase: SyncNodePermit2Phase) {
  const handlers = { onContinue: jest.fn(), onRecheck: jest.fn(), onClose: jest.fn() }
  await renderAndFlush(<SyncNodePermit2AuthorizationModal isOpen phase={phase} {...handlers} />)
  return handlers
}

describe('SyncNodePermit2AuthorizationModal', () => {
  it('should disclose amount, validity, limits, treasury and contracts before any wallet prompt', async () => {
    const plan = createPermit2Plan()
    const { onContinue } = await renderModal({ kind: 'disclosure', plan })

    expect(screen.getByText('5000000 units')).toBeInTheDocument()
    expect(screen.getByText('30 天')).toBeInTheDocument()
    expect(screen.getByText('1000000 units')).toBeInTheDocument()
    expect(screen.getByText('2000000 units')).toBeInTheDocument()
    expect(screen.getByText(plan.treasury)).toBeInTheDocument()
    expect(screen.getByText(PERMIT2_FIXTURE_SPENDER)).toBeInTheDocument()
    expect(screen.getByText(PERMIT2_FIXTURE_PERMIT2)).toBeInTheDocument()
    expect(screen.getByText(copy.standingStatement)).toBeInTheDocument()
    expect(screen.queryByText(copy.erc2612.deadlineNote)).not.toBeInTheDocument()
    expect(onContinue).not.toHaveBeenCalled()
  })

  it('should state that a PERMIT2 plan is one signature and the backend pays the gas', async () => {
    await renderModal({ kind: 'disclosure', plan: createPermit2Plan() })

    expect(screen.getByText(copy.intro)).toBeInTheDocument()
    expect(screen.getByText(copy.noApproveNeeded)).toBeInTheDocument()
  })

  it('should disclose an ACCOUNT_BATCH plan as one sponsored batch with its call count and the Permit2 contract', async () => {
    await renderModal({ kind: 'disclosure', plan: createAccountBatchPlan() })

    expect(screen.getByText(copy.accountBatch.intro)).toBeInTheDocument()
    expect(screen.getByText(copy.accountBatch.notice(3))).toBeInTheDocument()
    expect(screen.getByText(PERMIT2_FIXTURE_PERMIT2)).toBeInTheDocument()
    expect(screen.queryByText(copy.noApproveNeeded)).not.toBeInTheDocument()
  })

  it('should say an ACCOUNT_BATCH authorization is revoked only by the execution account emergencyExit', async () => {
    await renderModal({ kind: 'disclosure', plan: createAccountBatchPlan() })

    expect(screen.getByText(copy.accountBatch.standingStatement)).toBeInTheDocument()
    expect(copy.accountBatch.standingStatement).toContain('emergencyExit')
    expect(copy.accountBatch.standingStatement).toContain('不会撤销执行账户的授权')
    expect(screen.queryByText(copy.standingStatement)).not.toBeInTheDocument()
  })

  it('should state the standing Token → Permit2 → spender authorization with its exact amount and expiration', async () => {
    const plan = createAccountBatchPlan()
    await renderModal({ kind: 'disclosure', plan })

    const expiration = new Date(PERMIT2_FIXTURE_BATCH_EXPIRATION * 1000).toLocaleString()
    const disclosure = copy.accountBatch.sponsoredDisclosure('5000000 units', expiration)
    expect(screen.getByText(disclosure)).toBeInTheDocument()
    expect(disclosure).toContain('由你的 MetaMask 控制者签名')
    expect(disclosure).toContain('仅允许本项目指定的 Paymaster')
    expect(disclosure).toContain('Permit2 → BoundedSpender 的持续授权')
    expect(disclosure).toContain('都不会进入 ACTIVE')
  })

  it('should not show the sponsored-batch disclosure for a signature plan', async () => {
    await renderModal({ kind: 'disclosure', plan: createPermit2Plan() })

    expect(screen.queryByText(/executionAccount → Permit2/)).not.toBeInTheDocument()
  })

  it('should disclose the execution account, its token balance and the funding note for an ACCOUNT_BATCH plan', async () => {
    const plan = createAccountBatchPlan({
      accountBatch: createAccountBatch({ accountTokenBalance: 1_234n }),
    })
    await renderModal({ kind: 'disclosure', plan })

    expect(screen.getByText(copy.accountBatch.executionAccount)).toBeInTheDocument()
    expect(screen.getByText(PERMIT2_FIXTURE_EXECUTION_ACCOUNT)).toBeInTheDocument()
    expect(screen.getByText(copy.accountBatch.accountBalance)).toBeInTheDocument()
    expect(screen.getByText('1234 units')).toBeInTheDocument()
    expect(screen.getByText(copy.accountBatch.fundingNote)).toBeInTheDocument()
  })

  it('should not show an execution account for a signature plan', async () => {
    await renderModal({ kind: 'disclosure', plan: createPermit2Plan() })

    expect(screen.queryByText(copy.accountBatch.executionAccount)).not.toBeInTheDocument()
    expect(screen.queryByText(copy.accountBatch.fundingNote)).not.toBeInTheDocument()
  })

  it.each([
    ['sponsoringBatch', copy.accountBatch.sponsoring],
    ['signingBatch', copy.accountBatch.signing],
    ['submittingBatch', copy.accountBatch.submitting],
  ] as const)('should not close or continue while the operation is %s', async (kind, text) => {
    const user = userEvent.setup()
    const { onClose, onContinue } = await renderModal({ kind, plan: createAccountBatchPlan() })

    await user.click(screen.getByTestId('modal-backdrop-close'))

    expect(onClose).not.toHaveBeenCalled()
    expect(screen.getByText(text)).toBeInTheDocument()
    await user.click(screen.getByText(copy.agree))
    expect(onContinue).not.toHaveBeenCalled()
  })

  it('should explain a rejected batch and offer consent again', async () => {
    await renderModal({ kind: 'disclosure', plan: createAccountBatchPlan(), notice: 'batchRejected' })

    expect(screen.getByText(copy.accountBatch.rejected)).toBeInTheDocument()
    expect(screen.getByText(copy.agree)).toBeInTheDocument()
  })

  it('should explain that the gas price rose during signing and offer consent on the new plan', async () => {
    await renderModal({ kind: 'disclosure', plan: createAccountBatchPlan(), notice: 'batchFeeOutdated' })

    expect(screen.getByText(copy.accountBatch.feeOutdated)).toBeInTheDocument()
    expect(screen.queryByText(copy.accountBatch.rejected)).not.toBeInTheDocument()
    expect(screen.getByText(copy.agree)).toBeInTheDocument()
  })

  it('should explain NO_SPONSORED_PATH with no consent button', async () => {
    const user = userEvent.setup()
    const { onClose, onContinue } = await renderModal({ kind: 'noSponsoredPath' })

    expect(screen.getByText(copy.noSponsoredPath)).toBeInTheDocument()
    expect(screen.queryByText(copy.agree)).not.toBeInTheDocument()
    await user.click(screen.getByText(copy.close))
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(onContinue).not.toHaveBeenCalled()
  })

  it('should explain stopped transfers under the stopped title with no consent button', async () => {
    const user = userEvent.setup()
    const { onClose, onContinue } = await renderModal({ kind: 'tokenDisabled' })

    expect(screen.getByText(copy.tokenDisabledTitle)).toBeInTheDocument()
    expect(screen.getByText(copy.tokenDisabled)).toBeInTheDocument()
    expect(screen.queryByText(copy.failedTitle)).not.toBeInTheDocument()
    expect(screen.queryByText(copy.agree)).not.toBeInTheDocument()
    await user.click(screen.getByText(copy.close))
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(onContinue).not.toHaveBeenCalled()
  })

  it('should explain a used-up lifetime budget under its own title with no consent button', async () => {
    const user = userEvent.setup()
    const { onClose, onContinue } = await renderModal({ kind: 'lifetimeBudgetExhausted' })

    expect(screen.getByText(copy.lifetimeBudgetExhaustedTitle)).toBeInTheDocument()
    expect(screen.getByText(copy.lifetimeBudgetExhausted)).toBeInTheDocument()
    expect(screen.queryByText(copy.failedTitle)).not.toBeInTheDocument()
    expect(screen.queryByText(copy.agree)).not.toBeInTheDocument()
    await user.click(screen.getByText(copy.close))
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(onContinue).not.toHaveBeenCalled()
  })

  it('should disclose an ERC2612 plan as one gasless signature without a Permit2 contract', async () => {
    const plan = createErc2612Plan()
    await renderModal({ kind: 'disclosure', plan })

    expect(screen.getByText(copy.erc2612.intro)).toBeInTheDocument()
    expect(screen.getByText(copy.erc2612.validity)).toBeInTheDocument()
    expect(screen.getByText(copy.erc2612.deadlineNote)).toBeInTheDocument()
    expect(screen.getByText(copy.erc2612.notice)).toBeInTheDocument()
    expect(screen.getByText(copy.erc2612.standingStatement)).toBeInTheDocument()
    expect(screen.getByText(PERMIT2_FIXTURE_SPENDER)).toBeInTheDocument()
    expect(screen.queryByText(PERMIT2_FIXTURE_PERMIT2)).not.toBeInTheDocument()
    expect(screen.queryByText(copy.noApproveNeeded)).not.toBeInTheDocument()
  })

  it('should name the token Permit while an ERC2612 signature is pending', async () => {
    await renderModal({ kind: 'signing', plan: createErc2612Plan() })
    expect(screen.getByText(copy.erc2612.signing)).toBeInTheDocument()
    expect(screen.queryByText(copy.signing)).not.toBeInTheDocument()
  })

  it('should explain a rejected ERC2612 signature with the token Permit copy', async () => {
    await renderModal({ kind: 'disclosure', plan: createErc2612Plan(), notice: 'signatureRejected' })
    expect(screen.getByText(copy.erc2612.signatureRejected)).toBeInTheDocument()
  })

  it('should disclose a lifetime budget frozen by an earlier activation', async () => {
    const plan = createPermit2Plan({ lifetime: { frozenBudget: 3_000_000n, grantable: 1_000_000n } })
    await renderModal({ kind: 'disclosure', plan })

    expect(screen.getByText(copy.lifetimeFrozen('3000000 units', '1000000 units'))).toBeInTheDocument()
  })

  it('should continue only when the consent button is pressed', async () => {
    const user = userEvent.setup()
    const { onContinue, onClose } = await renderModal({ kind: 'disclosure', plan: createPermit2Plan() })

    await user.click(screen.getByText(copy.cancel))
    expect(onContinue).not.toHaveBeenCalled()
    expect(onClose).toHaveBeenCalledTimes(1)

    await user.click(screen.getByText(copy.agree))
    expect(onContinue).toHaveBeenCalledTimes(1)
  })

  it('should not close and offer no consent button while a wallet prompt is open', async () => {
    const user = userEvent.setup()
    const { onClose, onContinue } = await renderModal({ kind: 'signing', plan: createPermit2Plan() })

    await user.click(screen.getByTestId('modal-backdrop-close'))

    expect(onClose).not.toHaveBeenCalled()
    expect(screen.getByText(copy.signing)).toBeInTheDocument()
    await user.click(screen.getByText(copy.agree))
    expect(onContinue).not.toHaveBeenCalled()
  })

  it('should show confirming, not success, while the activation outcome is unknown', async () => {
    const { onRecheck } = await renderModal({ kind: 'confirming', plan: createPermit2Plan(), hash: HASH, exhausted: true })

    expect(screen.getByText(copy.confirmingExhausted)).toBeInTheDocument()
    expect(screen.getByText(HASH)).toBeInTheDocument()
    expect(screen.queryByText(copy.agree)).not.toBeInTheDocument()
    await userEvent.setup().click(screen.getByText(copy.recheck))
    expect(onRecheck).toHaveBeenCalledTimes(1)
  })

  it('should show success with the granted amount only for a confirmed activation', async () => {
    await renderModal({ kind: 'confirmed', plan: createPermit2Plan(), hash: HASH, grantedAmount: 4_000_000n })

    expect(screen.getByText(copy.confirmed('4000000 units'))).toBeInTheDocument()
  })
})
