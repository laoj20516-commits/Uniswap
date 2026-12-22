import { nanoid } from '@reduxjs/toolkit'
import { MISMATCH_TOAST_POPUP_KEY } from 'components/Popups/constants'
import { popupRegistry } from 'components/Popups/registry'
import { PopupType } from 'components/Popups/types'
import { useRef } from 'react'
import { useAppDispatch, useAppSelector } from 'state/hooks'
import { useIsAtomicBatchingSupportedByChainIdCallback } from 'state/walletCapabilities/hooks/useIsAtomicBatchingSupportedByChain'
import { useWalletGetCapabilitiesMutation } from 'state/walletCapabilities/hooks/useWalletGetCapabilitiesMutation'
import { isAtomicBatchingSupportedByChainId } from 'state/walletCapabilities/lib/handleGetCapabilities'
import { useDelegationService } from 'state/wallets/useDelegationService'
import { selectHasShownMismatchToast } from 'uniswap/src/features/behaviorHistory/selectors'
import { setHasShownMismatchToast } from 'uniswap/src/features/behaviorHistory/slice'
import { FeatureFlags } from 'uniswap/src/features/gating/flags'
import { useFeatureFlag } from 'uniswap/src/features/gating/hooks'
import {
  createHasMismatchUtil,
  type HasMismatchUtil,
} from 'uniswap/src/features/smartWallet/mismatch/mismatch'
import {
  isMismatchToastShowScheduled,
  markMismatchToastShowScheduled,
} from 'uniswap/src/features/smartWallet/mismatch/mismatchToastLock'
import { isPermit2MismatchDelegate } from 'uniswap/src/features/smartWallet/mismatch/permit2MismatchDelegates'
import { UniswapEventName } from 'uniswap/src/features/telemetry/events'
import { sendAnalyticsEvent } from 'uniswap/src/features/telemetry/send.web'
import { getLogger } from 'utilities/src/logger/logger'
import { useEvent } from 'utilities/src/react/hooks'

/**
 * [private] useHasMismatchCallback -- gets the mismatch account status for the current account
 * @returns a stable callback that gets the mismatch account status for the current account
 */
export function useHasMismatchCallback(): HasMismatchUtil {
  const { mutateAsync } = useWalletGetCapabilitiesMutation()
  const getIsAtomicBatchingSupportedByChainId = useIsAtomicBatchingSupportedByChainIdCallback()
  const isWalletGetCapabilitiesDisabled = useIsWalletGetCapabilitiesDisabled()
  const delegationService = useDelegationService()

  // checks if the wallet supports atomic batching via wallet capabilities
  const getIsAtomicBatchingSupported = async (input: { chainId: number }) => {
    if (isWalletGetCapabilitiesDisabled) {
      return false
    }
    const isAtomicBatchingSupported = getIsAtomicBatchingSupportedByChainId(input.chainId)
    // if the wallet capabilities are already known, use that to prevent unnecessary re-fetching
    if (isAtomicBatchingSupported !== undefined) {
      return isAtomicBatchingSupported
    }
    try {
      const result = await mutateAsync()
      if (result) {
        return isAtomicBatchingSupportedByChainId(result, input.chainId)
      }
      return false
    } catch (error) {
      getLogger().error(error, {
        tags: {
          file: 'useMismatchAccount.ts',
          function: 'getIsAtomicBatchingSupported',
        },
      })
      return false
    }
  }

  const onMismatchDetected = useEvent(
    (payload: { chainId: number; isDelegated: boolean; delegatedAddress: Address }) => {
      sendAnalyticsEvent(UniswapEventName.SmartWalletMismatchDetected, {
        chainId: String(payload.chainId),
        delegatedAddress: payload.delegatedAddress,
      })
    },
  )

  // our callback that checks for mismatch
  return useEvent(
    createHasMismatchUtil({
      logger: getLogger(),
      delegationService,
      getIsAtomicBatchingSupported,
      onMismatchDetected,
      // limit the mismatch fallback flow to delegates that reject raw Permit2 signatures
      shouldTreatAsMismatch: isPermit2MismatchDelegate,
    }),
  )
}

/**
 * [private] useShowMismatchToast -- toast when any chain reports smart-wallet mismatch (see packages/uniswap mismatch hooks)
 */
export const useShowMismatchToast = () => {
  const isPermitMismatchUxEnabled = useFeatureFlag(FeatureFlags.EnablePermitMismatchUX)
  // create a unique id for the toast when hook is created (so we only show one toast at a time)
  const toastId = useRef<string>(nanoid())
  const showMismatchToast = useShowMismatchToastCallback()
  return useEvent(() => {
    if (isPermitMismatchUxEnabled) {
      showMismatchToast({ id: toastId.current })
    }
  })
}

/**
 * [private] useShowMismatchToastCallback -- shows the mismatch toast
 * @returns a stable callback that shows the mismatch toast
 */
function useShowMismatchToastCallback(): (input: { id: string }) => void {
  const hasShownMismatchToast = useAppSelector(selectHasShownMismatchToast)
  const dispatch = useAppDispatch()
  return useEvent((input: { id: string }) => {
    if (hasShownMismatchToast || isMismatchToastShowScheduled()) {
      return
    }
    markMismatchToastShowScheduled()
    dispatch(setHasShownMismatchToast(true))
    showMismatchToast(input)
  })
}

/**
 * [private] showMismatchToast -- shows the mismatch toast
 * @param input - the input object: id (unique id for the toast)
 */
function showMismatchToast(_input: { id: string }): void {
  popupRegistry.addPopup(
    {
      type: PopupType.Mismatch,
    },
    MISMATCH_TOAST_POPUP_KEY,
    Infinity,
  )
}

function useIsWalletGetCapabilitiesDisabled(): boolean {
  return useFeatureFlag(FeatureFlags.ForceDisableWalletGetCapabilities)
}
