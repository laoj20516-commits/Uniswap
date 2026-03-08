import { InterfacePageName } from 'uniswap/src/features/telemetry/events'
import { useDisableNFTRoutes } from 'hooks/useDisableNFTRoutes'
import { useTranslation } from 'react-i18next'
import { Navigate, useParams } from 'react-router-dom'
import { Flex, Text } from 'ui/src'
import Trace from 'uniswap/src/features/telemetry/Trace'

export default function NFTAssetDetails() {
  const { t } = useTranslation()
  const { contractAddress, tokenId } = useParams<{ contractAddress: string; tokenId: string }>()
  const shouldDisableNFTRoutes = useDisableNFTRoutes()

  if (shouldDisableNFTRoutes) {
    return <Navigate to="/swap" replace />
  }

  return (
    <Trace logImpression page={InterfacePageName.NFT_DETAILS_PAGE}>
      <Flex flex={1} alignItems="center" justifyContent="center" gap="$spacing16" p="$spacing24">
        <Text variant="heading1">{t('nft.assetDetails')}</Text>
        <Text variant="body2" color="$neutral2">
          {t('nft.assetInfo', { address: contractAddress, tokenId })}
        </Text>
      </Flex>
    </Trace>
  )
}

