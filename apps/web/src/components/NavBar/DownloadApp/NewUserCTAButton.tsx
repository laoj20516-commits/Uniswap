import { useModalState } from 'hooks/useModalState'
import { useTranslation } from 'react-i18next'
import { Button, Flex } from 'ui/src'
import { FeatureFlags } from 'uniswap/src/features/gating/flags'
import { useFeatureFlag } from 'uniswap/src/features/gating/hooks'
import { Trace } from 'uniswap/src/features/telemetry/Trace'
import { ElementName, ModalName } from 'uniswap/src/features/telemetry/constants'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

export function NewUserCTAButton() {
  const { t } = useTranslation()

  const { openModal } = useModalState(ModalName.GetTheApp)
  const isEmbeddedWalletEnabled = useFeatureFlag(FeatureFlags.EmbeddedWallet)

  return (
    <Trace logPress element={isEmbeddedWalletEnabled ? ElementName.SignIn : ElementName.GetTheApp}>
      {/* Host Flex only — dual Flex+Button testIDs break Playwright strict mode. */}
      <Flex testID={TestID.NewUserCTAButton} width="fit-content">
        <Button
          fill={false}
          size="small"
          emphasis={isEmbeddedWalletEnabled ? 'secondary' : 'tertiary'}
          variant={isEmbeddedWalletEnabled ? 'branded' : 'default'}
          onPress={openModal}
        >
          {isEmbeddedWalletEnabled ? t('nav.signUp.button') : t('common.getTheApp')}
        </Button>
      </Flex>
    </Trace>
  )
}
