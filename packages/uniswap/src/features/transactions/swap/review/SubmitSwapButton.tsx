import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AnimatePresence, Button, Flex, useIsShortMobileDevice } from 'ui/src'
import { AppTFunction } from 'ui/src/i18n/types'
import { coalesceTestIdProps } from 'ui/src/utils/coalesceTestIdProps'
import { Warning, WarningSeverity } from 'uniswap/src/components/modals/WarningModal/types'
import { useUniswapContext } from 'uniswap/src/contexts/UniswapContext'
import { useTransactionModalContext } from 'uniswap/src/features/transactions/components/TransactionModal/TransactionModalContext'
import { useSwapApprovalTxInfo } from 'uniswap/src/features/transactions/swap/contexts/hooks/useSwapApprovalTxInfo'
import type { ApprovalTxInfo } from 'uniswap/src/features/transactions/swap/contexts/hooks/useTokenApprovalInfo'
import { useSwapFormContext } from 'uniswap/src/features/transactions/swap/contexts/SwapFormContext'
import { useSwapTxContext } from 'uniswap/src/features/transactions/swap/contexts/SwapTxContext'
import {
  expectedInterfaceReviewCtaForApproval,
  isReviewCtaMismatch,
  publishSwapApprovalDiagnostic,
} from 'uniswap/src/features/transactions/swap/services/swapApprovalDiagnostics'
import {
  PermitMethod,
  SwapTxAndGasInfo,
} from 'uniswap/src/features/transactions/swap/types/swapTxAndGasInfo'
import {
  ApprovalAction,
  TokenApprovalInfo,
} from 'uniswap/src/features/transactions/swap/types/trade'
import { isClassic } from 'uniswap/src/features/transactions/swap/utils/routing'
import { WrapType } from 'uniswap/src/features/transactions/types/wrap'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'
import { isInterface } from 'utilities/src/platform'
import { ONE_SECOND_MS } from 'utilities/src/time/time'

const KEEP_OPEN_MSG_DELAY = 3 * ONE_SECOND_MS

interface SubmitSwapButtonProps {
  disabled: boolean
  onSubmit: () => void
  showPendingUI: boolean
  warning?: Warning
}

export function SubmitSwapButton({
  disabled,
  onSubmit,
  showPendingUI,
  warning,
}: SubmitSwapButtonProps): JSX.Element {
  const { t } = useTranslation()
  const { renderBiometricsIcon } = useTransactionModalContext()

  const { isSubmitting, derivedSwapInfo } = useSwapFormContext()
  const {
    wrapType,
    trade: { trade, indicativeTrade },
  } = derivedSwapInfo
  const indicative = Boolean(!trade && indicativeTrade)

  const swapTxContext = useSwapTxContext()
  const { getCanBatchTransactions } = useUniswapContext()
  const approvalTxInfo = useSwapApprovalTxInfo()
  const { tokenApprovalInfo } = approvalTxInfo
  const awaitingApprovalCalldata = isAwaitingPermit2ApprovalCalldata({
    wrapType,
    approvalTxInfo,
    swapTxContext,
  })
  const awaitingAtomicBatchSwap = isAwaitingAtomicBatchSwapData({
    chainId: derivedSwapInfo.chainId,
    getCanBatchTransactions,
    swapTxContext,
  })
  // Never override in-flight submit UI with "Finalizing quote" if tx+gas briefly loses atomicBatch
  // during a ServiceBased refetch (would hide Confirm-in-wallet and confuse the pipeline).
  const awaitingSwapInstructions =
    !isSubmitting && !showPendingUI && (awaitingApprovalCalldata || awaitingAtomicBatchSwap)
  const actionText = getActionName(t, wrapType, swapTxContext, warning, approvalTxInfo)

  useEffect(() => {
    if (!isInterface || indicative || showPendingUI || isSubmitting || awaitingSwapInstructions) {
      return
    }
    const hasPermitTx = isClassic(swapTxContext)
      ? swapTxContext?.permit?.method === PermitMethod.Transaction
      : false
    const expectedReviewCta = expectedInterfaceReviewCtaForApproval(tokenApprovalInfo, {
      hasApproveTxInContext: Boolean(swapTxContext?.approveTxRequest),
      hasPermitTx,
      unsigned: isClassic(swapTxContext) ? swapTxContext.unsigned : false,
    })
    const mismatch = isReviewCtaMismatch(actionText, expectedReviewCta)
    publishSwapApprovalDiagnostic({
      capturedAt: Date.now(),
      action: tokenApprovalInfo.action,
      noApprovalRequiredFromApi: approvalTxInfo.noApprovalRequiredFromApi,
      approvalBatchedWithSwap: approvalTxInfo.approvalBatchedWithSwap,
      approvalCheckSettled: approvalTxInfo.approvalCheckSettled,
      shouldSkipCheckApproval: approvalTxInfo.approvalBatchedWithSwap,
      hasApprovalTxInResponse:
        tokenApprovalInfo.action === ApprovalAction.Permit2Approve ||
        tokenApprovalInfo.action === ApprovalAction.RevokeAndPermit2Approve,
      hasApproveTxInContext: Boolean(swapTxContext?.approveTxRequest),
      reviewCtaText: actionText,
      expectedReviewCta,
      mismatch,
      queryError: null,
    })
  }, [
    actionText,
    approvalTxInfo,
    indicative,
    isSubmitting,
    showPendingUI,
    swapTxContext,
    tokenApprovalInfo,
    awaitingSwapInstructions,
  ])

  const isShortMobileDevice = useIsShortMobileDevice()
  const size = isShortMobileDevice ? 'medium' : 'large'

  switch (true) {
    case indicative:
    case awaitingSwapInstructions: {
      return (
        <Button
          {...coalesceTestIdProps({ testID: TestID.Swap, 'data-testid': TestID.Swap })}
          loading
          isDisabled
          variant="default"
          emphasis="secondary"
          size={size}
        >
          {t('swap.finalizingQuote')}
        </Button>
      )
    }
    case showPendingUI: {
      return (
        <Button
          {...coalesceTestIdProps({ testID: TestID.Swap, 'data-testid': TestID.Swap })}
          loading
          variant="branded"
          emphasis="primary"
          size={size}
        >
          <DelayedSubmissionText />
        </Button>
      )
    }
    case isInterface && isSubmitting: {
      return (
        <Button
          {...coalesceTestIdProps({ testID: TestID.Swap, 'data-testid': TestID.Swap })}
          loading
          shouldAnimateBetweenLoadingStates={false}
          size={size}
        >
          <ConfirmInWalletText />
        </Button>
      )
    }
    case warning?.severity === WarningSeverity.High: {
      return (
        <Button
          {...coalesceTestIdProps({ testID: TestID.Swap, 'data-testid': TestID.Swap })}
          variant="critical"
          emphasis="primary"
          isDisabled={disabled}
          icon={renderBiometricsIcon?.({})}
          size={size}
          onPress={onSubmit}
        >
          {actionText}
        </Button>
      )
    }
    default: {
      const biometricIcon = renderBiometricsIcon?.({})

      return (
        <Button
          {...coalesceTestIdProps({ testID: TestID.Swap, 'data-testid': TestID.Swap })}
          variant={disabled ? 'default' : 'branded'}
          emphasis={disabled ? 'secondary' : 'primary'}
          isDisabled={disabled}
          icon={biometricIcon}
          size={size}
          onPress={onSubmit}
        >
          {actionText}
        </Button>
      )
    }
  }
}

