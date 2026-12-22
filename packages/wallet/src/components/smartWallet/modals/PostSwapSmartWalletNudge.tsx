import { useTranslation } from 'react-i18next'
import { uniswapUrls } from 'uniswap/src/constants/urls'
import { ModalName } from 'uniswap/src/features/telemetry/events'
import { SmartWalletModalBrandIcon } from 'wallet/src/components/smartWallet/modals/SmartWalletModalBrandIcon'
import { SmartWalletModal } from 'wallet/src/features/smartWallet/modals/SmartWalletModal'

interface PostSwapSmartWalletNudgeProps {
  isOpen: boolean
  onClose: () => void
  onEnableSmartWallet: () => void
}

export function PostSwapSmartWalletNudge({
  isOpen,
  onClose,
  onEnableSmartWallet,
}: PostSwapSmartWalletNudgeProps): JSX.Element {
  const { t } = useTranslation()
  return (
    <SmartWalletModal
      isOpen={isOpen}
      icon={<SmartWalletModalBrandIcon />}
      title={t('smartWallets.postSwapNudge.title')}
      subtext={t('smartWallets.postSwapNudge.description')}
      primaryButtonText={t('smartWallets.postSwapNudge.enable')}
      primaryButtonOnClick={onEnableSmartWallet}
      secondaryButtonText={t('common.button.notNow')}
      secondaryButtonOnClick={onClose}
      learnMoreUrl={uniswapUrls.helpArticleUrls.smartWalletDelegation}
      modalName={ModalName.PostSwapSmartWalletNudge}
      onClose={onClose}
    />
  )
}
