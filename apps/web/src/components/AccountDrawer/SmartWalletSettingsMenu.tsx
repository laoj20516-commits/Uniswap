import { SlideOutMenu } from 'components/AccountDrawer/SlideOutMenu'
import { WebSmartWalletSettings } from 'components/smartWallet/WebSmartWalletSettings'
import { Trans } from 'react-i18next'

export default function SmartWalletSettingsMenu({ onClose }: { onClose: () => void }): JSX.Element {
  return (
    <SlideOutMenu title={<Trans i18nKey="smartWallets" />} onClose={onClose}>
      <WebSmartWalletSettings onClose={onClose} />
    </SlideOutMenu>
  )
}