export const getActionName = (
  t: AppTFunction,
  wrapType: WrapType,
  swapTxContext?: SwapTxAndGasInfo,
  warning?: Warning,
  approvalTxInfo?: Pick<
    ApprovalTxInfo,
    'tokenApprovalInfo' | 'approvalCheckSettled' | 'approvalCheckInFlight'
  >,
): string => {
  const tokenApprovalInfo = approvalTxInfo?.tokenApprovalInfo
  switch (true) {
    case wrapType === WrapType.Wrap:
      return t('swap.button.wrap')
    case wrapType === WrapType.Unwrap:
      return t('swap.button.unwrap')
    case warning?.severity === WarningSeverity.High:
      return t('swap.button.swapAnyways')
    default:
      break
  }

  if (swapTxContext) {
    const hasPermitTx = isClassic(swapTxContext)
      ? swapTxContext.permit?.method === PermitMethod.Transaction
      : false
    const approvalInfoForExpected = resolveApprovalInfoForReviewCta(
      tokenApprovalInfo,
      approvalTxInfo,
    )
    const expectedReviewCta = expectedInterfaceReviewCtaForApproval(approvalInfoForExpected, {
      hasApproveTxInContext:
        Boolean(swapTxContext.approveTxRequest) || Boolean(approvalInfoForExpected.txRequest),
      hasPermitTx,
      unsigned: isClassic(swapTxContext) ? swapTxContext.unsigned : false,
    })
    if (expectedReviewCta === 'Approve and swap') {
      return t('swap.approveAndSwap')
    }
    if (expectedReviewCta === 'Sign and swap') {
      return t('swap.signAndSwap')
    }
    if (expectedReviewCta === 'Swap') {
      return t('swap.button.swap')
    }
  }

  return t('swap.button.swap')
}

function requiresPermit2Erc20Approval(action: ApprovalAction | undefined): boolean {
  return (
    action === ApprovalAction.Permit2Approve || action === ApprovalAction.RevokeAndPermit2Approve
  )
}

