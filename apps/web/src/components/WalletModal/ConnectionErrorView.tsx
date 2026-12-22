import { useConnect } from 'hooks/useConnect'
import { useCallback } from 'react'
import { Trans } from 'react-i18next'
import { ThemedText } from 'theme/components'
import { Button, Flex, styled } from 'ui/src'
import { AlertTriangle } from 'ui/src/components/icons/AlertTriangle'
import { Modal } from 'uniswap/src/components/modals/Modal'
import { ModalName } from 'uniswap/src/features/telemetry/events'

const Wrapper = styled(Flex, {
  row: false,
  alignItems: 'center',
  justifyContent: 'center',
  width: '100%',
  p: '$spacing24',
  '$platform-web': {
    flexFlow: 'column nowrap',
  },
})

const AlertTriangleIcon = styled(AlertTriangle, {
  width: 48,
  height: 48,
  strokeWidth: 1.5,
  m: '$spacing36',
  color: '$statusCritical',
})

function getWalletErrorDetails(error: unknown): string | null {
  if (!error || typeof error !== 'object') {
    return null
  }

  const codeRaw = 'code' in error ? (error as { code?: unknown }).code : undefined
  const messageRaw = 'message' in error ? (error as { message?: unknown }).message : undefined
  const code =
    typeof codeRaw === 'number' ? codeRaw : typeof codeRaw === 'string' ? Number(codeRaw) : undefined
  const codeText = Number.isFinite(code) ? String(code) : null
  const message = typeof messageRaw === 'string' ? messageRaw.trim() : ''

  if (!codeText && !message) {
    return null
  }

  if (codeText && message) {
    return `code: ${codeText} | message: ${message}`
  }
  if (codeText) {
    return `code: ${codeText}`
  }
  return `message: ${message}`
}

export default function ConnectionErrorView() {
  const connection = useConnect()
  const errorDetails = getWalletErrorDetails(connection?.error)

  const retry = useCallback(() => {
    const connector = connection?.variables?.connector
    connection?.reset()

    if (!connector) {
      return
    }

    void connection?.connectWallet(connector)
  }, [connection])

  return connection?.error ? (
    <Modal
      name={ModalName.ConnectionError}
      isModalOpen={Boolean(connection?.error)}
      onClose={connection?.reset}
      padding={0}
    >
      <Wrapper>
        <AlertTriangleIcon />
        <ThemedText.HeadlineSmall marginBottom="8px">
          <Trans i18nKey="common.errorConnecting.error" />
        </ThemedText.HeadlineSmall>
        <ThemedText.BodyPrimary
          fontSize={16}
          marginBottom={24}
          lineHeight="24px"
          textAlign="center"
        >
          <Trans i18nKey="wallet.connectionFailed.message" />
        </ThemedText.BodyPrimary>
        {errorDetails && (
          <ThemedText.BodySmall color="neutral2" textAlign="center" marginBottom="$spacing20">
            {errorDetails}
          </ThemedText.BodySmall>
        )}
        <Button emphasis="primary" variant="branded" size="large" onPress={retry}>
          <Trans i18nKey="common.tryAgain.error" />
        </Button>
        <Flex row>
          <Button
            emphasis="text-only"
            variant="branded"
            width="fit-content"
            p="$none"
            mt="$spacing20"
            // Reset connection to prevent being stuck in an error state
            onPress={connection?.reset}
          >
            <Trans i18nKey="common.close" />
          </Button>
        </Flex>
      </Wrapper>
    </Modal>
  ) : null
}
