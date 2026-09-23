import { EnvelopeHeartIcon } from 'components/Icons/EnvelopeHeart'
import { getReferrerDenialMessageKey } from 'pages/ExtensionPasskeyAuthPopUp/referrerDenial'
import { useExternallyConnectableExtensionId } from 'pages/ExtensionPasskeyAuthPopUp/useExternallyConnectableExtensionId'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router-dom'
import { Anchor, Button, Flex, SpinningLoader, Text } from 'ui/src'
import { Passkey } from 'ui/src/components/icons/Passkey'
import { UniswapLogo } from 'ui/src/components/icons/UniswapLogo'
import { uniswapUrls } from 'uniswap/src/constants/urls'
import { parseMessage } from 'uniswap/src/extension/messagePassing/platform'
import {
  InterfaceToExtensionRequestType,
  PasskeyCredentialError,
  PasskeyCredentialRetrieved,
  PasskeyRequest,
  PasskeyRequestSchema,
  PasskeySignInFlowOpened,
} from 'uniswap/src/extension/messagePassing/types/requests'
import { ExtensionPasskeySignInDenialReason } from 'uniswap/src/features/passkey/extensionPasskeySignInDenialReason'
import { authenticatePasskey } from 'uniswap/src/features/passkey/passkey'
import Trace from 'uniswap/src/features/telemetry/Trace'
import { InterfaceEventNameLocal } from 'uniswap/src/features/telemetry/constants/interface'
import { InterfacePageNameLocal } from 'uniswap/src/features/telemetry/constants/trace'
import { sendAnalyticsEvent } from 'uniswap/src/features/telemetry/send'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'
import { getLogger } from 'utilities/src/logger/logger'
import { ONE_SECOND_MS } from 'utilities/src/time/time'
import { useTimeout } from 'utilities/src/time/timing'

// Passkey Auth Flow: Extension <> Web App
// For a detailed flow chart of how the Web App and the Extension exchange messages,
// check `apps/extension/src/app/features/onboarding/import/InitiatePasskeyAuth.tsx`.

// If we don't receive a response back from the extension in this time, we will show an error.
const EXTENSION_REFERRER_VERIFICATION_TIMEOUT = ONE_SECOND_MS * 3

enum ReferrerVerification {
  Verifying = 'Verifying',
  Allowed = 'Allowed',
  Denied = 'Denied',
}