/** Prefer stable Permit2 action/calldata for review CTA while check_approval refetches. */
function resolveApprovalInfoForReviewCta(
  tokenApprovalInfo: TokenApprovalInfo | undefined,
  approvalTxInfo?: Pick<
    ApprovalTxInfo,
    'tokenApprovalInfo' | 'approvalCheckInFlight' | 'approvalCheckSettled'
  >,
): TokenApprovalInfo {
  const resolved = approvalTxInfo?.tokenApprovalInfo ?? tokenApprovalInfo
  if (requiresPermit2Erc20Approval(resolved?.action)) {
    return resolved as TokenApprovalInfo
  }
  if (
    requiresPermit2Erc20Approval(tokenApprovalInfo?.action) &&
    (approvalTxInfo?.approvalCheckInFlight || !approvalTxInfo?.approvalCheckSettled)
  ) {
    return tokenApprovalInfo as TokenApprovalInfo
  }
  const fallbackAction =
    resolved?.action === ApprovalAction.None ? ApprovalAction.None : ApprovalAction.Unknown
  return {
    action: fallbackAction,
    txRequest: null,
    cancelTxRequest: null,
  } satisfies TokenApprovalInfo
}

/** True when ERC-20 approval is already satisfied and review can advance (Sign and swap / Swap). */
function isPermit2Erc20ApprovalSatisfied(
  approvalTxInfo: Pick<
    ApprovalTxInfo,
    | 'tokenApprovalInfo'
    | 'approvalCheckSettled'
    | 'noApprovalRequiredFromApi'
    | 'preservedNoApprovalRequiredFromApi'
  >,
): boolean {
  const action = approvalTxInfo.tokenApprovalInfo.action
  return (
    action === ApprovalAction.None &&
    approvalTxInfo.approvalCheckSettled &&
    (approvalTxInfo.noApprovalRequiredFromApi || approvalTxInfo.preservedNoApprovalRequiredFromApi)
  )
}

/** Block review submit until EIP-5792 `/v1/swap_5792` context is ready (atomicBatch). */
export function isAwaitingAtomicBatchSwapData({
  chainId,
  getCanBatchTransactions,
  swapTxContext,
}: {
  chainId?: number
  getCanBatchTransactions?: (chainId?: number) => boolean | undefined
  swapTxContext?: SwapTxAndGasInfo
}): boolean {
  if (!isInterface || !swapTxContext || !isClassic(swapTxContext)) {
    return false
  }
  if (getCanBatchTransactions?.(chainId) !== true) {
    return false
  }
  // Unsigned permit path still applies on interface before swap calldata exists.
  if (swapTxContext.unsigned) {
    return false
  }
  // Already have atomic batch calldata from `/v1/swap_5792`.
  if (swapTxContext.atomicBatch) {
    return false
  }
  // Block confirm until `/v1/swap_5792` lands — do not allow legacy `/v1/swap` while batching is on.
  return true
}

/** Block review submit until check_approval + merged approve calldata are ready (Permit2 path). */
export function isAwaitingPermit2ApprovalCalldata({
  wrapType,
  approvalTxInfo,
  swapTxContext,
}: {
  wrapType: WrapType
  approvalTxInfo: Pick<
    ApprovalTxInfo,
    | 'tokenApprovalInfo'
    | 'approvalCheckSettled'
    | 'approvalCheckInFlight'
    | 'noApprovalRequiredFromApi'
    | 'preservedNoApprovalRequiredFromApi'
  >
  swapTxContext?: SwapTxAndGasInfo
}): boolean {
  if (!isInterface || wrapType !== WrapType.NotApplicable) {
    return false
  }
  if (isPermit2Erc20ApprovalSatisfied(approvalTxInfo)) {
    return false
  }
  if (approvalTxInfo.approvalCheckInFlight) {
    return true
  }
  if (!approvalTxInfo.approvalCheckSettled) {
    return true
  }
  const action = approvalTxInfo.tokenApprovalInfo.action
  // Settled Unknown (e.g. check_approval 504 with no stale tx) must not spin "Finalizing quote".
  if (action === ApprovalAction.Unknown) {
    return false
  }
  if (requiresPermit2Erc20Approval(action)) {
    return !swapTxContext?.approveTxRequest && !approvalTxInfo.tokenApprovalInfo.txRequest
  }
  return false
}

function DelayedSubmissionText(): JSX.Element {
  const { t } = useTranslation()
  const [showKeepOpenMessage, setShowKeepOpenMessage] = useState(false)

  useEffect(() => {
    const timeout = setTimeout(() => setShowKeepOpenMessage(true), KEEP_OPEN_MSG_DELAY)
    return (): void => {
      clearTimeout(timeout)
    }
  }, [])

  // Use different key to re-trigger animation when message changes
  const key = showKeepOpenMessage ? 'submitting-text-msg1' : 'submitting-text-msg2'

  return (
    <AnimatePresence key={key}>
      <Flex animateEnterExit="fadeInDownOutDown" animation="quicker">
        <Button.Text>
          {showKeepOpenMessage
            ? t('swap.button.submitting.keep.open')
            : t('swap.button.submitting')}
        </Button.Text>
      </Flex>
    </AnimatePresence>
  )
}

function ConfirmInWalletText(): JSX.Element {
  const { t } = useTranslation()

  return (
    <AnimatePresence>
      <Flex animateEnterExit="fadeInDownOutDown" animation="quicker">
        <Button.Text>{t('common.confirmWallet')}</Button.Text>
      </Flex>
    </AnimatePresence>
  )
}
