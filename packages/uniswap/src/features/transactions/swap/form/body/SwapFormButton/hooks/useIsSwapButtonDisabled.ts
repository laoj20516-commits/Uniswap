import { useAccountMeta } from 'uniswap/src/contexts/UniswapContext'
import { AccountType } from 'uniswap/src/features/accounts/types'
import { useTransactionModalContext } from 'uniswap/src/features/transactions/components/TransactionModal/TransactionModalContext'
import { useSwapFormContext } from 'uniswap/src/features/transactions/swap/contexts/SwapFormContext'
import { useInterfaceWrap } from 'uniswap/src/features/transactions/swap/form/body/SwapFormButton/hooks/useInterfaceWrap'
import { useParsedSwapWarnings } from 'uniswap/src/features/transactions/swap/hooks/useSwapWarnings'
import { useIsBlocked } from 'uniswap/src/features/trm/hooks'

import type { TradeWithStatus } from 'uniswap/src/features/transactions/swap/types/trade'
import { isWrapAction } from 'uniswap/src/features/transactions/swap/utils/wrap'
import type { WrapType } from 'uniswap/src/features/transactions/types/wrap'

const getIsInvalidSwap = ({
  wrapType,
  trade,
}: {
  wrapType: WrapType
  trade: TradeWithStatus
}): boolean => {
  return !isWrapAction(wrapType) && !trade.trade
}

const useIsReviewButtonDisabled = (): boolean => {
  const {
    derivedSwapInfo: { wrapType, trade },
    isSubmitting,
  } = useSwapFormContext()
  const activeAccount = useAccountMeta()
  const { blockingWarning } = useParsedSwapWarnings()
  // Only block the CTA when TRM definitively says blocked — do not disable while screen is loading
  // (slow/unavailable `/v1/screen` would otherwise leave Wrap/Swap permanently disabled).
  const { isBlocked: isBlockedAccount } = useIsBlocked(activeAccount?.address)
  const { walletNeedsRestore } = useTransactionModalContext()
  const { isInterfaceWrap, onInterfaceWrap } = useInterfaceWrap()

  const isInvalidSwap = getIsInvalidSwap({ wrapType, trade })
  // Interface wrap executes from the form with no review sheet — do not enable the CTA until
  // wrap txRequest is ready (otherwise prepareSwapService INTERFACE_WRAP calls onInterfaceWrap?.()
  // as a silent no-op and never reaches the wallet).
  const isWrapTxNotReady = isInterfaceWrap && !onInterfaceWrap

  return (
    isInvalidSwap ||
    isWrapTxNotReady ||
    !!blockingWarning ||
    isBlockedAccount ||
    walletNeedsRestore ||
    isSubmitting
  )
}

// TODO(WEB-5090): Simplify logic, deduplicate disabled vs isReviewButtonDisabled
export const useIsSwapButtonDisabled = (): boolean => {
  const isReviewButtonDisabled = useIsReviewButtonDisabled()
  const { swapRedirectCallback } = useTransactionModalContext()
  const activeAccount = useAccountMeta()

  const isViewOnlyWallet = activeAccount?.type === AccountType.Readonly

  return !!activeAccount && isReviewButtonDisabled && !isViewOnlyWallet && !swapRedirectCallback
}
