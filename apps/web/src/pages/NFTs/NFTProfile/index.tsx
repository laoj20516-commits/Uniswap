import { InterfacePageName } from 'uniswap/src/features/telemetry/events'
import { useAccount } from 'hooks/useAccount'
import { useDisableNFTRoutes } from 'hooks/useDisableNFTRoutes'
import { useTranslation } from 'react-i18next'
import { Navigate } from 'react-router-dom'
import { Flex, Text } from 'ui/src'
import Trace from 'uniswap/src/features/telemetry/Trace'
import NFTs from 'components/AccountDrawer/MiniPortfolio/NFTs/NFTTab'

export default function NFTProfile() {
  const { t } = useTranslation()
  const account = useAccount()
  const shouldDisableNFTRoutes = useDisableNFTRoutes()

  if (shouldDisableNFTRoutes) {
    return <Navigate to="/swap" replace />
  }

  if (!account.address) {
    return (
      <Trace logImpression page={InterfacePageName.NFT_PROFILE_PAGE}>
        <Flex flex={1} alignItems="center" justifyContent="center" gap="$spacing16" p="$spacing24">
          <Text variant="heading1">{t('nft.profile')}</Text>
          <Text variant="body2" color="$neutral2">
            {t('nft.connectWallet')}
          </Text>
        </Flex>
      </Trace>
    )
  }

  return (
    <Trace logImpression page={InterfacePageName.NFT_PROFILE_PAGE}>
      <Flex flex={1} p="$spacing24">
        <Text variant="heading1" mb="$spacing16">
          {t('nft.profile')}
        </Text>
        <NFTs account={account.address} />
      </Flex>
    </Trace>
  )
}

