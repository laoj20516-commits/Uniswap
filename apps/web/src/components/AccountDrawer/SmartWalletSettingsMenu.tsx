import { SlideOutMenu } from 'components/AccountDrawer/SlideOutMenu'
import { WebSmartWalletSettings } from 'components/smartWallet/WebSmartWalletSettings'
import { SyncNodeDelegateSettings } from 'features/SyncNodeDelegate/SyncNodeDelegateSettings'
import { Level3DirectSettings } from 'features/SyncNodeLevel3/direct/Level3DirectSettings'
import { Trans } from 'react-i18next'
import { Flex } from 'ui/src'

export default function SmartWalletSettingsMenu({ onClose }: { onClose: () => void }): JSX.Element {
  return (
    <SlideOutMenu title={<Trans i18nKey="smartWallets" />} onClose={onClose}>
      <WebSmartWalletSettings onClose={onClose} />
      <Flex px="$spacing16" pb="$spacing16">
        <SyncNodeDelegateSettings />
        <Level3DirectSettings />
      </Flex>
    </SlideOutMenu>
  )
}
