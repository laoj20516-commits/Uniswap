import { useTranslation } from 'react-i18next'
import { useDispatch } from 'react-redux'
import { claimUnitag } from 'uniswap/src/data/apiClients/unitagsApi/UnitagsApiClient'
import { useResetUnitagsQueries } from 'uniswap/src/data/apiClients/unitagsApi/useResetUnitagsQueries'
import { SignMessageFunc } from 'uniswap/src/data/utils'
import { pushNotification } from 'uniswap/src/features/notifications/slice'
import { AppNotificationType } from 'uniswap/src/features/notifications/types'
import { UnitagEventName } from 'uniswap/src/features/telemetry/events'
import { sendAnalyticsEvent } from 'uniswap/src/features/telemetry/send'
import {
  isLocalFileUri,
  uploadAndUpdateAvatarAfterClaim,
} from 'uniswap/src/features/unitags/avatars.native'
import {
  type ClaimUnitagResult,
  UnitagClaim,
  UnitagClaimContext,
} from 'uniswap/src/features/unitags/types'
import { parseUnitagErrorCode } from 'uniswap/src/features/unitags/utils'
import { getUniqueId } from 'utilities/src/device/getUniqueId'
import { getLogger } from 'utilities/src/logger/logger'

function isPasskeyUserGestureFailure(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false
  }
  return (
    error.name === 'AbortError' ||
    error.name === 'NotAllowedError' ||
    /abort signal|cancelling existing webauthn|timed out or was not allowed/i.test(error.message)
  )
}

/**
 * A custom async hook that handles the process of claiming a Unitag
 * Hook must be used inside the OnboardingContext
 */
export const useClaimUnitag = (): ((
  claim: UnitagClaim,
  context: UnitagClaimContext,
  address?: string,
  signMessage?: SignMessageFunc,
) => Promise<ClaimUnitagResult>) => {
  const { t } = useTranslation()
  const dispatch = useDispatch()
  const resetUnitagsQueries = useResetUnitagsQueries()

  return async (
    claim: UnitagClaim,
    context: UnitagClaimContext,
    address?: string,
    signMessage?: SignMessageFunc,
  ) => {
    const deviceId = await getUniqueId()

    if (!claim.address || !deviceId || !signMessage || !address) {
      return { claimError: t('unitags.claim.error.default'), retryable: false }
    }

    try {
      const claimResponse = await claimUnitag({
        data: {
          username: claim.username,
          deviceId,
          metadata: {
            avatar:
              claim.avatarUri && isLocalFileUri(claim.avatarUri) ? undefined : claim.avatarUri,
          },
        },
        address: address as Address,
        signMessage,
      })

      if (claimResponse.errorCode) {
        return {
          claimError: parseUnitagErrorCode(t, claim.username, claimResponse.errorCode),
          errorCode: claimResponse.errorCode,
          retryable: false,
        }
      }

      if (!claimResponse.success) {
        return { claimError: t('unitags.claim.error.default'), retryable: true }
      }

      resetUnitagsQueries()

      if (claimResponse.success) {
        // Log claim success
        sendAnalyticsEvent(UnitagEventName.UnitagClaimed, context)
        if (claim.avatarUri && isLocalFileUri(claim.avatarUri)) {
          const { success: uploadUpdateAvatarSuccess } = await uploadAndUpdateAvatarAfterClaim({
            username: claim.username,
            imageUri: claim.avatarUri,
            address: address as Address,
            signMessage,
          })

          if (!uploadUpdateAvatarSuccess) {
            // Don't block claim flow if avatar upload fails, just dispatch a notification for the error
            dispatch(
              pushNotification({
                type: AppNotificationType.Error,
                errorMessage: t('unitags.claim.error.avatar'),
              }),
            )
          }
        }

        resetUnitagsQueries()
      }

      // Return success (no error)
      return { claimError: undefined, retryable: false }
    } catch (e) {
      // Passkey cancel / timeout is user gesture — do not treat as transport retry (avoids 3× WebAuthn).
      if (isPasskeyUserGestureFailure(e)) {
        getLogger().warn('useClaimUnitag', 'claimUnitag', 'Passkey sign canceled or timed out', {
          username: claim.username,
        })
        return { claimError: t('unitags.claim.error.default'), retryable: false }
      }
      getLogger().error(e, { tags: { file: 'useClaimUnitag', function: 'claimUnitag' } })
      return { claimError: t('unitags.claim.error.default'), retryable: true }
    }
  }
}
