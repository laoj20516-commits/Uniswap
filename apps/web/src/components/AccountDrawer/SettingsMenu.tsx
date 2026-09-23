import { AnalyticsToggle } from 'components/AccountDrawer/AnalyticsToggle'
import { useAccountDrawer } from 'components/AccountDrawer/MiniPortfolio/hooks'
import { SlideOutMenu } from 'components/AccountDrawer/SlideOutMenu'
import { TestnetsToggle } from 'components/AccountDrawer/TestnetsToggle'
import Column from 'components/deprecated/Column'
import { useAccount } from 'hooks/useAccount'
import { useModalState } from 'hooks/useModalState'
import styled from 'lib/styled-components'
import { ReactNode } from 'react'
import { ChevronRight } from 'react-feather'
import { Trans, useTranslation } from 'react-i18next'
import { ThemedText } from 'theme/components'
import ThemeToggle from 'theme/components/ThemeToggle'
import { Flex, styled as tamaguiStyled, Text, TouchableArea } from 'ui/src'
import { LockedDocument } from 'ui/src/components/icons/LockedDocument'
import { Passkey } from 'ui/src/components/icons/Passkey'
import { CONNECTION_PROVIDER_IDS } from 'uniswap/src/constants/web3'
import { useAppFiatCurrency } from 'uniswap/src/features/fiatCurrency/hooks'
import { useCurrentLanguage, useLanguageInfo } from 'uniswap/src/features/language/hooks'
import { FeatureFlags } from 'uniswap/src/features/gating/flags'
import { useFeatureFlag } from 'uniswap/src/features/gating/hooks'
import { ModalName } from 'uniswap/src/features/telemetry/events'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

const Container = styled(Column)`
  height: 100%;
`

const StyledChevron = styled(ChevronRight)`
  color: ${({ theme }) => theme.neutral2};
`

const LanguageLabel = tamaguiStyled(Flex, {
  row: true,
  alignItems: 'center',
  width: 'min-content',
  '$platform-web': {
    whiteSpace: 'nowrap',
  },
})

const SettingsButton = ({
  title,
  currentState,
  onClick,
  testId,
  showArrow = true,
  ariaLabel,
}: {
  title: ReactNode
  currentState?: ReactNode
  onClick: () => void
  testId?: string
  showArrow?: boolean
  ariaLabel?: string
}) => (
  <TouchableArea
    onPress={onClick}
    testID={testId}
    role="button"
    {...(ariaLabel ? { 'aria-label': ariaLabel } : {})}
  >
    <Flex row justifyContent="space-between" py="$padding12">
      <Text variant="body3" color="$neutral1">
        {title}
      </Text>
      <LanguageLabel gap="$gap4" alignItems="center" width="min-content">
        {currentState && (
          <ThemedText.LabelSmall color="neutral2">{currentState}</ThemedText.LabelSmall>
        )}
        {showArrow && <StyledChevron size={20} />}
      </LanguageLabel>
    </Flex>
  </TouchableArea>
)

export default function SettingsMenu({
  onClose,
  openLanguageSettings,
  openLocalCurrencySettings,
  openPasskeySettings,
  openPortfolioBalanceSettings,
  openSmartWalletSettings,
}: {
  onClose: () => void
  openLanguageSettings: () => void
  openLocalCurrencySettings: () => void
  openPasskeySettings: () => void
  openPortfolioBalanceSettings: () => void
  openSmartWalletSettings: () => void
}) {
  const { t } = useTranslation()
  const smartWalletEnabled = useFeatureFlag(FeatureFlags.SmartWallet)
  const activeLanguage = useCurrentLanguage()
  const activeLocalCurrency = useAppFiatCurrency()
  const languageInfo = useLanguageInfo(activeLanguage)
  const { openModal: openRecoveryPhraseModal } = useModalState(ModalName.RecoveryPhrase)
  const accountDrawer = useAccountDrawer()
  const connectedWithEmbeddedWallet =
    useAccount().connector?.id === CONNECTION_PROVIDER_IDS.EMBEDDED_WALLET_CONNECTOR_ID

  return (
    <SlideOutMenu title={<Trans i18nKey="common.settings" />} onClose={onClose}>
      <Container>
        <Flex gap="$gap12">
          <ThemeToggle />

          <SettingsButton
            title={t('settings.setting.currency.title')}
            currentState={activeLocalCurrency}
            onClick={openLocalCurrencySettings}
            testId="local-currency-settings-button"
          />
          <SettingsButton
            title={t('common.language')}
            currentState={languageInfo.displayName}
            onClick={openLanguageSettings}
            testId="language-settings-button"
          />
          <SettingsButton
            title={t('settings.setting.smallBalances.title')}
            onClick={openPortfolioBalanceSettings}
            testId="portfolio-balance-settings-button"
          />
          {smartWalletEnabled && (
            <SettingsButton
              title={t('settings.setting.smartWallet.action.smartWallet')}
              onClick={openSmartWalletSettings}
              testId="smart-wallet-settings-button"
            />
          )}
          {connectedWithEmbeddedWallet && (
            <SettingsButton
              title={t('common.passkeys')}
              currentState={<Passkey color="$neutral1" size="$icon.24" />}
              onClick={openPasskeySettings}
              testId={TestID.PasskeysSettingsButton}
              ariaLabel={t('common.passkeys')}
            />
          )}
          {connectedWithEmbeddedWallet && (
            <SettingsButton
              title={t('settings.setting.connectedWithEmbeddedWallet.title')}
              currentState={<LockedDocument size="$icon.24" />}
              onClick={() => {
                openRecoveryPhraseModal()
                accountDrawer.close()
              }}
              testId={TestID.EmbeddedWalletRecoveryPhraseSettingsButton}
            />
          )}
        </Flex>
        <TestnetsToggle />
        <AnalyticsToggle />
      </Container>
    </SlideOutMenu>
  )
}
