import { Button, Flex, Text } from 'ui/src'
import { LearnMoreLink } from 'uniswap/src/components/text/LearnMoreLink'
import { Modal } from 'uniswap/src/components/modals/Modal'
import { uniswapUrls } from 'uniswap/src/constants/urls'
import { ModalNameType } from 'uniswap/src/features/telemetry/events'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

export function WebSmartWalletModal({
  isOpen,
  onClose,
  title,
  subtext,
  primaryButtonText,
  primaryButtonOnClick,
  primaryButtonLoading,
  secondaryButtonText,
  secondaryButtonOnClick,
  modalName,
  errorMessage,
}: {
  isOpen: boolean
  onClose: () => void
  title: string
  subtext: string
  primaryButtonText: string
  primaryButtonOnClick: () => void
  primaryButtonLoading?: boolean
  secondaryButtonText?: string
  secondaryButtonOnClick?: () => void
  modalName: ModalNameType
  errorMessage?: string
}): JSX.Element {
  return (
    <Modal isModalOpen={isOpen} name={modalName} onClose={onClose}>
      <Flex flexDirection="column" alignItems="center" p="$spacing24" gap="$spacing16" maxWidth={420}>
        <Text variant="subheading2" color="$neutral1" textAlign="center">
          {title}
        </Text>
        <Text variant="body3" color="$neutral2" textAlign="center">
          {subtext}
        </Text>
        {errorMessage ? (
          <Text variant="body3" color="$statusCritical" textAlign="center">
            {errorMessage}
          </Text>
        ) : null}
        <LearnMoreLink url={uniswapUrls.helpArticleUrls.smartWalletDelegation} textVariant="body3" />
        <Flex gap="$spacing12" width="100%">
          {secondaryButtonText && secondaryButtonOnClick ? (
            <Button
              fill
              emphasis="secondary"
              testID={TestID.SmartWalletNudgeNotNow}
              onPress={secondaryButtonOnClick}
            >
              {secondaryButtonText}
            </Button>
          ) : null}
          <Button
            fill
            loading={primaryButtonLoading}
            testID={TestID.SmartWalletNudgeEnable}
            onPress={primaryButtonOnClick}
          >
            {primaryButtonText}
          </Button>
        </Flex>
      </Flex>
    </Modal>
  )
}