export default function ExtensionPasskeyAuthPopUp() {
  const { t } = useTranslation()
  const extensionId = useExternallyConnectableExtensionId()

  const [signInAttemptStatus, setSignInAttemptStatus] = useState<ReferrerVerification>(
    ReferrerVerification.Verifying,
  )
  const [denialReason, setDenialReason] = useState<ExtensionPasskeySignInDenialReason | null>(null)
  const [passkeyRequestData, setPasskeyRequestData] = useState<PasskeyRequest | null>(null)

  const [searchParams] = useSearchParams()

  const denyReferrer = (reason: ExtensionPasskeySignInDenialReason): void => {
    setDenialReason(reason)
    setSignInAttemptStatus(ReferrerVerification.Denied)
  }

  useEffect(() => {
    if (!chrome?.runtime) {
      // `chrome.runtime` should exist when the Extension is installed
      // and the URL matches the Extension's `externally_connectable` manifest field.
      getLogger().debug('ExtensionPasskeyAuthPopUp/index.tsx', 'useEffect', 'No `chrome.runtime` found')
      denyReferrer(ExtensionPasskeySignInDenialReason.ExtensionUnavailable)
      return
    }

    const requestId = searchParams.get('request_id')

    if (!requestId) {
      getLogger().debug('ExtensionPasskeyAuthPopUp/index.tsx', 'useEffect', 'No `request_id` found')
      denyReferrer(ExtensionPasskeySignInDenialReason.MissingRequestId)
      return
    }

    const handleMessageRequestPasskey = async (message: unknown) => {
      const parsedMessage = parseMessage(message, PasskeyRequestSchema)

      if (!parsedMessage) {
        denyReferrer(ExtensionPasskeySignInDenialReason.InvalidExtensionResponse)
        return
      }

      getLogger().debug(
        'ExtensionPasskeyAuthPopUp/index.tsx',
        'handleMessageRequestPasskey',
        `Message received: ${parsedMessage.type}`,
      )

      setSignInAttemptStatus(ReferrerVerification.Allowed)
      setPasskeyRequestData(parsedMessage)
    }

    getLogger().debug(
      'ExtensionPasskeyAuthPopUp/index.tsx',
      'useEffect',
      `Sending PasskeySignInFlowOpened message to extension ID ${extensionId}`,
    )

    chrome.runtime.sendMessage(
      extensionId,
      {
        type: InterfaceToExtensionRequestType.PasskeySignInFlowOpened,
        requestId,
      } satisfies PasskeySignInFlowOpened,
      handleMessageRequestPasskey,
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (signInAttemptStatus !== ReferrerVerification.Denied || !denialReason) {
      return
    }
    sendAnalyticsEvent(InterfaceEventNameLocal.ExtensionPasskeySignInReferrerDenied, {
      denialReason,
      page: InterfacePageNameLocal.ExtensionPasskeySignInPage,
    })
  }, [signInAttemptStatus, denialReason])

  const onPressSignIn = async () => {
    if (signInAttemptStatus !== ReferrerVerification.Allowed || !passkeyRequestData) {
      getLogger().debug('ExtensionPasskeyAuthPopUp/index.tsx', 'onPressSignIn', 'Invalid state', {
        signInAttemptStatus,
        passkeyRequestData,
      })
      return
    }

    try {
      const credential = await authenticatePasskey(passkeyRequestData.challengeJson)

      if (!credential) {
        getLogger().debug(
          'ExtensionPasskeyAuthPopUp/index.tsx',
          'onPressSignIn',
          `Sending PasskeyCredentialError message to extension ID ${extensionId}`,
        )

        chrome.runtime.sendMessage(extensionId, {
          type: InterfaceToExtensionRequestType.PasskeyCredentialError,
          requestId: passkeyRequestData.requestId,
          error: 'No credential returned',
        } satisfies PasskeyCredentialError)

        return
      }

      getLogger().debug(
        'ExtensionPasskeyAuthPopUp/index.tsx',
        'onPressSignIn',
        `Sending PasskeyCredentialRetrieved message to extension ID ${extensionId}`,
      )

      chrome.runtime.sendMessage(extensionId, {
        type: InterfaceToExtensionRequestType.PasskeyCredentialRetrieved,
        requestId: passkeyRequestData.requestId,
        credential,
      } satisfies PasskeyCredentialRetrieved)
    } catch (error) {
      getLogger().error(error, {
        tags: {
          file: 'ExtensionPasskeyAuthPopUp/index.tsx',
          function: 'onPressSignIn',
        },
      })
    }
  }

  const signInAttemptStatusRef = useRef(signInAttemptStatus)
  signInAttemptStatusRef.current = signInAttemptStatus

  useTimeout(() => {
    if (signInAttemptStatusRef.current === ReferrerVerification.Verifying) {
      denyReferrer(ExtensionPasskeySignInDenialReason.VerificationTimedOut)
    }
  }, EXTENSION_REFERRER_VERIFICATION_TIMEOUT)

  return (
    // TODO(WALL-6386): add InterfacePageName.EXTENSION_PASSKEY_SIGN_IN_PAGE to @uniswap/analytics-events
    <Trace logImpression page="extension-passkey-sign-in-page">
      <Flex
        testID={TestID.ExtensionPasskeyAuthPopUp}
        flexDirection="column"
        alignItems="center"
        justifyContent="center"
        minHeight="100vh"
      >
        <Flex width="400px" p="$spacing16" flexDirection="column" gap="$spacing16">
          <Flex row justifyContent="flex-end">
            <Flex row width="fit-content">
              <Anchor
                target="_blank"
                rel="noreferrer"
                href={uniswapUrls.helpArticleUrls.passkeysInfo}
                textDecorationLine="none"
              >
                <Button icon={<EnvelopeHeartIcon />} size="xxsmall" emphasis="secondary">
                  {t('common.getHelp.button')}
                </Button>
              </Anchor>
            </Flex>
          </Flex>

          <Flex alignItems="center">
            <UniswapLogo size="$icon.40" color="$accent1" />
          </Flex>

          {signInAttemptStatus === ReferrerVerification.Denied ? (
            <Flex alignItems="center" px="$spacing60" testID={TestID.ExtensionPasskeyAuthPopUpDenial}>
              <Text variant="body3" textAlign="center">
                {t(
                  getReferrerDenialMessageKey(
                    denialReason ?? ExtensionPasskeySignInDenialReason.ExtensionUnavailable,
                  ),
                )}
              </Text>
            </Flex>
          ) : (
            <>
              <Flex alignItems="center">
                <Text variant="subheading1">{t('nav.logIn.button')}</Text>
              </Flex>

              <Flex alignItems="center" px="$spacing60">
                <Text variant="body3" textAlign="center">
                  {t('extensionPasskeyLogInPopUp.description')}
                </Text>
              </Flex>

              <Flex row py="$spacing16">
                <Button
                  testID={TestID.ExtensionPasskeyAuthPopUpSignIn}
                  icon={
                    signInAttemptStatus === ReferrerVerification.Verifying ? (
                      <SpinningLoader />
                    ) : (
                      <Passkey />
                    )
                  }
                  size="large"
                  variant="branded"
                  onPress={onPressSignIn}
                  isDisabled={signInAttemptStatus !== ReferrerVerification.Allowed}
                >
                  {signInAttemptStatus === ReferrerVerification.Allowed
                    ? t('nav.logIn.button')
                    : undefined}
                </Button>
              </Flex>
            </>
          )}
        </Flex>
      </Flex>
    </Trace>
  )
}
