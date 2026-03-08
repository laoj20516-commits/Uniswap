import { InterfacePageName } from 'uniswap/src/features/telemetry/events'
import { useDisableNFTRoutes } from 'hooks/useDisableNFTRoutes'
import { useTranslation } from 'react-i18next'
import { Navigate } from 'react-router-dom'
import { Flex, Text } from 'ui/src'
import Trace from 'uniswap/src/features/telemetry/Trace'

export default function NFTExplore() {
  const { t } = useTranslation()
  const shouldDisableNFTRoutes = useDisableNFTRoutes()

  if (shouldDisableNFTRoutes) {
    return <Navigate to="/swap" replace />
  }

  return (
    <Trace logImpression page={InterfacePageName.NFT_EXPLORE_PAGE}>
      <Flex flex={1} alignItems="center" justifyContent="center" gap="$spacing16" p="$spacing24">
        <Text variant="heading1">{t('common.nfts')}</Text>
        <Text variant="body2" color="$neutral2">
          {t('nft.explorePage')}
        </Text>
      </Flex>
    </Trace>
  )
}

