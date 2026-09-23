import { PropsWithChildren, ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ExternalLink } from 'theme/components/Links'
import { Flex, FlexProps, Image, ModalCloseIcon, Text, TouchableArea, XStack } from 'ui/src'
import { UNISWAP_LOGO } from 'ui/src/assets'
import { BackArrow } from 'ui/src/components/icons/BackArrow'
import { iconSizes } from 'ui/src/theme'
import type { ElementNameType, ModalNameType } from 'uniswap/src/features/telemetry/events'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'
import { Trace } from 'uniswap/src/features/telemetry/Trace'

function LearnMoreLinkBlock({
  href,
  label,
  learnMoreTelemetry,
  learnMoreTestID,
}: {
  href: string
  label: string
  learnMoreTelemetry?: { modal: ModalNameType; element: ElementNameType }
  learnMoreTestID?: string
}): JSX.Element {
  const link = (
    <ExternalLink href={href} data-testid={learnMoreTestID} aria-label={label}>
      <Text variant="buttonLabel1">{label}</Text>
    </ExternalLink>
  )

  if (learnMoreTelemetry) {
    return (
      <Trace logPress modal={learnMoreTelemetry.modal} element={learnMoreTelemetry.element}>
        {link}
      </Trace>
    )
  }

  return link
}

export function ModalContent({
  title,
  subtext,
  children,
  header,
  footer,
  learnMoreLink,
  learnMoreLabel,
  learnMoreTelemetry,
  learnMoreTestID,
  goBack,
  onClose,
  ...rest
}: PropsWithChildren<{
  title: string
  subtext?: string | ReactNode
  header?: ReactNode
  footer?: ReactNode
  learnMoreLink?: string
  /** Link copy; defaults to `common.button.learn`. */
  learnMoreLabel?: string
  /** When set with `learnMoreLink`, wraps the link in `Trace` with `logPress` for analytics. */
  learnMoreTelemetry?: { modal: ModalNameType; element: ElementNameType }
  learnMoreTestID?: string
  goBack?: () => void
  onClose?: () => void
}> &
  FlexProps) {
  const { t } = useTranslation()

  return (
    <>
      <Flex pt="$padding16">
        <XStack mt="$spacing6" mb="$spacing6" px="$spacing20" width="100%">
          {goBack && (
            <TouchableArea
              accessibilityRole="button"
              accessibilityLabel={t('common.button.back')}
              onPress={goBack}
            >
              <BackArrow size="$icon.20" color="$neutral2" hoverColor="$neutral2Hovered" />
            </TouchableArea>
          )}
          {onClose && (
            <Flex ml="auto">
              <ModalCloseIcon
                size="$icon.20"
                onClose={onClose}
                testId={TestID.GetTheAppCloseButton}
              />
            </Flex>
          )}
        </XStack>
        <Flex alignItems="center" gap="$spacing32" maxWidth="480px" {...rest}>
          <Flex alignItems="center" gap="$spacing12">
            {header ?? (
              <Image height={iconSizes.icon64} source={UNISWAP_LOGO} width={iconSizes.icon64} />
            )}
            <Flex alignItems="center" gap="$spacing12" px="$spacing40">
              <Text variant="heading3" color="$neutral1">
                {title}
              </Text>
              {typeof subtext === 'string' ? (
                <Text variant="body2" color="$neutral2" textAlign="center">
                  {subtext}
                </Text>
              ) : (
                subtext
              )}
              {learnMoreLink && (
                <LearnMoreLinkBlock
                  href={learnMoreLink}
                  label={learnMoreLabel ?? t('common.button.learn')}
                  learnMoreTelemetry={learnMoreTelemetry}
                  learnMoreTestID={learnMoreTestID}
                />
              )}
            </Flex>
          </Flex>
          {children}
        </Flex>
      </Flex>
      {footer}
    </>
  )
}
